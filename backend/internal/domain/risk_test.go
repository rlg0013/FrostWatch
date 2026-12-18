package domain

import (
	"testing"
	"time"
)

func testObservation(zoneID string, visibility, temperature, wind float64) Observation {
	return Observation{
		EventID:            "test-event",
		ZoneID:             zoneID,
		ObservedAt:         "2026-12-17T01:30:00Z",
		VisibilityMeters:   visibility,
		TemperatureCelsius: temperature,
		WindSpeedKmh:       wind,
		Source:             SourceSimulation,
		Scope:              "test-run",
	}
}

func TestEvaluateBoundaries(t *testing.T) {
	thresholds := DefaultThresholds()
	now := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)

	tests := []struct {
		name         string
		obs          Observation
		wantScore    int
		wantSeverity Severity
		wantFactors  int
	}{
		{name: "visibility just below severe", obs: testObservation(ZoneNorthGate, 499.999, 10, 0), wantScore: 50, wantSeverity: SeverityHigh, wantFactors: 1},
		{name: "visibility exactly severe", obs: testObservation(ZoneNorthGate, 500, 10, 0), wantScore: 30, wantSeverity: SeverityModerate, wantFactors: 1},
		{name: "visibility just below reduced", obs: testObservation(ZoneNorthGate, 999.999, 10, 0), wantScore: 30, wantSeverity: SeverityModerate, wantFactors: 1},
		{name: "visibility exactly reduced", obs: testObservation(ZoneNorthGate, 1000, 10, 0), wantScore: 0, wantSeverity: SeverityLow, wantFactors: 0},
		{name: "temperature just below cold", obs: testObservation(ZoneNorthGate, 2000, 2.999, 0), wantScore: 20, wantSeverity: SeverityLow, wantFactors: 1},
		{name: "temperature exactly cold", obs: testObservation(ZoneNorthGate, 2000, 3, 0), wantScore: 0, wantSeverity: SeverityLow, wantFactors: 0},
		{name: "wind just above strong", obs: testObservation(ZoneNorthGate, 2000, 10, 40.001), wantScore: 15, wantSeverity: SeverityLow, wantFactors: 1},
		{name: "wind exactly strong", obs: testObservation(ZoneNorthGate, 2000, 10, 40), wantScore: 0, wantSeverity: SeverityLow, wantFactors: 0},
		{name: "all factors", obs: testObservation(ZoneNorthGate, 0, -5, 50), wantScore: 85, wantSeverity: SeverityCritical, wantFactors: 3},
		{name: "reduced visibility with cold and wind", obs: testObservation(ZoneNorthGate, 800, 1, 45), wantScore: 65, wantSeverity: SeverityHigh, wantFactors: 3},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Evaluate(tt.obs, thresholds, now)
			if got.RiskScore != tt.wantScore {
				t.Fatalf("risk score = %d, want %d", got.RiskScore, tt.wantScore)
			}
			if got.Severity != tt.wantSeverity {
				t.Fatalf("severity = %s, want %s", got.Severity, tt.wantSeverity)
			}
			if len(got.Factors) != tt.wantFactors {
				t.Fatalf("factors = %d, want %d", len(got.Factors), tt.wantFactors)
			}
			if got.EvaluatedAt != "2026-12-17T01:30:00Z" {
				t.Fatalf("evaluatedAt = %q", got.EvaluatedAt)
			}
			if got.RulesVersion != thresholds.Version {
				t.Fatalf("rulesVersion = %q, want %q", got.RulesVersion, thresholds.Version)
			}
		})
	}
}

func TestEvaluateFactorOrderAndContent(t *testing.T) {
	got := Evaluate(
		testObservation(ZoneNorthGate, 180, 1, 45),
		DefaultThresholds(),
		time.Date(2026, 12, 17, 1, 35, 0, 0, time.UTC),
	)
	if len(got.Factors) != 3 {
		t.Fatalf("factors = %d, want 3", len(got.Factors))
	}
	want := []string{
		"visibility 180 m below severe threshold 500 m (+50 points)",
		"temperature 1 °C below cold threshold 3 °C (+20 points)",
		"wind 45 km/h above strong threshold 40 km/h (+15 points)",
	}
	for index, wantFactor := range want {
		if got.Factors[index] != wantFactor {
			t.Fatalf("factor %d = %q, want %q", index, got.Factors[index], wantFactor)
		}
	}
}

func TestSeverityForScore(t *testing.T) {
	tests := []struct {
		score int
		want  Severity
	}{
		{score: 0, want: SeverityLow},
		{score: 24, want: SeverityLow},
		{score: 25, want: SeverityModerate},
		{score: 49, want: SeverityModerate},
		{score: 50, want: SeverityHigh},
		{score: 74, want: SeverityHigh},
		{score: 75, want: SeverityCritical},
		{score: 100, want: SeverityCritical},
	}
	for _, tt := range tests {
		if got := SeverityForScore(tt.score); got != tt.want {
			t.Fatalf("SeverityForScore(%d) = %s, want %s", tt.score, got, tt.want)
		}
	}
}

func TestEvaluateZoneOverride(t *testing.T) {
	thresholds := Thresholds{
		SevereVisibilityM:  100,
		ReducedVisibilityM: 200,
		ColdC:              0,
		StrongWindKmh:      10,
		Version:            "v2",
	}
	got := Evaluate(
		testObservation(ZoneLakeRoad, 150, -1, 11),
		thresholds,
		time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC),
	)
	if got.RiskScore != 65 {
		t.Fatalf("risk score = %d, want 65", got.RiskScore)
	}
	if got.Severity != SeverityHigh {
		t.Fatalf("severity = %s, want %s", got.Severity, SeverityHigh)
	}
	if got.RulesVersion != "v2" {
		t.Fatalf("rulesVersion = %q, want v2", got.RulesVersion)
	}
	if len(got.Factors) != 3 {
		t.Fatalf("factors = %d, want 3", len(got.Factors))
	}
}

func TestEvaluateReplayScores(t *testing.T) {
	thresholds := DefaultThresholds()
	now := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)

	tests := []struct {
		name         string
		visibility   float64
		temperature  float64
		wind         float64
		wantScore    int
		wantSeverity Severity
	}{
		{name: "north step 1", visibility: 420, temperature: 5, wind: 12, wantScore: 50, wantSeverity: SeverityHigh},
		{name: "north step 2", visibility: 180, temperature: 1, wind: 45, wantScore: 85, wantSeverity: SeverityCritical},
		{name: "north step 3", visibility: 1400, temperature: 6, wind: 10, wantScore: 0, wantSeverity: SeverityLow},
		{name: "lake", visibility: 800, temperature: 6, wind: 10, wantScore: 30, wantSeverity: SeverityModerate},
		{name: "depot", visibility: 1500, temperature: 6, wind: 10, wantScore: 0, wantSeverity: SeverityLow},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Evaluate(testObservation(ZoneNorthGate, tt.visibility, tt.temperature, tt.wind), thresholds, now)
			if got.RiskScore != tt.wantScore {
				t.Fatalf("risk score = %d, want %d", got.RiskScore, tt.wantScore)
			}
			if got.Severity != tt.wantSeverity {
				t.Fatalf("severity = %s, want %s", got.Severity, tt.wantSeverity)
			}
		})
	}
}

func TestDefaultThresholds(t *testing.T) {
	got := DefaultThresholds()
	want := Thresholds{
		SevereVisibilityM:  500,
		ReducedVisibilityM: 1000,
		ColdC:              3,
		StrongWindKmh:      40,
		Version:            "v1",
	}
	if got != want {
		t.Fatalf("DefaultThresholds() = %+v, want %+v", got, want)
	}
}
