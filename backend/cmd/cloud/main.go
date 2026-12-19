package main

import (
	"context"
	"encoding/json"
	"errors"
	"frostwatch/internal/app"
	"frostwatch/internal/domain"
	"frostwatch/internal/dynamostore"
	"frostwatch/internal/weather"
	"github.com/aws/aws-lambda-go/events"
	"github.com/aws/aws-lambda-go/lambda"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/sqs"
	"github.com/aws/aws-sdk-go-v2/service/sqs/types"
	"github.com/awslabs/aws-lambda-go-api-proxy/httpadapter"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

type sender interface {
	SendMessageBatch(context.Context, *sqs.SendMessageBatchInput, ...func(*sqs.Options)) (*sqs.SendMessageBatchOutput, error)
}
type publisher struct {
	client sender
	url    string
}

func (p publisher) Enqueue(ctx context.Context, batch []domain.Observation) error {
	input := &sqs.SendMessageBatchInput{QueueUrl: &p.url}
	for _, o := range batch {
		raw, err := json.Marshal(o)
		if err != nil {
			return err
		}
		body := string(raw)
		input.Entries = append(input.Entries, types.SendMessageBatchRequestEntry{Id: &o.EventID, MessageBody: &body})
	}
	result, err := p.client.SendMessageBatch(ctx, input)
	if err != nil || len(result.Failed) != 0 || len(result.Successful) != len(batch) {
		return app.ErrBusy
	}
	return nil
}
func process(store app.Store, farm cache) func(context.Context, events.SQSEvent) error {
	return func(ctx context.Context, event events.SQSEvent) error {
		if len(event.Records) != 1 {
			return errors.New("expected one message")
		}
		if id, ok := strings.CutPrefix(event.Records[0].Body, prefix); ok {
			return farm.refresh(ctx, id)
		}
		o, err := domain.DecodeObservationJSON([]byte(event.Records[0].Body))
		if err != nil {
			return errors.New("invalid observation")
		}
		if app.Process(ctx, store, o) != nil {
			return errors.New("persistence failure")
		}
		return nil
	}
}
func required(key string) string {
	v := os.Getenv(key)
	if v == "" {
		log.Fatal("missing ", key)
	}
	return v
}
func main() {
	cfg, err := config.LoadDefaultConfig(context.Background(), config.WithRetryMaxAttempts(2))
	if err != nil {
		log.Fatal("configuration unavailable")
	}
	mode := required("MODE")
	weatherClient := weather.NewClient(http.DefaultClient, time.Now)
	if mode == "ingest" {
		q := publisher{sqs.NewFromConfig(cfg), required("QUEUE_URL")}
		lambda.Start(q.schedule)
		return
	}
	farm := cache{dynamodb.NewFromConfig(cfg), required("TABLE")}
	store, err := dynamostore.NewStore(farm.db, farm.table)
	if err != nil {
		log.Fatal("invalid store")
	}
	switch mode {
	case "processor":
		lambda.Start(process(store, farm))
	case "api":
		api := app.API{Farm: farm.get, Store: store, Queue: publisher{sqs.NewFromConfig(cfg), required("QUEUE_URL")}, Weather: weatherClient, TokenHash: required("TOKEN_HASH"), Origin: required("ORIGIN")}
		lambda.Start(httpadapter.NewV2(api).ProxyWithContext)
	default:
		log.Fatal("invalid mode")
	}
}
