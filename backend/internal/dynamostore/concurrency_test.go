package dynamostore

import (
	"errors"
	"frostwatch/internal/app"
	d "frostwatch/internal/domain"
	w "frostwatch/internal/workflow"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"sync"
	"testing"
	"time"
)

func TestConcurrentReplayAndPatch(t *testing.T) {
	db := newFakeDB()
	db.pageSize = 1
	s, err := NewStore(db, "table", WithRetryDelay(time.Millisecond))
	if err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	const scope = "run-test"
	step := func(n int) d.Observation {
		batch, err := w.GenerateFogStep(scope, n)
		if err != nil {
			t.Fatal(err)
		}
		return batch[0]
	}
	first, second, third := step(1), step(2), step(3)
	// Force both consumers to observe the empty partition before either commits.
	var barrier sync.WaitGroup
	barrier.Add(2)
	db.beforeTransact = func(in *dynamodb.TransactWriteItemsInput) {
		if len(in.TransactItems) != 3 {
			t.Error("opening must write three items")
		}
		barrier.Done()
		barrier.Wait()
	}
	results := make(chan error, 2)
	for range 2 {
		go func() { results <- app.Process(ctx, s, first) }()
	}
	for range 2 {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	if db.countItems(incidentKind) != 1 || db.countItems(observationKind) != 1 || db.transactCalls != 2 {
		t.Fatal("duplicate opening")
	}
	// Commit a newer reading between PATCH read and transaction.
	db.beforeTransact = func(in *dynamodb.TransactWriteItemsInput) {
		db.beforeTransact = nil
		if len(in.TransactItems) != 2 {
			t.Fatal("transition must write state and case")
		}
		if err := app.Process(ctx, s, second); err != nil {
			t.Fatal(err)
		}
	}
	patch := func(status d.IncidentStatus, rev int) error {
		_, err := s.Transition(ctx, scope, first.EventID, status, rev, time.Now())
		return err
	}
	if err := patch(d.StatusAcknowledged, 1); !errors.Is(err, app.ErrConflict) {
		t.Fatalf("expected stale PATCH, got %v", err)
	}
	if err := patch(d.StatusAcknowledged, 2); err != nil {
		t.Fatal(err)
	}
	db.transactionErrors = []error{canceledError("TransactionConflict")}
	for _, o := range []d.Observation{third, first} {
		if err := app.Process(ctx, s, o); err != nil {
			t.Fatal(err)
		}
	}
	if err := patch(d.StatusResolved, 3); err != nil {
		t.Fatal(err)
	}
	if err := app.Process(ctx, s, second); err != nil {
		t.Fatal(err)
	}
	cases, err := s.Incidents(ctx, scope)
	if err != nil || len(cases) != 1 || cases[0].Status != d.StatusResolved || cases[0].Revision != 4 || cases[0].Evidence.RiskScore != 85 {
		t.Fatal(cases, err)
	}
	history, err := s.History(ctx, scope, first.ZoneID)
	if err != nil || len(history) != 3 || history[0].RiskScore != 0 || history[2].EventID != first.EventID {
		t.Fatal(history, err)
	}
	for _, in := range db.queryInputs {
		if in.ConsistentRead == nil || !*in.ConsistentRead {
			t.Fatal("eventually consistent query")
		}
	}
}
