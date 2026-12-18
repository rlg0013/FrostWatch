package domain

import (
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"
)

func validObservationMap() map[string]any {
	observedAt := "2026-12-17T01:30:00Z"
	return map[string]any{
		"eventId":            StableEventID("provider", ZoneNorthGate, observedAt),
		"zoneId":             ZoneNorthGate,
		"observedAt":         observedAt,
		"visibilityMeters":   0,
		"temperatureCelsius": 0,
		"windSpeedKmh":       0,
		"source":             "provider",
		"scope":              "provider",
	}
}

func mustMarshal(t *testing.T, value any) []byte {
	t.Helper()
	data, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return data
}

func TestDecodeObservationJSONAcceptsNumericZero(t *testing.T) {
	obs, err := DecodeObservationJSON(mustMarshal(t, validObservationMap()))
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	if obs.VisibilityMeters != 0 || obs.TemperatureCelsius != 0 || obs.WindSpeedKmh != 0 {
		t.Fatalf("zero values not preserved: %+v", obs)
	}
}

func TestDecodeObservationJSONRejectsMissingFields(t *testing.T) {
	fields := []string{
		"eventId",
		"zoneId",
		"observedAt",
		"visibilityMeters",
		"temperatureCelsius",
		"windSpeedKmh",
		"source",
		"scope",
	}
	for _, field := range fields {
		t.Run(field, func(t *testing.T) {
			data := validObservationMap()
			delete(data, field)
			_, err := DecodeObservationJSON(mustMarshal(t, data))
			if !errors.Is(err, ErrMissingField) {
				t.Fatalf("error = %v, want ErrMissingField", err)
			}
		})
	}
}

func TestDecodeObservationJSONRejectsUnknownField(t *testing.T) {
	data := validObservationMap()
	data["extra"] = 1
	_, err := DecodeObservationJSON(mustMarshal(t, data))
	if !errors.Is(err, ErrInvalidField) {
		t.Fatalf("error = %v, want ErrInvalidField", err)
	}
}

func TestDecodeObservationJSONRejectsTrailingValue(t *testing.T) {
	data := append(mustMarshal(t, validObservationMap()), []byte(" {}")...)
	_, err := DecodeObservationJSON(data)
	if !errors.Is(err, ErrInvalidField) {
		t.Fatalf("error = %v, want ErrInvalidField", err)
	}
}

func TestDecodeObservationJSONRejectsNonFiniteNumber(t *testing.T) {
	eventID := StableEventID("provider", ZoneNorthGate, "2026-12-17T01:30:00Z")
	data := []byte(`{"eventId":"` + eventID + `","zoneId":"north","observedAt":"2026-12-17T01:30:00Z","visibilityMeters":1e400,"temperatureCelsius":0,"windSpeedKmh":0,"source":"provider","scope":"provider"}`)
	_, err := DecodeObservationJSON(data)
	if !errors.Is(err, ErrInvalidField) {
		t.Fatalf("error = %v, want ErrInvalidField", err)
	}
}

func TestDecodeObservationJSONRejectsNegativeValues(t *testing.T) {
	tests := []struct {
		name  string
		field string
	}{
		{name: "negative visibility", field: "visibilityMeters"},
		{name: "negative wind", field: "windSpeedKmh"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			data := validObservationMap()
			data[tt.field] = -1
			_, err := DecodeObservationJSON(mustMarshal(t, data))
			if !errors.Is(err, ErrInvalidField) {
				t.Fatalf("error = %v, want ErrInvalidField", err)
			}
		})
	}
}

func TestDecodeObservationJSONRejectsUnknownZone(t *testing.T) {
	data := validObservationMap()
	data["zoneId"] = "unknown"
	_, err := DecodeObservationJSON(mustMarshal(t, data))
	if !errors.Is(err, ErrUnknownZone) {
		t.Fatalf("error = %v, want ErrUnknownZone", err)
	}
}

func TestDecodeObservationJSONRejectsInvalidTimestamp(t *testing.T) {
	values := []string{
		"not-a-time",
		"2026-12-17T01:30:00.123Z",
		"2026-12-17T01:30:00+00:00",
		"2026-12-17T01:30:00+05:30",
	}
	for _, value := range values {
		t.Run(value, func(t *testing.T) {
			data := validObservationMap()
			data["observedAt"] = value
			_, err := DecodeObservationJSON(mustMarshal(t, data))
			if !errors.Is(err, ErrInvalidTimestamp) {
				t.Fatalf("error = %v, want ErrInvalidTimestamp", err)
			}
		})
	}
}

func TestDecodeObservationJSONRejectsInvalidSource(t *testing.T) {
	data := validObservationMap()
	data["source"] = "sensor"
	_, err := DecodeObservationJSON(mustMarshal(t, data))
	if !errors.Is(err, ErrInvalidSource) {
		t.Fatalf("error = %v, want ErrInvalidSource", err)
	}
}

func TestDecodeObservationJSONRejectsInvalidScope(t *testing.T) {
	tests := []struct {
		name   string
		source string
		scope  string
	}{
		{name: "provider source with run id", source: "provider", scope: "run-1"},
		{name: "simulation source with provider scope", source: "simulation", scope: "provider"},
		{name: "simulation source with empty scope", source: "simulation", scope: ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			data := validObservationMap()
			data["source"] = tt.source
			data["scope"] = tt.scope
			_, err := DecodeObservationJSON(mustMarshal(t, data))
			if !errors.Is(err, ErrInvalidScope) {
				t.Fatalf("error = %v, want ErrInvalidScope", err)
			}
		})
	}
}

func TestDecodeObservationJSONRejectsEventIDMismatch(t *testing.T) {
	data := validObservationMap()
	data["eventId"] = strings.Repeat("a", 64)
	_, err := DecodeObservationJSON(mustMarshal(t, data))
	if !errors.Is(err, ErrInvalidField) {
		t.Fatalf("error = %v, want ErrInvalidField", err)
	}
}

func TestDecodeObservationJSONAcceptsNegativeTemperature(t *testing.T) {
	data := validObservationMap()
	data["temperatureCelsius"] = -12.5
	obs, err := DecodeObservationJSON(mustMarshal(t, data))
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	if obs.TemperatureCelsius != -12.5 {
		t.Fatalf("temperature = %v, want -12.5", obs.TemperatureCelsius)
	}
}

func TestValidateObservationRejectsNonFinite(t *testing.T) {
	base := Observation{
		EventID:            StableEventID("provider", ZoneNorthGate, "2026-12-17T01:30:00Z"),
		ZoneID:             ZoneNorthGate,
		ObservedAt:         "2026-12-17T01:30:00Z",
		VisibilityMeters:   100,
		TemperatureCelsius: 10,
		WindSpeedKmh:       5,
		Source:             SourceProvider,
		Scope:              "provider",
	}
	tests := []struct {
		name   string
		mutate func(*Observation)
	}{
		{name: "visibility infinity", mutate: func(obs *Observation) { obs.VisibilityMeters = math.Inf(1) }},
		{name: "temperature nan", mutate: func(obs *Observation) { obs.TemperatureCelsius = math.NaN() }},
		{name: "wind negative infinity", mutate: func(obs *Observation) { obs.WindSpeedKmh = math.Inf(-1) }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			obs := base
			tt.mutate(&obs)
			err := ValidateObservation(obs)
			if !errors.Is(err, ErrInvalidField) {
				t.Fatalf("error = %v, want ErrInvalidField", err)
			}
		})
	}
}

func TestStableEventID(t *testing.T) {
	got := StableEventID("provider", "north", "2026-12-17T01:30:00Z")
	want := "86c4a7b1b9f396023f609d3de1bc8f0550f957b005022c06cec56dd9e047bd79"
	if got != want {
		t.Fatalf("StableEventID() = %q, want %q", got, want)
	}
	if len(got) != 64 {
		t.Fatalf("length = %d, want 64", len(got))
	}
	if StableEventID("run-1", "north", "2026-12-17T01:30:00Z") == got {
		t.Fatal("scope did not change event id")
	}
	if StableEventID("provider", "lake", "2026-12-17T01:30:00Z") == got {
		t.Fatal("zone did not change event id")
	}
	if StableEventID("provider", "north", "2026-12-17T01:35:00Z") == got {
		t.Fatal("timestamp did not change event id")
	}
}

func TestNormalizeTimestamp(t *testing.T) {
	got, err := NormalizeTimestamp("2026-12-17T01:30:00Z")
	if err != nil {
		t.Fatalf("NormalizeTimestamp() error = %v", err)
	}
	if got != "2026-12-17T01:30:00Z" {
		t.Fatalf("NormalizeTimestamp() = %q", got)
	}
	values := []string{
		"",
		"2026-12-17 01:30:00",
		"2026-12-17T01:30:00.500Z",
		"2026-12-17T01:30:00+00:00",
	}
	for _, value := range values {
		if _, err := NormalizeTimestamp(value); !errors.Is(err, ErrInvalidTimestamp) {
			t.Fatalf("NormalizeTimestamp(%q) error = %v, want ErrInvalidTimestamp", value, err)
		}
	}
}

func TestValidateThresholds(t *testing.T) {
	if err := ValidateThresholds(DefaultThresholds()); err != nil {
		t.Fatalf("default thresholds invalid: %v", err)
	}
	tests := []struct {
		name       string
		thresholds Thresholds
	}{
		{name: "zero severe visibility", thresholds: Thresholds{SevereVisibilityM: 0, ReducedVisibilityM: 1000, ColdC: 3, StrongWindKmh: 40, Version: "v1"}},
		{name: "reduced not above severe", thresholds: Thresholds{SevereVisibilityM: 500, ReducedVisibilityM: 500, ColdC: 3, StrongWindKmh: 40, Version: "v1"}},
		{name: "zero strong wind", thresholds: Thresholds{SevereVisibilityM: 500, ReducedVisibilityM: 1000, ColdC: 3, StrongWindKmh: 0, Version: "v1"}},
		{name: "empty version", thresholds: Thresholds{SevereVisibilityM: 500, ReducedVisibilityM: 1000, ColdC: 3, StrongWindKmh: 40, Version: ""}},
		{name: "nan cold", thresholds: Thresholds{SevereVisibilityM: 500, ReducedVisibilityM: 1000, ColdC: math.NaN(), StrongWindKmh: 40, Version: "v1"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := ValidateThresholds(tt.thresholds); !errors.Is(err, ErrInvalidThresholds) {
				t.Fatalf("error = %v, want ErrInvalidThresholds", err)
			}
		})
	}
}

func TestDemoZones(t *testing.T) {
	zones := DemoZones()
	if len(zones) != 3 {
		t.Fatalf("zones = %d, want 3", len(zones))
	}
	wantNames := map[string]string{
		ZoneNorthGate: "North Gate",
		ZoneLakeRoad:  "Lake Road",
		ZoneMainDepot: "Main Depot",
	}
	seen := make(map[string]bool, len(zones))
	for _, zone := range zones {
		wantName, ok := wantNames[zone.ZoneID]
		if !ok {
			t.Fatalf("unexpected zone id %q", zone.ZoneID)
		}
		if zone.Name != wantName {
			t.Fatalf("zone %q name = %q, want %q", zone.ZoneID, zone.Name, wantName)
		}
		if zone.Latitude == 0 || zone.Longitude == 0 {
			t.Fatalf("zone %q has zero coordinates", zone.ZoneID)
		}
		if zone.Latest != nil {
			t.Fatalf("zone %q latest = %+v, want nil", zone.ZoneID, zone.Latest)
		}
		if zone.Thresholds != DefaultThresholds() {
			t.Fatalf("zone %q thresholds = %+v", zone.ZoneID, zone.Thresholds)
		}
		seen[zone.ZoneID] = true
	}
	if len(seen) != 3 {
		t.Fatalf("unique zones = %d, want 3", len(seen))
	}
	if _, ok := DemoZoneByID(ZoneLakeRoad); !ok {
		t.Fatal("DemoZoneByID did not find lake")
	}
	if _, ok := DemoZoneByID("unknown"); ok {
		t.Fatal("DemoZoneByID found unknown zone")
	}
}
