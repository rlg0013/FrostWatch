package weather

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"frostwatch/internal/domain"
)

const (
	sampleCurrentTime = "2026-12-17T15:15:00Z"
	sampleNow         = "2026-12-17T15:20:00Z"
)

func northGate(t *testing.T) domain.Zone {
	t.Helper()
	zone, ok := domain.DemoZoneByID(domain.ZoneNorthGate)
	if !ok {
		t.Fatal("north gate demo zone missing")
	}
	return zone
}

func mustTime(t *testing.T, value string) time.Time {
	t.Helper()
	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		t.Fatalf("parse time %q: %v", value, err)
	}
	return parsed
}

func readSample(t *testing.T) map[string]any {
	t.Helper()
	data, err := os.ReadFile("testdata/sample_response.json")
	if err != nil {
		t.Fatalf("read sample: %v", err)
	}
	var document map[string]any
	if err := json.Unmarshal(data, &document); err != nil {
		t.Fatalf("decode sample: %v", err)
	}
	return document
}

func encodeSample(t *testing.T, document map[string]any) []byte {
	t.Helper()
	data, err := json.Marshal(document)
	if err != nil {
		t.Fatalf("encode sample: %v", err)
	}
	return data
}

func clientForHandler(t *testing.T, handler http.HandlerFunc, now time.Time) *Client {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	client := NewClient(server.Client(), func() time.Time { return now })
	client.BaseURL = server.URL + "/v1/forecast"
	client.Timeout = 2 * time.Second
	return client
}

func clientForBody(t *testing.T, body []byte, now time.Time) *Client {
	t.Helper()
	return clientForHandler(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(body)
	}, now)
}

func TestFetchCurrentSuccessAndRequestContract(t *testing.T) {
	body, err := os.ReadFile("testdata/sample_response.json")
	if err != nil {
		t.Fatalf("read sample: %v", err)
	}
	client := clientForHandler(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("method = %q, want GET", r.Method)
		}
		if r.URL.Path != "/v1/forecast" {
			t.Errorf("path = %q, want /v1/forecast", r.URL.Path)
		}
		query := r.URL.Query()
		expected := map[string]string{
			"latitude":         "28.7301",
			"longitude":        "77.1152",
			"current":          "temperature_2m,visibility,wind_speed_10m",
			"hourly":           "temperature_2m,visibility,wind_speed_10m",
			"temperature_unit": "celsius",
			"wind_speed_unit":  "kmh",
			"timeformat":       "iso8601",
			"timezone":         "UTC",
			"forecast_days":    "2",
			"past_days":        "1",
		}
		for key, want := range expected {
			if got := query.Get(key); got != want {
				t.Errorf("query %s = %q, want %q", key, got, want)
			}
		}
		if query.Has("apikey") {
			t.Error("request unexpectedly contains an API key")
		}
		if !strings.Contains(r.Header.Get("Accept"), "application/json") {
			t.Errorf("Accept = %q", r.Header.Get("Accept"))
		}
		if !strings.Contains(r.Header.Get("User-Agent"), "FrostWatch/1.0") {
			t.Errorf("User-Agent = %q", r.Header.Get("User-Agent"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(body)
	}, mustTime(t, sampleNow))

	zone := northGate(t)
	observation, err := client.Fetch(context.Background(), zone)
	if err != nil {
		t.Fatalf("Fetch() error = %v", err)
	}

	if observation.ObservedAt != sampleCurrentTime {
		t.Errorf("ObservedAt = %q, want %q", observation.ObservedAt, sampleCurrentTime)
	}
	if observation.ZoneID != zone.ZoneID || observation.Source != domain.SourceProvider || observation.Scope != "provider" {
		t.Errorf("identity fields = %+v", observation)
	}
	if observation.VisibilityMeters != 6660 || observation.TemperatureCelsius != 13.7 || observation.WindSpeedKmh != 7.2 {
		t.Errorf("values = visibility %v, temperature %v, wind %v", observation.VisibilityMeters, observation.TemperatureCelsius, observation.WindSpeedKmh)
	}
	wantID := domain.StableEventID("provider", zone.ZoneID, sampleCurrentTime)
	if observation.EventID != wantID {
		t.Errorf("EventID = %q, want %q", observation.EventID, wantID)
	}
	if err := domain.ValidateObservation(observation); err != nil {
		t.Errorf("returned observation failed domain validation: %v", err)
	}
}

func TestFetchPreservesZeroValues(t *testing.T) {
	body := []byte(`{
		"utc_offset_seconds": 0,
		"current_units": {"temperature_2m": "°C", "visibility": "m", "wind_speed_10m": "km/h"},
		"current": {"time": "2026-12-17T15:15", "temperature_2m": 0, "visibility": 0, "wind_speed_10m": 0},
		"hourly_units": {"temperature_2m": "°C", "visibility": "m", "wind_speed_10m": "km/h"},
		"hourly": {"time": [], "temperature_2m": [], "visibility": [], "wind_speed_10m": []}
	}`)
	client := clientForBody(t, body, mustTime(t, sampleNow))
	observation, err := client.Fetch(context.Background(), northGate(t))
	if err != nil {
		t.Fatalf("Fetch() error = %v", err)
	}
	if observation.VisibilityMeters != 0 || observation.TemperatureCelsius != 0 || observation.WindSpeedKmh != 0 {
		t.Errorf("zero values changed: %+v", observation)
	}
	if observation.ObservedAt != sampleCurrentTime {
		t.Errorf("ObservedAt = %q, want %q", observation.ObservedAt, sampleCurrentTime)
	}
	if err := domain.ValidateObservation(observation); err != nil {
		t.Errorf("returned observation failed domain validation: %v", err)
	}
}

func TestFetchFallsBackToWholeHourlyReadingAtOrBeforeNow(t *testing.T) {
	document := readSample(t)
	current := document["current"].(map[string]any)
	current["visibility"] = nil
	current["temperature_2m"] = 99.0
	current["wind_speed_10m"] = 99.0
	hourly := document["hourly"].(map[string]any)
	hourly["time"] = []string{"2026-12-17T14:00", "2026-12-17T15:00", "2026-12-17T16:00"}
	hourly["temperature_2m"] = []float64{10.5, 11.25, 44.0}
	hourly["visibility"] = []float64{500.0, 550.0, 9999.0}
	hourly["wind_speed_10m"] = []float64{2.0, 3.5, 77.0}

	client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
	observation, err := client.Fetch(context.Background(), northGate(t))
	if err != nil {
		t.Fatalf("Fetch() error = %v", err)
	}
	if observation.ObservedAt != "2026-12-17T15:00:00Z" {
		t.Errorf("ObservedAt = %q, want hourly valid time at or before now", observation.ObservedAt)
	}
	if observation.VisibilityMeters != 550 || observation.TemperatureCelsius != 11.25 || observation.WindSpeedKmh != 3.5 {
		t.Errorf("fallback values = visibility %v, temperature %v, wind %v; want whole 15:00 row", observation.VisibilityMeters, observation.TemperatureCelsius, observation.WindSpeedKmh)
	}
	if observation.Source != domain.SourceProvider || observation.Scope != "provider" {
		t.Errorf("fallback identity = %+v", observation)
	}
	wantID := domain.StableEventID("provider", domain.ZoneNorthGate, "2026-12-17T15:00:00Z")
	if observation.EventID != wantID {
		t.Errorf("EventID = %q, want %q", observation.EventID, wantID)
	}
}

func TestFetchSkipsIncompleteAndFutureHours(t *testing.T) {
	document := readSample(t)
	document["current"].(map[string]any)["visibility"] = nil
	hourly := document["hourly"].(map[string]any)
	hourly["time"] = []string{"2026-12-17T13:00", "2026-12-17T14:00", "2026-12-17T15:00", "2026-12-17T16:00"}
	hourly["temperature_2m"] = []float64{8.0, 12.0, 13.0, 14.0}
	hourly["visibility"] = []any{900.0, 700.0, nil, 100.0}
	hourly["wind_speed_10m"] = []float64{1.0, 2.0, 3.0, 4.0}

	client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
	observation, err := client.Fetch(context.Background(), northGate(t))
	if err != nil {
		t.Fatalf("Fetch() error = %v", err)
	}
	if observation.ObservedAt != "2026-12-17T14:00:00Z" {
		t.Errorf("ObservedAt = %q, want latest complete hour at/before now", observation.ObservedAt)
	}
	if observation.VisibilityMeters != 700 || observation.TemperatureCelsius != 12 || observation.WindSpeedKmh != 2 {
		t.Errorf("fallback values = %+v", observation)
	}
}

func TestFetchRejectsUnavailableValues(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(map[string]any)
		want   error
	}{
		{
			name: "current and hourly visibility missing",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = nil
				document["hourly"].(map[string]any)["visibility"] = []any{nil, nil, nil}
			},
			want: ErrMissingValue,
		},
		{
			name: "no current or hourly blocks",
			mutate: func(document map[string]any) {
				delete(document, "current")
				delete(document, "hourly")
			},
			want: ErrMissingValue,
		},
		{
			name: "only future hourly rows",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = nil
				hourly := document["hourly"].(map[string]any)
				hourly["time"] = []string{"2026-12-17T16:00", "2026-12-17T17:00"}
				hourly["temperature_2m"] = []float64{13, 13}
				hourly["visibility"] = []float64{7000, 7000}
				hourly["wind_speed_10m"] = []float64{5, 5}
			},
			want: ErrMissingValue,
		},
		{
			name: "misaligned hourly arrays",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = nil
				document["hourly"].(map[string]any)["temperature_2m"] = []float64{1}
			},
			want: ErrMalformedResponse,
		},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			document := readSample(t)
			testCase.mutate(document)
			client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, testCase.want) {
				t.Fatalf("Fetch() error = %v, want %v", err, testCase.want)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned fabricated observation %+v on error", observation)
			}
		})
	}
}

func TestFetchRejectsMalformedTime(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(map[string]any)
	}{
		{
			name: "current time malformed",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["time"] = "2026-13-40T25:61"
			},
		},
		{
			name: "current time missing",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["time"] = nil
			},
		},
		{
			name: "hourly time malformed during fallback",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = nil
				document["hourly"].(map[string]any)["time"] = []string{"not-a-time", "2026-12-17T15:00", "2026-12-17T16:00"}
			},
		},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			document := readSample(t)
			testCase.mutate(document)
			client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, ErrMalformedTime) {
				t.Fatalf("Fetch() error = %v, want %v", err, ErrMalformedTime)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned observation %+v on error", observation)
			}
		})
	}
}

func TestFetchRejectsWrongUnits(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(map[string]any)
	}{
		{
			name: "current temperature fahrenheit",
			mutate: func(document map[string]any) {
				document["current_units"].(map[string]any)["temperature_2m"] = "°F"
			},
		},
		{
			name: "current visibility kilometres",
			mutate: func(document map[string]any) {
				document["current_units"].(map[string]any)["visibility"] = "km"
			},
		},
		{
			name: "current wind metres per second",
			mutate: func(document map[string]any) {
				document["current_units"].(map[string]any)["wind_speed_10m"] = "m/s"
			},
		},
		{
			name: "current units missing",
			mutate: func(document map[string]any) {
				delete(document, "current_units")
			},
		},
		{
			name: "hourly units wrong while current complete",
			mutate: func(document map[string]any) {
				document["hourly_units"].(map[string]any)["visibility"] = "km"
			},
		},
		{
			name: "hourly units wrong during fallback",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = nil
				document["hourly_units"].(map[string]any)["visibility"] = "km"
			},
		},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			document := readSample(t)
			testCase.mutate(document)
			client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, ErrWrongUnits) {
				t.Fatalf("Fetch() error = %v, want %v", err, ErrWrongUnits)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned observation %+v on error", observation)
			}
		})
	}
}

func TestFetchRejectsNonUTCAndInvalidValues(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(map[string]any)
		want   error
	}{
		{
			name: "non-zero utc offset",
			mutate: func(document map[string]any) {
				document["utc_offset_seconds"] = 19800
			},
			want: ErrUnexpectedTimezone,
		},
		{
			name: "missing utc offset",
			mutate: func(document map[string]any) {
				delete(document, "utc_offset_seconds")
			},
			want: ErrMalformedResponse,
		},
		{
			name: "negative visibility",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["visibility"] = -1
			},
			want: ErrInvalidValue,
		},
		{
			name: "negative wind",
			mutate: func(document map[string]any) {
				document["current"].(map[string]any)["wind_speed_10m"] = -0.1
			},
			want: ErrInvalidValue,
		},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			document := readSample(t)
			testCase.mutate(document)
			client := clientForBody(t, encodeSample(t, document), mustTime(t, sampleNow))
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, testCase.want) {
				t.Fatalf("Fetch() error = %v, want %v", err, testCase.want)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned observation %+v on error", observation)
			}
		})
	}
}

func TestFetchRejectsTimeout(t *testing.T) {
	handlerDone := make(chan struct{})
	client := clientForHandler(t, func(w http.ResponseWriter, r *http.Request) {
		defer close(handlerDone)
		select {
		case <-r.Context().Done():
		case <-time.After(1 * time.Second):
		}
	}, mustTime(t, sampleNow))
	client.Timeout = 40 * time.Millisecond

	started := time.Now()
	observation, err := client.Fetch(context.Background(), northGate(t))
	elapsed := time.Since(started)

	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("Fetch() error = %v, want context deadline exceeded", err)
	}
	if !errors.Is(err, ErrUpstreamRequest) {
		t.Errorf("Fetch() error = %v, want ErrUpstreamRequest wrapper", err)
	}
	if elapsed > time.Second {
		t.Errorf("Fetch() took %v; timeout is not bounded", elapsed)
	}
	if observation != (domain.Observation{}) {
		t.Errorf("Fetch() returned observation %+v on timeout", observation)
	}
	select {
	case <-handlerDone:
	case <-time.After(time.Second):
	}
}

func TestFetchRejectsNon200Status(t *testing.T) {
	for _, status := range []int{http.StatusTooManyRequests, http.StatusInternalServerError, http.StatusServiceUnavailable} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			client := clientForHandler(t, func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, "upstream error", status)
			}, mustTime(t, sampleNow))
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, ErrUpstreamStatus) {
				t.Fatalf("Fetch() error = %v, want %v", err, ErrUpstreamStatus)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned observation %+v on non-200", observation)
			}
		})
	}
}

func TestFetchRejectsOversizedAndMalformedResponses(t *testing.T) {
	tests := []struct {
		name   string
		body   []byte
		max    int64
		mutate func(*Client)
		want   error
	}{
		{
			name:   "oversized response",
			body:   []byte("{" + strings.Repeat(" ", 200) + "}"),
			max:    32,
			mutate: nil,
			want:   ErrResponseTooLarge,
		},
		{
			name:   "malformed json",
			body:   []byte(`{"utc_offset_seconds":0,`),
			mutate: nil,
			want:   ErrMalformedResponse,
		},
		{
			name:   "trailing json value",
			body:   []byte(`{"utc_offset_seconds":0}{"extra":true}`),
			mutate: nil,
			want:   ErrMalformedResponse,
		},
		{
			name:   "nil HTTP client",
			body:   nil,
			mutate: func(client *Client) { client.HTTP = nil },
			want:   ErrInvalidConfig,
		},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			client := clientForBody(t, testCase.body, mustTime(t, sampleNow))
			if testCase.max > 0 {
				client.MaxResponseBytes = testCase.max
			}
			if testCase.mutate != nil {
				testCase.mutate(client)
			}
			observation, err := client.Fetch(context.Background(), northGate(t))
			if !errors.Is(err, testCase.want) {
				t.Fatalf("Fetch() error = %v, want %v", err, testCase.want)
			}
			if observation != (domain.Observation{}) {
				t.Errorf("Fetch() returned observation %+v on error", observation)
			}
		})
	}
}

func TestFetchRejectsInvalidZoneBeforeRequest(t *testing.T) {
	requested := false
	client := clientForHandler(t, func(w http.ResponseWriter, r *http.Request) {
		requested = true
	}, mustTime(t, sampleNow))

	zone := northGate(t)
	zone.ZoneID = "unknown"
	observation, err := client.Fetch(context.Background(), zone)
	if !errors.Is(err, ErrInvalidZone) {
		t.Fatalf("Fetch() error = %v, want %v", err, ErrInvalidZone)
	}
	if requested {
		t.Error("Fetch() made an HTTP request for an invalid zone")
	}
	if observation != (domain.Observation{}) {
		t.Errorf("Fetch() returned observation %+v on invalid zone", observation)
	}
}

func TestCurrentFromFutureUsesPastHourly(t *testing.T) {
	var forecast forecastResponse
	if err := json.Unmarshal(encodeSample(t, readSample(t)), &forecast); err != nil {
		t.Fatal(err)
	}
	got, err := selectReading(&forecast, mustTime(t, "2026-12-17T15:10:00Z"))
	if err != nil || !got.at.Equal(mustTime(t, "2026-12-17T15:00:00Z")) {
		t.Fatal(got, err)
	}
}
