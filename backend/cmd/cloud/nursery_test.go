package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"testing"
	"time"
)

type sample struct{ at int64 }

func (s sample) Do(_ *http.Request) (*http.Response, error) {
	hours := map[string][]float64{}
	for _, k := range []string{"time", "temperature_2m", "weather_code", "visibility"} {
		hours[k] = make([]float64, 96)
	}
	raw, _ := json.Marshal(map[string]any{"utc_offset_seconds": 19800, "current": map[string]any{"time": s.at, "temperature_2m": 0}, "hourly": hours, "hourly_units": map[string]string{"temperature_2m": "°C", "weather_code": "wmo code", "visibility": "m"}})
	return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(raw))}, nil
}
func TestFarm(t *testing.T) {
	now := time.Now()
	for _, tc := range []struct {
		id     string
		offset int64
		ok     bool
	}{{"1264728", 0, true}, {"1264728", -1801, false}, {"1264728", 61, false}, {"unknown", 0, false}} {
		_, _, err := fetchFarm(t.Context(), tc.id, now, sample{now.Unix() + tc.offset})
		if (err == nil) != tc.ok {
			t.Errorf("unexpected result %v %v", tc, err)
		}
	}
	if (publisher{partial{}, "queue"}).schedule(t.Context()) == nil {
		t.Fatal("missed partial batch")
	}
}
