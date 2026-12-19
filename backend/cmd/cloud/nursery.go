package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"frostwatch/internal/weather"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	d "github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	s "github.com/aws/aws-sdk-go-v2/service/sqs/types"
)

// One fixed job per town. Browser traffic cannot enqueue jobs or choose upstream URLs.
const prefix = "nursery-v1:"

var hubs = map[string]string{
	"1264728": "latitude=30.912&longitude=75.8538",
	"1278710": "latitude=31.6223&longitude=74.8753",
	"1274746": "latitude=30.7363&longitude=76.7884",
	"1268782": "latitude=31.3256&longitude=75.5792",
	"1259827": "latitude=31.2245&longitude=75.7739",
}

func (p publisher) schedule(ctx context.Context) error {
	batch := &sqs.SendMessageBatchInput{QueueUrl: &p.url}
	for id := range hubs {
		body := prefix + id
		batch.Entries = append(batch.Entries, s.SendMessageBatchRequestEntry{Id: &id, MessageBody: &body})
	}
	out, err := p.client.SendMessageBatch(ctx, batch)
	if err != nil || len(out.Successful) != len(hubs) || len(out.Failed) > 0 {
		return errors.New("nursery schedule incomplete")
	}
	return nil
}

type cache struct {
	db    *dynamodb.Client
	table string
}

func key(id string) map[string]d.AttributeValue {
	return map[string]d.AttributeValue{"PK": &d.AttributeValueMemberS{Value: "FARM#" + id}, "SK": &d.AttributeValueMemberS{Value: "LATEST"}}
}
func fetchFarm(ctx context.Context, id string, now time.Time, client weather.HTTPDoer) ([]byte, int64, error) {
	bad := errors.New("nursery forecast unavailable")
	if hubs[id] == "" {
		return nil, 0, bad
	}
	url := weather.DefaultBaseURL + "?" + hubs[id] + "&current=temperature_2m,visibility&hourly=temperature_2m,visibility,weather_code&timeformat=unixtime&timezone=Asia%2FKolkata&forecast_days=4"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, 0, bad
	}
	req.Header.Set("User-Agent", weather.DefaultUserAgent)
	res, err := client.Do(req)
	if err != nil {
		return nil, 0, bad
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, 0, bad
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 65537))
	var data struct {
		Offset  int `json:"utc_offset_seconds"`
		Current struct {
			Time int64
			Temp *float64 `json:"temperature_2m"`
		}
		Units  map[string]string `json:"hourly_units"`
		Hourly map[string][]*float64
	}
	if err != nil || len(raw) > 65536 || json.Unmarshal(raw, &data) != nil || data.Offset != 19800 || data.Current.Temp == nil || data.Units["temperature_2m"] != "°C" || data.Units["visibility"] != "m" || data.Units["weather_code"] != "wmo code" {
		return nil, 0, bad
	}
	for _, field := range []string{"time", "temperature_2m", "visibility", "weather_code"} {
		if len(data.Hourly[field]) != 96 {
			return nil, 0, bad
		}
	}
	at := data.Current.Time
	if at > now.Unix()+60 || at < now.Unix()-1800 {
		return nil, 0, bad
	}
	return raw, at, nil
}
func (c cache) refresh(ctx context.Context, id string) error {
	now := time.Now()
	raw, stamp, err := fetchFarm(ctx, id, now, &http.Client{Timeout: 8 * time.Second})
	if err != nil {
		return err
	}
	item := key(id)
	item["forecast"] = &d.AttributeValueMemberB{Value: raw}
	item["sample"] = &d.AttributeValueMemberN{Value: strconv.FormatInt(stamp, 10)}
	item["checked"] = &d.AttributeValueMemberN{Value: strconv.FormatInt(now.UnixMilli(), 10)}
	cond := "attribute_not_exists(PK) OR #t < :t OR (#t = :t AND checked < :c)"
	_, err = c.db.PutItem(ctx, &dynamodb.PutItemInput{TableName: &c.table, Item: item, ConditionExpression: &cond, ExpressionAttributeNames: map[string]string{"#t": "sample"}, ExpressionAttributeValues: map[string]d.AttributeValue{":t": item["sample"], ":c": item["checked"]}})
	var old *d.ConditionalCheckFailedException
	if errors.As(err, &old) {
		return nil
	}
	if err == nil {
		fmt.Println("nursery forecast refreshed", id, stamp)
	}
	return err
}
func (c cache) get(ctx context.Context, id string) (any, error) {
	if hubs[id] == "" || strings.TrimSpace(id) != id {
		return nil, errors.New("unknown town")
	}
	result, err := c.db.GetItem(ctx, &dynamodb.GetItemInput{TableName: &c.table, Key: key(id)})
	if err != nil {
		return nil, err
	}
	raw, ok := result.Item["forecast"].(*d.AttributeValueMemberB)
	checked, found := result.Item["checked"].(*d.AttributeValueMemberN)
	if !ok || !found {
		return nil, errors.New("no reading")
	}
	t, err := strconv.ParseInt(checked.Value, 10, 64)
	if err != nil || time.Now().UnixMilli()-t > 1800000 {
		return nil, errors.New("stale reading")
	}
	return map[string]any{"forecast": json.RawMessage(raw.Value), "checked": t, "placeId": id}, nil
}
