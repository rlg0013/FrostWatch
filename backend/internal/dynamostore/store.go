package dynamostore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"frostwatch/internal/app"
	d "frostwatch/internal/domain"
	w "frostwatch/internal/workflow"
)

const (
	stateSortKey       = "STATE"
	observationPrefix  = "OBS#"
	incidentPrefix     = "INC#"
	stateKind          = "STATE"
	observationKind    = "OBS"
	incidentKind       = "INC"
	historyLimit       = 20
	incidentLimit      = 20
	defaultMaxAttempts = 5
	defaultRetryDelay  = 25 * time.Millisecond
	maxRetryDelay      = time.Second
)

var (
	ErrInvalidConfig = errors.New("invalid dynamostore configuration")
	ErrInvalidItem   = errors.New("invalid stored item")
)

type Client interface {
	GetItem(ctx context.Context, params *dynamodb.GetItemInput, optFns ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	Query(ctx context.Context, params *dynamodb.QueryInput, optFns ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error)
	TransactWriteItems(ctx context.Context, params *dynamodb.TransactWriteItemsInput, optFns ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error)
}

var _ app.Store = (*Store)(nil)

type Store struct {
	client      Client
	tableName   string
	maxAttempts int
	retryDelay  time.Duration
}

type Option func(*Store)

func WithMaxAttempts(attempts int) Option {
	return func(s *Store) {
		s.maxAttempts = attempts
	}
}

func WithRetryDelay(delay time.Duration) Option {
	return func(s *Store) {
		s.retryDelay = delay
	}
}

func NewStore(client Client, tableName string, opts ...Option) (*Store, error) {
	if client == nil {
		return nil, fmt.Errorf("%w: client is required", ErrInvalidConfig)
	}
	if strings.TrimSpace(tableName) == "" {
		return nil, fmt.Errorf("%w: table name is required", ErrInvalidConfig)
	}
	store := &Store{
		client:      client,
		tableName:   tableName,
		maxAttempts: defaultMaxAttempts,
		retryDelay:  defaultRetryDelay,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(store)
		}
	}
	if store.maxAttempts < 1 {
		return nil, fmt.Errorf("%w: max attempts must be at least 1", ErrInvalidConfig)
	}
	if store.retryDelay < 0 {
		return nil, fmt.Errorf("%w: retry delay must not be negative", ErrInvalidConfig)
	}
	return store, nil
}

func (s *Store) Zones(ctx context.Context, scope string) ([]d.Zone, error) {
	zones := d.DemoZones()
	for i, zone := range zones {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		snapshot, err := s.readState(ctx, scope, zone.ZoneID)
		if err != nil {
			return nil, err
		}
		zones[i].Latest = snapshot.latest
	}
	return zones, nil
}

func (s *Store) History(ctx context.Context, scope, zoneID string) ([]d.Evaluation, error) {
	out := []d.Evaluation{}
	var startKey map[string]types.AttributeValue
	for len(out) < historyLimit {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		remaining := int32(historyLimit - len(out))
		result, err := s.client.Query(ctx, &dynamodb.QueryInput{
			TableName:                ptr(s.tableName),
			KeyConditionExpression:   ptr("#pk = :pk AND begins_with(#sk, :prefix)"),
			ExpressionAttributeNames: map[string]string{"#pk": "PK", "#sk": "SK"},
			ExpressionAttributeValues: map[string]types.AttributeValue{
				":pk":     stringAttr(partitionKey(scope, zoneID)),
				":prefix": stringAttr(observationPrefix),
			},
			ConsistentRead:    ptr(true),
			ScanIndexForward:  ptr(false),
			Limit:             ptr(remaining),
			ExclusiveStartKey: startKey,
		})
		if err != nil {
			return nil, fmt.Errorf("dynamostore: query history: %w", err)
		}
		if result == nil {
			return nil, errors.New("dynamostore: nil Query output")
		}
		for _, item := range result.Items {
			evaluation, err := decodeObservationItem(item, scope, zoneID)
			if err != nil {
				return nil, err
			}
			out = append(out, evaluation)
			if len(out) == historyLimit {
				break
			}
		}
		if len(out) == historyLimit || len(result.LastEvaluatedKey) == 0 {
			break
		}
		startKey = result.LastEvaluatedKey
	}
	return out, nil
}

func (s *Store) Incidents(ctx context.Context, scope string) ([]d.Incident, error) {
	out := []d.Incident{}
	for _, zone := range d.DemoZones() {
		incidents, err := s.queryZoneIncidents(ctx, scope, zone.ZoneID)
		if err != nil {
			return nil, err
		}
		out = append(out, incidents...)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if (a.Status == d.StatusResolved) != (b.Status == d.StatusResolved) {
			return b.Status == d.StatusResolved
		}
		if a.UpdatedAt == b.UpdatedAt {
			return a.IncidentID > b.IncidentID
		}
		return a.UpdatedAt > b.UpdatedAt
	})
	if len(out) > incidentLimit {
		out = out[:incidentLimit]
	}
	return out, nil
}

func (s *Store) Incident(ctx context.Context, scope, incidentID string) (d.Incident, error) {
	for _, zone := range d.DemoZones() {
		item, found, err := s.getIncidentItem(ctx, scope, zone.ZoneID, incidentID)
		if err != nil {
			return d.Incident{}, err
		}
		if found {
			return decodeIncidentItem(item, scope, zone.ZoneID, incidentID)
		}
	}
	return d.Incident{}, app.ErrMissing
}

func (s *Store) Apply(ctx context.Context, evaluation d.Evaluation, now time.Time) (w.ApplyOutcome, error) {
	zone, ok := d.DemoZoneByID(evaluation.ZoneID)
	if !ok {
		return w.ApplyConflict, app.ErrMissing
	}
	for attempt := 0; attempt < s.maxAttempts; attempt++ {
		if err := ctx.Err(); err != nil {
			return w.ApplyConflict, err
		}
		snapshot, err := s.readState(ctx, evaluation.Scope, evaluation.ZoneID)
		if err != nil {
			return w.ApplyConflict, err
		}
		var active *d.Incident
		if snapshot.activeID != "" {
			item, found, err := s.getIncidentItem(ctx, evaluation.Scope, evaluation.ZoneID, snapshot.activeID)
			if err != nil {
				return w.ApplyConflict, err
			}
			if !found {
				return w.ApplyConflict, invalidItem("active incident %q referenced by state is missing", snapshot.activeID)
			}
			incident, err := decodeIncidentItem(item, evaluation.Scope, evaluation.ZoneID, snapshot.activeID)
			if err != nil {
				return w.ApplyConflict, err
			}
			active = &incident
		}
		zone.Latest = snapshot.latest
		result := w.ApplyEvaluation(zone, active, evaluation, now)
		switch result.Outcome {
		case w.ApplyConflict:
			return result.Outcome, app.ErrConflict
		case w.ApplyNoOp:
			return result.Outcome, nil
		case w.ApplyZoneUpdated, w.ApplyIncidentOpened, w.ApplyIncidentUpdated:
		default:
			return w.ApplyConflict, fmt.Errorf("dynamostore: unsupported apply outcome %q", result.Outcome)
		}
		items, err := s.buildApplyItems(evaluation, snapshot, active, result)
		if err != nil {
			return w.ApplyConflict, err
		}
		err = s.transact(ctx, items)
		if err == nil {
			return result.Outcome, nil
		}
		if ctxErr := ctx.Err(); ctxErr != nil {
			return w.ApplyConflict, ctxErr
		}
		if !retryableTransactionError(err) {
			return w.ApplyConflict, fmt.Errorf("dynamostore: apply transaction: %w", err)
		}
		if attempt+1 >= s.maxAttempts {
			return w.ApplyConflict, fmt.Errorf("%w: apply transaction contention after %d attempts: %v", app.ErrConflict, s.maxAttempts, err)
		}
		if err := s.waitRetry(ctx, attempt); err != nil {
			return w.ApplyConflict, err
		}
	}
	return w.ApplyConflict, fmt.Errorf("%w: apply retry budget exhausted", app.ErrConflict)
}

func (s *Store) Transition(ctx context.Context, scope, incidentID string, status d.IncidentStatus, revision int, now time.Time) (d.Incident, error) {
	for attempt := 0; attempt < s.maxAttempts; attempt++ {
		if err := ctx.Err(); err != nil {
			return d.Incident{}, err
		}
		incident, zoneID, err := s.findIncident(ctx, scope, incidentID)
		if err != nil {
			return d.Incident{}, err
		}
		snapshot, err := s.readState(ctx, scope, zoneID)
		if err != nil {
			return d.Incident{}, err
		}
		if !snapshot.exists || snapshot.activeID != incidentID {
			return d.Incident{}, app.ErrConflict
		}
		next, outcome := w.TransitionIncident(incident, status, revision, now)
		if outcome != w.TransitionApplied {
			return d.Incident{}, app.ErrConflict
		}
		items, err := s.buildTransitionItems(scope, zoneID, snapshot, &incident, &next)
		if err != nil {
			return d.Incident{}, err
		}
		err = s.transact(ctx, items)
		if err == nil {
			return next, nil
		}
		if ctxErr := ctx.Err(); ctxErr != nil {
			return d.Incident{}, ctxErr
		}
		if !retryableTransactionError(err) {
			return d.Incident{}, fmt.Errorf("dynamostore: transition transaction: %w", err)
		}
		if attempt+1 >= s.maxAttempts {
			return d.Incident{}, fmt.Errorf("%w: transition transaction contention after %d attempts: %v", app.ErrConflict, s.maxAttempts, err)
		}
		if err := s.waitRetry(ctx, attempt); err != nil {
			return d.Incident{}, err
		}
	}
	return d.Incident{}, fmt.Errorf("%w: transition retry budget exhausted", app.ErrConflict)
}

type stateSnapshot struct {
	exists         bool
	revision       int
	latest         *d.Evaluation
	activeID       string
	activeRevision int
}

type putCondition struct {
	expression string
	names      map[string]string
	values     map[string]types.AttributeValue
}

func (s *Store) buildApplyItems(evaluation d.Evaluation, snapshot stateSnapshot, active *d.Incident, result w.ApplyResult) ([]types.TransactWriteItem, error) {
	if result.Zone.Latest == nil {
		return nil, errors.New("dynamostore: apply result has no latest evaluation")
	}
	pk := partitionKey(evaluation.Scope, evaluation.ZoneID)
	nextRevision := 1
	if snapshot.exists {
		nextRevision = snapshot.revision + 1
	}
	stateItem, err := buildStateItem(pk, nextRevision, result.Zone.Latest, result.Active)
	if err != nil {
		return nil, err
	}
	statePut := &types.Put{TableName: ptr(s.tableName), Item: stateItem}
	setCondition(statePut, statePutCondition(snapshot))

	observationItem, err := buildObservationItem(pk, result.Zone.Latest)
	if err != nil {
		return nil, err
	}
	observationPut := &types.Put{TableName: ptr(s.tableName), Item: observationItem}
	setCondition(observationPut, putCondition{expression: "attribute_not_exists(PK)"})

	items := []types.TransactWriteItem{
		{Put: statePut},
		{Put: observationPut},
	}

	switch result.Outcome {
	case w.ApplyZoneUpdated:
		return items, nil
	case w.ApplyIncidentOpened:
		if result.Active == nil {
			return nil, errors.New("dynamostore: incident-open outcome has no incident")
		}
		incidentItem, err := buildIncidentItem(pk, result.Active)
		if err != nil {
			return nil, err
		}
		incidentPut := &types.Put{TableName: ptr(s.tableName), Item: incidentItem}
		setCondition(incidentPut, putCondition{expression: "attribute_not_exists(PK)"})
		items = append(items, types.TransactWriteItem{Put: incidentPut})
		return items, nil
	case w.ApplyIncidentUpdated:
		if result.Active == nil || active == nil {
			return nil, errors.New("dynamostore: incident-update outcome has no prior or next incident")
		}
		incidentItem, err := buildIncidentItem(pk, result.Active)
		if err != nil {
			return nil, err
		}
		incidentPut := &types.Put{TableName: ptr(s.tableName), Item: incidentItem}
		setCondition(incidentPut, existingIncidentCondition(*active))
		items = append(items, types.TransactWriteItem{Put: incidentPut})
		return items, nil
	default:
		return nil, fmt.Errorf("dynamostore: unsupported apply outcome %q", result.Outcome)
	}
}

func (s *Store) buildTransitionItems(scope, zoneID string, snapshot stateSnapshot, current, next *d.Incident) ([]types.TransactWriteItem, error) {
	pk := partitionKey(scope, zoneID)
	var active *d.Incident
	if next.Status != d.StatusResolved {
		active = next
	}
	stateItem, err := buildStateItem(pk, snapshot.revision+1, snapshot.latest, active)
	if err != nil {
		return nil, err
	}
	statePut := &types.Put{TableName: ptr(s.tableName), Item: stateItem}
	setCondition(statePut, statePutCondition(snapshot))

	incidentItem, err := buildIncidentItem(pk, next)
	if err != nil {
		return nil, err
	}
	incidentPut := &types.Put{TableName: ptr(s.tableName), Item: incidentItem}
	setCondition(incidentPut, existingIncidentCondition(*current))
	return []types.TransactWriteItem{{Put: statePut}, {Put: incidentPut}}, nil
}

func statePutCondition(snapshot stateSnapshot) putCondition {
	if !snapshot.exists {
		return putCondition{expression: "attribute_not_exists(PK)"}
	}
	condition := putCondition{
		expression: "#rev = :rev",
		names:      map[string]string{"#rev": "Revision"},
		values:     map[string]types.AttributeValue{":rev": numberAttr(snapshot.revision)},
	}
	if snapshot.activeID == "" {
		condition.expression += " AND attribute_not_exists(#activeID)"
		condition.names["#activeID"] = "ActiveIncidentID"
		return condition
	}
	condition.expression += " AND #activeID = :activeID AND #activeRev = :activeRev"
	condition.names["#activeID"] = "ActiveIncidentID"
	condition.names["#activeRev"] = "ActiveIncidentRevision"
	condition.values[":activeID"] = stringAttr(snapshot.activeID)
	condition.values[":activeRev"] = numberAttr(snapshot.activeRevision)
	return condition
}

func existingIncidentCondition(incident d.Incident) putCondition {
	return putCondition{
		expression: "#rev = :rev AND #status = :status",
		names:      map[string]string{"#rev": "Revision", "#status": "Status"},
		values: map[string]types.AttributeValue{
			":rev":    numberAttr(incident.Revision),
			":status": stringAttr(string(incident.Status)),
		},
	}
}

func setCondition(put *types.Put, condition putCondition) {
	put.ConditionExpression = ptr(condition.expression)
	put.ExpressionAttributeNames = condition.names
	put.ExpressionAttributeValues = condition.values
}

func buildStateItem(pk string, revision int, latest *d.Evaluation, active *d.Incident) (map[string]types.AttributeValue, error) {
	item := map[string]types.AttributeValue{
		"PK":       stringAttr(pk),
		"SK":       stringAttr(stateSortKey),
		"Kind":     stringAttr(stateKind),
		"Revision": numberAttr(revision),
	}
	if latest != nil {
		data, err := json.Marshal(latest)
		if err != nil {
			return nil, fmt.Errorf("dynamostore: encode latest evaluation: %w", err)
		}
		item["Latest"] = stringAttr(string(data))
	}
	if active != nil {
		item["ActiveIncidentID"] = stringAttr(active.IncidentID)
		item["ActiveIncidentRevision"] = numberAttr(active.Revision)
	}
	return item, nil
}

func buildObservationItem(pk string, evaluation *d.Evaluation) (map[string]types.AttributeValue, error) {
	data, err := json.Marshal(evaluation)
	if err != nil {
		return nil, fmt.Errorf("dynamostore: encode evaluation: %w", err)
	}
	return map[string]types.AttributeValue{
		"PK":         stringAttr(pk),
		"SK":         stringAttr(observationSortKey(evaluation.ObservedAt, evaluation.EventID)),
		"Kind":       stringAttr(observationKind),
		"Evaluation": stringAttr(string(data)),
	}, nil
}

func buildIncidentItem(pk string, incident *d.Incident) (map[string]types.AttributeValue, error) {
	data, err := json.Marshal(incident)
	if err != nil {
		return nil, fmt.Errorf("dynamostore: encode incident: %w", err)
	}
	return map[string]types.AttributeValue{
		"PK":       stringAttr(pk),
		"SK":       stringAttr(incidentSortKey(incident.IncidentID)),
		"Kind":     stringAttr(incidentKind),
		"Revision": numberAttr(incident.Revision),
		"Status":   stringAttr(string(incident.Status)),
		"Incident": stringAttr(string(data)),
	}, nil
}

func (s *Store) readState(ctx context.Context, scope, zoneID string) (stateSnapshot, error) {
	item, err := s.getItem(ctx, map[string]types.AttributeValue{
		"PK": stringAttr(partitionKey(scope, zoneID)),
		"SK": stringAttr(stateSortKey),
	})
	if err != nil {
		return stateSnapshot{}, err
	}
	if len(item) == 0 {
		return stateSnapshot{}, nil
	}
	return decodeStateItem(item, scope, zoneID)
}

func (s *Store) getIncidentItem(ctx context.Context, scope, zoneID, incidentID string) (map[string]types.AttributeValue, bool, error) {
	item, err := s.getItem(ctx, map[string]types.AttributeValue{
		"PK": stringAttr(partitionKey(scope, zoneID)),
		"SK": stringAttr(incidentSortKey(incidentID)),
	})
	if err != nil {
		return nil, false, err
	}
	if len(item) == 0 {
		return nil, false, nil
	}
	return item, true, nil
}

func (s *Store) getItem(ctx context.Context, key map[string]types.AttributeValue) (map[string]types.AttributeValue, error) {
	result, err := s.client.GetItem(ctx, &dynamodb.GetItemInput{
		TableName:      ptr(s.tableName),
		Key:            key,
		ConsistentRead: ptr(true),
	})
	if err != nil {
		return nil, fmt.Errorf("dynamostore: get item: %w", err)
	}
	if result == nil {
		return nil, errors.New("dynamostore: nil GetItem output")
	}
	return result.Item, nil
}

func (s *Store) findIncident(ctx context.Context, scope, incidentID string) (d.Incident, string, error) {
	for _, zone := range d.DemoZones() {
		if err := ctx.Err(); err != nil {
			return d.Incident{}, "", err
		}
		item, found, err := s.getIncidentItem(ctx, scope, zone.ZoneID, incidentID)
		if err != nil {
			return d.Incident{}, "", err
		}
		if found {
			incident, err := decodeIncidentItem(item, scope, zone.ZoneID, incidentID)
			if err != nil {
				return d.Incident{}, "", err
			}
			return incident, zone.ZoneID, nil
		}
	}
	return d.Incident{}, "", app.ErrMissing
}

func (s *Store) queryZoneIncidents(ctx context.Context, scope, zoneID string) ([]d.Incident, error) {
	out := []d.Incident{}
	var startKey map[string]types.AttributeValue
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		result, err := s.client.Query(ctx, &dynamodb.QueryInput{
			TableName:              ptr(s.tableName),
			KeyConditionExpression: ptr("#pk = :pk AND begins_with(#sk, :prefix)"),
			ExpressionAttributeNames: map[string]string{
				"#pk": "PK",
				"#sk": "SK",
			},
			ExpressionAttributeValues: map[string]types.AttributeValue{
				":pk":     stringAttr(partitionKey(scope, zoneID)),
				":prefix": stringAttr(incidentPrefix),
			},
			ConsistentRead:    ptr(true),
			ExclusiveStartKey: startKey,
		})
		if err != nil {
			return nil, fmt.Errorf("dynamostore: query incidents: %w", err)
		}
		if result == nil {
			return nil, errors.New("dynamostore: nil Query output")
		}
		for _, item := range result.Items {
			incidentID, err := incidentIDFromItem(item)
			if err != nil {
				return nil, err
			}
			incident, err := decodeIncidentItem(item, scope, zoneID, incidentID)
			if err != nil {
				return nil, err
			}
			out = append(out, incident)
		}
		if len(result.LastEvaluatedKey) == 0 {
			return out, nil
		}
		startKey = result.LastEvaluatedKey
	}
}

func (s *Store) transact(ctx context.Context, items []types.TransactWriteItem) error {
	_, err := s.client.TransactWriteItems(ctx, &dynamodb.TransactWriteItemsInput{TransactItems: items})
	return err
}

func (s *Store) waitRetry(ctx context.Context, attempt int) error {
	if s.retryDelay == 0 {
		return ctx.Err()
	}
	delay := s.retryDelay
	for step := 0; step < attempt; step++ {
		if delay >= maxRetryDelay {
			delay = maxRetryDelay
			break
		}
		delay *= 2
		if delay > maxRetryDelay {
			delay = maxRetryDelay
		}
	}
	if delay > maxRetryDelay && s.retryDelay <= maxRetryDelay {
		delay = maxRetryDelay
	}
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func retryableTransactionError(err error) bool {
	var canceled *types.TransactionCanceledException
	if errors.As(err, &canceled) {
		if len(canceled.CancellationReasons) == 0 {
			return true
		}
		retryable := false
		for _, reason := range canceled.CancellationReasons {
			code := ""
			if reason.Code != nil {
				code = *reason.Code
			}
			switch code {
			case "", "None":
				continue
			case "ConditionalCheckFailed", "TransactionConflict", "ProvisionedThroughputExceeded", "ThrottlingError":
				retryable = true
			default:
				return false
			}
		}
		return retryable
	}
	var apiErr interface{ ErrorCode() string }
	if errors.As(err, &apiErr) {
		switch apiErr.ErrorCode() {
		case "TransactionConflictException",
			"TransactionInProgressException",
			"ProvisionedThroughputExceededException",
			"ThrottlingException",
			"RequestLimitExceeded",
			"LimitExceededException",
			"InternalServerError",
			"ServiceUnavailable",
			"RequestTimeout",
			"RequestTimeoutException",
			"PriorRequestNotComplete":
			return true
		}
	}
	return false
}

func decodeStateItem(item map[string]types.AttributeValue, scope, zoneID string) (stateSnapshot, error) {
	kind, err := requiredString(item, "Kind")
	if err != nil {
		return stateSnapshot{}, err
	}
	if kind != stateKind {
		return stateSnapshot{}, invalidItem("state item has kind %q", kind)
	}
	revision, err := requiredInt(item, "Revision", 0)
	if err != nil {
		return stateSnapshot{}, err
	}
	snapshot := stateSnapshot{exists: true, revision: revision}
	if _, ok := item["Latest"]; ok {
		encoded, err := requiredString(item, "Latest")
		if err != nil {
			return stateSnapshot{}, err
		}
		var evaluation d.Evaluation
		if err := json.Unmarshal([]byte(encoded), &evaluation); err != nil {
			return stateSnapshot{}, invalidItem("state latest evaluation is malformed: %v", err)
		}
		if evaluation.Scope != scope || evaluation.ZoneID != zoneID {
			return stateSnapshot{}, invalidItem("state latest evaluation belongs to %q/%q", evaluation.Scope, evaluation.ZoneID)
		}
		snapshot.latest = &evaluation
	}
	_, hasActiveID := item["ActiveIncidentID"]
	_, hasActiveRevision := item["ActiveIncidentRevision"]
	if hasActiveID != hasActiveRevision {
		return stateSnapshot{}, invalidItem("state active incident pointer is incomplete")
	}
	if hasActiveID {
		activeID, err := requiredString(item, "ActiveIncidentID")
		if err != nil {
			return stateSnapshot{}, err
		}
		if activeID == "" {
			return stateSnapshot{}, invalidItem("state active incident id is empty")
		}
		activeRevision, err := requiredInt(item, "ActiveIncidentRevision", 1)
		if err != nil {
			return stateSnapshot{}, err
		}
		snapshot.activeID = activeID
		snapshot.activeRevision = activeRevision
	}
	return snapshot, nil
}

func decodeObservationItem(item map[string]types.AttributeValue, scope, zoneID string) (d.Evaluation, error) {
	kind, err := requiredString(item, "Kind")
	if err != nil {
		return d.Evaluation{}, err
	}
	if kind != observationKind {
		return d.Evaluation{}, invalidItem("observation item has kind %q", kind)
	}
	encoded, err := requiredString(item, "Evaluation")
	if err != nil {
		return d.Evaluation{}, err
	}
	var evaluation d.Evaluation
	if err := json.Unmarshal([]byte(encoded), &evaluation); err != nil {
		return d.Evaluation{}, invalidItem("observation evaluation is malformed: %v", err)
	}
	if evaluation.Scope != scope || evaluation.ZoneID != zoneID {
		return d.Evaluation{}, invalidItem("observation evaluation belongs to %q/%q", evaluation.Scope, evaluation.ZoneID)
	}
	sortKey, err := requiredString(item, "SK")
	if err != nil {
		return d.Evaluation{}, err
	}
	if sortKey != observationSortKey(evaluation.ObservedAt, evaluation.EventID) {
		return d.Evaluation{}, invalidItem("observation sort key does not match evaluation")
	}
	return evaluation, nil
}

func decodeIncidentItem(item map[string]types.AttributeValue, scope, zoneID, incidentID string) (d.Incident, error) {
	kind, err := requiredString(item, "Kind")
	if err != nil {
		return d.Incident{}, err
	}
	if kind != incidentKind {
		return d.Incident{}, invalidItem("incident item has kind %q", kind)
	}
	encoded, err := requiredString(item, "Incident")
	if err != nil {
		return d.Incident{}, err
	}
	var incident d.Incident
	if err := json.Unmarshal([]byte(encoded), &incident); err != nil {
		return d.Incident{}, invalidItem("incident body is malformed: %v", err)
	}
	revision, err := requiredInt(item, "Revision", 1)
	if err != nil {
		return d.Incident{}, err
	}
	status, err := requiredString(item, "Status")
	if err != nil {
		return d.Incident{}, err
	}
	if incident.Revision != revision || string(incident.Status) != status {
		return d.Incident{}, invalidItem("incident guards do not match incident body")
	}
	if incident.IncidentID == "" || incident.IncidentID != incidentID {
		return d.Incident{}, invalidItem("incident id does not match key")
	}
	if incident.ZoneID != zoneID {
		return d.Incident{}, invalidItem("incident zone %q does not match partition %q", incident.ZoneID, zoneID)
	}
	if incident.Evidence.Scope != scope {
		return d.Incident{}, invalidItem("incident evidence scope does not match partition")
	}
	return incident, nil
}

func incidentIDFromItem(item map[string]types.AttributeValue) (string, error) {
	sortKey, err := requiredString(item, "SK")
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(sortKey, incidentPrefix) || len(sortKey) == len(incidentPrefix) {
		return "", invalidItem("incident sort key %q is invalid", sortKey)
	}
	return strings.TrimPrefix(sortKey, incidentPrefix), nil
}

func requiredString(item map[string]types.AttributeValue, name string) (string, error) {
	value, ok := item[name]
	if !ok {
		return "", invalidItem("missing %s attribute", name)
	}
	text, ok := value.(*types.AttributeValueMemberS)
	if !ok || text == nil {
		return "", invalidItem("%s attribute must be a string", name)
	}
	return text.Value, nil
}

func requiredInt(item map[string]types.AttributeValue, name string, minimum int) (int, error) {
	value, ok := item[name]
	if !ok {
		return 0, invalidItem("missing %s attribute", name)
	}
	number, ok := value.(*types.AttributeValueMemberN)
	if !ok || number == nil {
		return 0, invalidItem("%s attribute must be a number", name)
	}
	parsed, err := strconv.Atoi(number.Value)
	if err != nil || parsed < minimum {
		return 0, invalidItem("%s attribute must be an integer of at least %d", name, minimum)
	}
	return parsed, nil
}

func invalidItem(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidItem, fmt.Sprintf(format, args...))
}

func partitionKey(scope, zoneID string) string {
	return scope + "#" + zoneID
}

func observationSortKey(observedAt, eventID string) string {
	return observationPrefix + observedAt + "#" + eventID
}

func incidentSortKey(incidentID string) string {
	return incidentPrefix + incidentID
}

func stringAttr(value string) types.AttributeValue {
	return &types.AttributeValueMemberS{Value: value}
}

func numberAttr(value int) types.AttributeValue {
	return &types.AttributeValueMemberN{Value: strconv.Itoa(value)}
}

func ptr[T any](value T) *T {
	return &value
}
