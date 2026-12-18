package main

import (
	"frostwatch/internal/app"
	"github.com/aws/aws-lambda-go/lambda"
)

func main() {
	lambda.Start(func() (map[string]any, error) { return map[string]any{"data": app.Health()}, nil })
}
