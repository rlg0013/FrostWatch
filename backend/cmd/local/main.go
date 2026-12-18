package main

import (
	"context"
	"frostwatch/internal/app"
	"frostwatch/internal/weather"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	token := os.Getenv("FROSTWATCH_TOKEN")
	if token == "" {
		log.Fatal("set FROSTWATCH_TOKEN for local writes")
	}
	s := app.NewMemory()
	q := make(app.Queue, 32)
	go q.Run(context.Background(), s)
	server := http.Server{Addr: "127.0.0.1:8080", Handler: app.API{Store: s, Queue: q, Token: token, Weather: weather.NewClient(http.DefaultClient, time.Now)}, ReadTimeout: 5 * time.Second, WriteTimeout: 16 * time.Second}
	log.Println("listening on", server.Addr)
	log.Fatal(server.ListenAndServe())
}
