package dynamostore

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	d "frostwatch/internal/domain"
)

type fakeDB struct {
	mu                sync.Mutex
	items             map[string]map[string]types.AttributeValue
	pageSize          int
	getInputs         []*dynamodb.GetItemInput
	queryInputs       []*dynamodb.QueryInput
	transactInputs    []*dynamodb.TransactWriteItemsInput
	transactCalls     int
	transactionErrors []error
	afterGet          func(*dynamodb.GetItemInput)
	beforeTransact    func(*dynamodb.TransactWriteItemsInput)
}

func newFakeDB() *fakeDB {
	return &fakeDB{items: make(map[string]map[string]types.AttributeValue)}
}

func (f *fakeDB) GetItem(ctx context.Context, input *dynamodb.GetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	f.mu.Lock()
	key := fakeKey(input.Key)
	item := cloneTestItem(f.items[key])
	f.getInputs = append(f.getInputs, input)
	hook := f.afterGet
	f.mu.Unlock()
	if hook != nil {
		hook(input)
	}
	return &dynamodb.GetItemOutput{Item: item}, nil
}

func (f *fakeDB) Query(ctx context.Context, input *dynamodb.QueryInput, _ ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.queryInputs = append(f.queryInputs, input)
	pk := fakeStringValue(input.ExpressionAttributeValues[":pk"])
	prefix := fakeStringValue(input.ExpressionAttributeValues[":prefix"])
	matches := []map[string]types.AttributeValue{}
	for _, item := range f.items {
		itemPK := fakeStringValue(item["PK"])
		itemSK := fakeStringValue(item["SK"])
		if itemPK == pk && strings.HasPrefix(itemSK, prefix) {
			matches = append(matches, item)
		}
	}
	ascending := true
	if input.ScanIndexForward != nil {
		ascending = *input.ScanIndexForward
	}
	sort.Slice(matches, func(i, j int) bool {
		a := fakeStringValue(matches[i]["SK"])
		b := fakeStringValue(matches[j]["SK"])
		if ascending {
			return a < b
		}
		return a > b
	})
	start := 0
	if len(input.ExclusiveStartKey) > 0 {
		wantPK := fakeStringValue(input.ExclusiveStartKey["PK"])
		wantSK := fakeStringValue(input.ExclusiveStartKey["SK"])
		start = len(matches)
		for i, item := range matches {
			if fakeStringValue(item["PK"]) == wantPK && fakeStringValue(item["SK"]) == wantSK {
				start = i + 1
				break
			}
		}
	}
	size := f.pageSize
	if size <= 0 {
		size = len(matches) - start
	}
	if input.Limit != nil && int(*input.Limit) < size {
		size = int(*input.Limit)
	}
	if size < 0 {
		size = 0
	}
	end := start + size
	if end > len(matches) {
		end = len(matches)
	}
	page := make([]map[string]types.AttributeValue, 0, end-start)
	for _, item := range matches[start:end] {
		page = append(page, cloneTestItem(item))
	}
	var lastKey map[string]types.AttributeValue
	if end < len(matches) && end > start {
		last := matches[end-1]
		lastKey = map[string]types.AttributeValue{
			"PK": stringAttr(fakeStringValue(last["PK"])),
			"SK": stringAttr(fakeStringValue(last["SK"])),
		}
	}
	return &dynamodb.QueryOutput{Items: page, LastEvaluatedKey: lastKey}, nil
}

func (f *fakeDB) TransactWriteItems(ctx context.Context, input *dynamodb.TransactWriteItemsInput, _ ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	f.mu.Lock()
	hook := f.beforeTransact
	f.mu.Unlock()
	if hook != nil {
		hook(input)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.transactCalls++
	f.transactInputs = append(f.transactInputs, input)
	if len(f.transactionErrors) > 0 {
		err := f.transactionErrors[0]
		f.transactionErrors = f.transactionErrors[1:]
		return nil, err
	}
	reasons := make([]types.CancellationReason, len(input.TransactItems))
	failed := false
	for i, item := range input.TransactItems {
		if item.Put == nil {
			return nil, fmt.Errorf("fake only supports Put transactions")
		}
		key := fakeKey(item.Put.Item)
		existing := f.items[key]
		ok, err := evalFakeCondition(item.Put, existing)
		if err != nil {
			return nil, err
		}
		if ok {
			reasons[i] = types.CancellationReason{Code: ptr("None")}
		} else {
			reasons[i] = types.CancellationReason{Code: ptr("ConditionalCheckFailed")}
			failed = true
		}
	}
	if failed {
		return nil, &types.TransactionCanceledException{CancellationReasons: reasons}
	}
	for _, item := range input.TransactItems {
		put := item.Put
		f.items[fakeKey(put.Item)] = cloneTestItem(put.Item)
	}
	return &dynamodb.TransactWriteItemsOutput{}, nil
}

func (f *fakeDB) countItems(kind string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	count := 0
	for _, item := range f.items {
		if fakeStringValue(item["Kind"]) == kind {
			count++
		}
	}
	return count
}

func (f *fakeDB) item(pk, sk string) map[string]types.AttributeValue {
	f.mu.Lock()
	defer f.mu.Unlock()
	return cloneTestItem(f.items[fakeKey(map[string]types.AttributeValue{
		"PK": stringAttr(pk),
		"SK": stringAttr(sk),
	})])
}

func (f *fakeDB) queryCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.queryInputs)
}

func evalFakeCondition(put *types.Put, item map[string]types.AttributeValue) (bool, error) {
	if put.ConditionExpression == nil || strings.TrimSpace(*put.ConditionExpression) == "" {
		return true, nil
	}
	for _, token := range strings.Split(*put.ConditionExpression, " AND ") {
		token = strings.TrimSpace(token)
		switch {
		case strings.HasPrefix(token, "attribute_not_exists(") && strings.HasSuffix(token, ")"):
			name := resolveFakeName(put.ExpressionAttributeNames, strings.TrimSuffix(strings.TrimPrefix(token, "attribute_not_exists("), ")"))
			if _, exists := item[name]; exists {
				return false, nil
			}
		case strings.HasPrefix(token, "attribute_exists(") && strings.HasSuffix(token, ")"):
			name := resolveFakeName(put.ExpressionAttributeNames, strings.TrimSuffix(strings.TrimPrefix(token, "attribute_exists("), ")"))
			if _, exists := item[name]; !exists {
				return false, nil
			}
		case strings.Contains(token, " = "):
			parts := strings.Split(token, " = ")
			if len(parts) != 2 {
				return false, fmt.Errorf("unsupported fake condition %q", token)
			}
			name := resolveFakeName(put.ExpressionAttributeNames, strings.TrimSpace(parts[0]))
			want, ok := put.ExpressionAttributeValues[strings.TrimSpace(parts[1])]
			if !ok {
				return false, fmt.Errorf("fake condition is missing value for %q", token)
			}
			got, exists := item[name]
			if !exists || !fakeEqualValues(got, want) {
				return false, nil
			}
		default:
			return false, fmt.Errorf("unsupported fake condition %q", token)
		}
	}
	return true, nil
}

func resolveFakeName(names map[string]string, token string) string {
	if strings.HasPrefix(token, "#") {
		if resolved, ok := names[token]; ok {
			return resolved
		}
	}
	return token
}

func fakeEqualValues(a, b types.AttributeValue) bool {
	switch av := a.(type) {
	case *types.AttributeValueMemberS:
		bv, ok := b.(*types.AttributeValueMemberS)
		return ok && av.Value == bv.Value
	case *types.AttributeValueMemberN:
		bv, ok := b.(*types.AttributeValueMemberN)
		return ok && av.Value == bv.Value
	default:
		return false
	}
}

func fakeKey(item map[string]types.AttributeValue) string {
	return fakeStringValue(item["PK"]) + "\x00" + fakeStringValue(item["SK"])
}

func fakeStringValue(value types.AttributeValue) string {
	if text, ok := value.(*types.AttributeValueMemberS); ok && text != nil {
		return text.Value
	}
	return ""
}

func cloneTestItem(item map[string]types.AttributeValue) map[string]types.AttributeValue {
	if len(item) == 0 {
		return nil
	}
	cloned := make(map[string]types.AttributeValue, len(item))
	for key, value := range item {
		cloned[key] = value
	}
	return cloned
}

func testString(t *testing.T, item map[string]types.AttributeValue, name string) string {
	t.Helper()
	value, ok := item[name].(*types.AttributeValueMemberS)
	if !ok {
		t.Fatalf("attribute %s is not a string: %#v", name, item[name])
	}
	return value.Value
}

func testNumber(t *testing.T, item map[string]types.AttributeValue, name string) string {
	t.Helper()
	value, ok := item[name].(*types.AttributeValueMemberN)
	if !ok {
		t.Fatalf("attribute %s is not a number: %#v", name, item[name])
	}
	return value.Value
}

func testCondition(t *testing.T, put *types.Put) string {
	t.Helper()
	if put == nil || put.ConditionExpression == nil {
		t.Fatalf("put is missing a condition")
	}
	return *put.ConditionExpression
}

func testDecodeEvaluation(t *testing.T, encoded string) d.Evaluation {
	t.Helper()
	var evaluation d.Evaluation
	if err := json.Unmarshal([]byte(encoded), &evaluation); err != nil {
		t.Fatalf("decode evaluation: %v", err)
	}
	return evaluation
}

func testDecodeIncident(t *testing.T, encoded string) d.Incident {
	t.Helper()
	var incident d.Incident
	if err := json.Unmarshal([]byte(encoded), &incident); err != nil {
		t.Fatalf("decode incident: %v", err)
	}
	return incident
}

func canceledError(code string) error {
	return &types.TransactionCanceledException{
		CancellationReasons: []types.CancellationReason{{Code: ptr(code)}},
	}
}
