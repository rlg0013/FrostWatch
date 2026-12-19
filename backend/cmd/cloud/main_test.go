package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"frostwatch/internal/app"
	d "frostwatch/internal/domain"
	"frostwatch/internal/workflow"
	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/aws/aws-sdk-go-v2/service/sqs/types"
	"github.com/awslabs/aws-lambda-go-api-proxy/httpadapter"
	"testing"
)

type partial struct{}

func (partial) SendMessageBatch(_ context.Context, in *sqs.SendMessageBatchInput, _ ...func(*sqs.Options)) (*sqs.SendMessageBatchOutput, error) {
	return &sqs.SendMessageBatchOutput{Failed: []types.BatchResultErrorEntry{{Id: in.Entries[0].Id}}}, nil
}

type provider bool

func (p provider) Fetch(_ context.Context, z d.Zone) (d.Observation, error) {
	if !p && z.ZoneID == "lake" {
		return d.Observation{}, app.ErrBusy
	}
	o := d.Observation{ZoneID: z.ZoneID, Scope: "provider", Source: d.SourceProvider, ObservedAt: "2026-12-17T01:00:00Z"}
	o.EventID = d.StableEventID(o.Scope, z.ZoneID, o.ObservedAt)
	return o, nil
}
func TestGatewayAndProcessor(t *testing.T) {
	ctx := t.Context()
	q := make(app.Queue, 1)
	store := app.NewMemory()
	api := app.API{Store: store, Queue: q, Weather: provider(false), Origin: "https://example.org", TokenHash: fmt.Sprintf("%x", sha256.Sum256([]byte("test")))}
	event := events.APIGatewayV2HTTPRequest{Version: "2.0", RawPath: "/ingestion/run", Headers: map[string]string{"origin": api.Origin}}
	event.RequestContext.HTTP.Method = "POST"
	event.RequestContext.HTTP.Path = event.RawPath
	check := func(code int) {
		t.Helper()
		res, err := httpadapter.NewV2(api).ProxyWithContext(ctx, event)
		if err != nil || res.StatusCode != code {
			t.Fatalf("want %d got %d %v", code, res.StatusCode, err)
		}
	}
	check(401)
	event.Headers["authorization"] = "Bearer test"
	event.Headers["origin"] = "https://other.example"
	check(403)
	event.Headers["origin"] = api.Origin
	check(503)
	if len(q) != 0 {
		t.Fatal("partial forecast queued")
	}
	api.Weather = provider(true)
	check(202)
	if len(<-q) != 3 {
		t.Fatal("missing readings")
	}
	batch, _ := workflow.GenerateFogStep("run-test", 1)
	if (publisher{partial{}, "queue"}).Enqueue(ctx, batch) == nil {
		t.Fatal("partial send reported success")
	}
	send := func(body string) error {
		return process(store, cache{})(ctx, events.SQSEvent{Records: []events.SQSMessage{{Body: body}}})
	}
	if send("{}") == nil {
		t.Fatal("bad message acknowledged")
	}
	raw, _ := json.Marshal(batch[0])
	for range 2 {
		if err := send(string(raw)); err != nil {
			t.Fatal(err)
		}
	}
	cases, _ := store.Incidents(ctx, "run-test")
	if len(cases) != 1 || cases[0].Revision != 1 {
		t.Fatal(cases)
	}
}
