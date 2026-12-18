package workflow

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"

	"frostwatch/internal/domain"
)

func demoZone(t *testing.T, zoneID string) domain.Zone {
	t.Helper()
	zone, ok := domain.DemoZoneByID(zoneID)
	if !ok {
		t.Fatalf("zone %q not found", zoneID)
	}
	return zone
}

func newEvaluation(t *testing.T, zone domain.Zone, at time.Time, visibility, temperature, wind float64, scope string) domain.Evaluation {
	t.Helper()
	observedAt := at.Format(time.RFC3339)
	observation := domain.Observation{
		EventID:            domain.StableEventID(scope, zone.ZoneID, observedAt),
		ZoneID:             zone.ZoneID,
		ObservedAt:         observedAt,
		VisibilityMeters:   visibility,
		TemperatureCelsius: temperature,
		WindSpeedKmh:       wind,
		Source:             domain.SourceSimulation,
		Scope:              scope,
	}
	if err := domain.ValidateObservation(observation); err != nil {
		t.Fatalf("observation: %v", err)
	}
	return domain.Evaluate(observation, zone.Thresholds, at)
}

func baseIncident(t *testing.T) domain.Incident {
	t.Helper()
	zone := demoZone(t, domain.ZoneNorthGate)
	at := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)
	evaluation := newEvaluation(t, zone, at, 420, 5, 12, "run-transition")
	result := ApplyEvaluation(zone, nil, evaluation, at)
	if result.Active == nil {
		t.Fatalf("expected incident, outcome = %s", result.Outcome)
	}
	return *result.Active
}

func TestApplySequence(t *testing.T) {
	zone := demoZone(t, domain.ZoneNorthGate)
	scope := "run-sequence"
	t1 := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)

	evaluation1 := newEvaluation(t, zone, t1, 420, 5, 12, scope)
	result := ApplyEvaluation(zone, nil, evaluation1, t1)
	if result.Outcome != ApplyIncidentOpened {
		t.Fatalf("first outcome = %s, want %s", result.Outcome, ApplyIncidentOpened)
	}
	if result.Active == nil {
		t.Fatal("first apply did not open an incident")
	}
	if result.Active.IncidentID != evaluation1.EventID {
		t.Fatalf("incident id = %q, want %q", result.Active.IncidentID, evaluation1.EventID)
	}
	if result.Active.Status != domain.StatusOpen {
		t.Fatalf("status = %s, want OPEN", result.Active.Status)
	}
	if result.Active.Revision != 1 {
		t.Fatalf("revision = %d, want 1", result.Active.Revision)
	}
	if len(result.Active.Timeline) != 1 || result.Active.Timeline[0].Kind != "OPENED" {
		t.Fatalf("timeline = %+v", result.Active.Timeline)
	}
	if result.Active.Briefing == "" {
		t.Fatal("briefing is empty")
	}
	zone = result.Zone
	active := result.Active

	t2 := t1.Add(time.Minute)
	acknowledged, outcome := TransitionIncident(*active, domain.StatusAcknowledged, 1, t2)
	if outcome != TransitionApplied {
		t.Fatalf("acknowledge outcome = %s, want %s", outcome, TransitionApplied)
	}
	if acknowledged.Status != domain.StatusAcknowledged {
		t.Fatalf("status = %s, want ACKNOWLEDGED", acknowledged.Status)
	}
	if acknowledged.Revision != 2 {
		t.Fatalf("revision = %d, want 2", acknowledged.Revision)
	}
	if len(acknowledged.Timeline) != 2 || acknowledged.Timeline[1].Kind != "ACKNOWLEDGED" {
		t.Fatalf("timeline = %+v", acknowledged.Timeline)
	}
	active = &acknowledged

	t3 := t1.Add(2 * time.Minute)
	evaluation2 := newEvaluation(t, zone, t3, 180, 1, 45, scope)
	result = ApplyEvaluation(zone, active, evaluation2, t3)
	if result.Outcome != ApplyIncidentUpdated {
		t.Fatalf("second qualifying outcome = %s, want %s", result.Outcome, ApplyIncidentUpdated)
	}
	if result.Active == nil {
		t.Fatal("second qualifying apply lost the incident")
	}
	if result.Active.Status != domain.StatusAcknowledged {
		t.Fatalf("status = %s, want ACKNOWLEDGED", result.Active.Status)
	}
	if result.Active.Evidence.EventID != evaluation2.EventID {
		t.Fatalf("evidence event id = %q, want %q", result.Active.Evidence.EventID, evaluation2.EventID)
	}
	if result.Active.Revision != 3 {
		t.Fatalf("revision = %d, want 3", result.Active.Revision)
	}
	if len(result.Active.Timeline) != 3 || result.Active.Timeline[2].Kind != "UPDATED" {
		t.Fatalf("timeline = %+v", result.Active.Timeline)
	}
	zone = result.Zone
	active = result.Active

	t4 := t1.Add(3 * time.Minute)
	evaluation3 := newEvaluation(t, zone, t4, 1400, 6, 10, scope)
	result = ApplyEvaluation(zone, active, evaluation3, t4)
	if result.Outcome != ApplyZoneUpdated {
		t.Fatalf("recovery outcome = %s, want %s", result.Outcome, ApplyZoneUpdated)
	}
	if result.Active == nil {
		t.Fatal("recovery lost the active incident")
	}
	if result.Active.Status != domain.StatusAcknowledged {
		t.Fatalf("status = %s, want ACKNOWLEDGED", result.Active.Status)
	}
	if result.Active.Revision != 3 {
		t.Fatalf("revision = %d, want 3", result.Active.Revision)
	}
	if result.Active.Evidence.EventID != evaluation2.EventID {
		t.Fatal("evidence changed on recovery")
	}
	if result.Zone.Latest == nil || result.Zone.Latest.EventID != evaluation3.EventID {
		t.Fatal("zone latest not updated on recovery")
	}
	zone = result.Zone
	active = result.Active

	t5 := t1.Add(4 * time.Minute)
	resolved, outcome := TransitionIncident(*active, domain.StatusResolved, 3, t5)
	if outcome != TransitionApplied {
		t.Fatalf("resolve outcome = %s, want %s", outcome, TransitionApplied)
	}
	if resolved.Status != domain.StatusResolved {
		t.Fatalf("status = %s, want RESOLVED", resolved.Status)
	}
	if resolved.Revision != 4 {
		t.Fatalf("revision = %d, want 4", resolved.Revision)
	}
	if len(resolved.Timeline) != 4 || resolved.Timeline[3].Kind != "RESOLVED" {
		t.Fatalf("timeline = %+v", resolved.Timeline)
	}
	active = &resolved

	result = ApplyEvaluation(zone, active, evaluation3, t5)
	if result.Outcome != ApplyNoOp {
		t.Fatalf("duplicate outcome = %s, want %s", result.Outcome, ApplyNoOp)
	}
	if result.Active == nil || result.Active.Status != domain.StatusResolved {
		t.Fatalf("duplicate changed resolved incident: %+v", result.Active)
	}
	if result.Active.Revision != 4 {
		t.Fatalf("duplicate revision = %d, want 4", result.Active.Revision)
	}

	t6 := t1.Add(5 * time.Minute)
	evaluation4 := newEvaluation(t, zone, t6, 400, 0, 50, scope)
	result = ApplyEvaluation(zone, active, evaluation4, t6)
	if result.Outcome != ApplyIncidentOpened {
		t.Fatalf("new qualifying outcome = %s, want %s", result.Outcome, ApplyIncidentOpened)
	}
	if result.Active == nil {
		t.Fatal("new qualifying reading did not open an incident")
	}
	if result.Active.IncidentID == resolved.IncidentID {
		t.Fatal("new qualifying reading reused the resolved incident id")
	}
	if result.Active.IncidentID != evaluation4.EventID {
		t.Fatalf("incident id = %q, want %q", result.Active.IncidentID, evaluation4.EventID)
	}
	if result.Active.Status != domain.StatusOpen || result.Active.Revision != 1 {
		t.Fatalf("new incident status/revision = %s/%d", result.Active.Status, result.Active.Revision)
	}
}

func TestApplyOlderObservationIsNoOp(t *testing.T) {
	zone := demoZone(t, domain.ZoneNorthGate)
	scope := "run-order"
	t1 := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)

	newest := newEvaluation(t, zone, t1, 420, 5, 12, scope)
	result := ApplyEvaluation(zone, nil, newest, t1)
	zone = result.Zone
	active := result.Active

	older := newEvaluation(t, zone, t1.Add(-time.Minute), 180, 1, 45, scope)
	result = ApplyEvaluation(zone, active, older, t1.Add(time.Minute))
	if result.Outcome != ApplyNoOp {
		t.Fatalf("outcome = %s, want %s", result.Outcome, ApplyNoOp)
	}
	if result.Zone.Latest == nil || result.Zone.Latest.EventID != newest.EventID {
		t.Fatal("older observation replaced newer zone state")
	}
	if result.Active == nil || result.Active.Revision != 1 {
		t.Fatal("older observation changed active incident")
	}
}

func TestApplyZoneMismatchConflict(t *testing.T) {
	zone := demoZone(t, domain.ZoneNorthGate)
	otherZone := demoZone(t, domain.ZoneLakeRoad)
	at := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)
	evaluation := newEvaluation(t, otherZone, at, 420, 5, 12, "run-mismatch")
	result := ApplyEvaluation(zone, nil, evaluation, at)
	if result.Outcome != ApplyConflict {
		t.Fatalf("outcome = %s, want %s", result.Outcome, ApplyConflict)
	}
}

func TestApplyActiveZoneMismatchConflict(t *testing.T) {
	zone := demoZone(t, domain.ZoneNorthGate)
	at := time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC)
	evaluation := newEvaluation(t, zone, at, 420, 5, 12, "run-mismatch")
	active := domain.Incident{
		IncidentID: "other",
		ZoneID:     domain.ZoneLakeRoad,
		Status:     domain.StatusOpen,
		Revision:   1,
	}
	result := ApplyEvaluation(zone, &active, evaluation, at)
	if result.Outcome != ApplyConflict {
		t.Fatalf("outcome = %s, want %s", result.Outcome, ApplyConflict)
	}
}

func TestTransitionIncident(t *testing.T) {
	now := time.Date(2026, 12, 17, 2, 0, 0, 0, time.UTC)
	base := baseIncident(t)
	acknowledged, outcome := TransitionIncident(base, domain.StatusAcknowledged, 1, now)
	if outcome != TransitionApplied {
		t.Fatalf("setup acknowledge outcome = %s", outcome)
	}
	resolved, outcome := TransitionIncident(acknowledged, domain.StatusResolved, 2, now)
	if outcome != TransitionApplied {
		t.Fatalf("setup resolve outcome = %s", outcome)
	}

	type transitionCase struct {
		name         string
		incident     domain.Incident
		next         domain.IncidentStatus
		revision     int
		wantOutcome  TransitionOutcome
		wantStatus   domain.IncidentStatus
		wantRevision int
	}

	tests := []transitionCase{
		{name: "open to acknowledged", incident: base, next: domain.StatusAcknowledged, revision: 1, wantOutcome: TransitionApplied, wantStatus: domain.StatusAcknowledged, wantRevision: 2},
		{name: "open to resolved invalid", incident: base, next: domain.StatusResolved, revision: 1, wantOutcome: TransitionInvalidTransition, wantStatus: domain.StatusOpen, wantRevision: 1},
		{name: "open to open invalid", incident: base, next: domain.StatusOpen, revision: 1, wantOutcome: TransitionInvalidTransition, wantStatus: domain.StatusOpen, wantRevision: 1},
		{name: "stale open revision", incident: base, next: domain.StatusAcknowledged, revision: 0, wantOutcome: TransitionStaleRevision, wantStatus: domain.StatusOpen, wantRevision: 1},
		{name: "acknowledged to resolved", incident: acknowledged, next: domain.StatusResolved, revision: 2, wantOutcome: TransitionApplied, wantStatus: domain.StatusResolved, wantRevision: 3},
		{name: "acknowledged to open invalid", incident: acknowledged, next: domain.StatusOpen, revision: 2, wantOutcome: TransitionInvalidTransition, wantStatus: domain.StatusAcknowledged, wantRevision: 2},
		{name: "stale acknowledged revision", incident: acknowledged, next: domain.StatusResolved, revision: 1, wantOutcome: TransitionStaleRevision, wantStatus: domain.StatusAcknowledged, wantRevision: 2},
		{name: "resolved to acknowledged invalid", incident: resolved, next: domain.StatusAcknowledged, revision: 3, wantOutcome: TransitionInvalidTransition, wantStatus: domain.StatusResolved, wantRevision: 3},
		{name: "unknown next status", incident: base, next: domain.IncidentStatus("UNKNOWN"), revision: 1, wantOutcome: TransitionInvalidTransition, wantStatus: domain.StatusOpen, wantRevision: 1},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, outcome := TransitionIncident(tt.incident, tt.next, tt.revision, now)
			if outcome != tt.wantOutcome {
				t.Fatalf("outcome = %s, want %s", outcome, tt.wantOutcome)
			}
			if got.Status != tt.wantStatus {
				t.Fatalf("status = %s, want %s", got.Status, tt.wantStatus)
			}
			if got.Revision != tt.wantRevision {
				t.Fatalf("revision = %d, want %d", got.Revision, tt.wantRevision)
			}
			if outcome == TransitionApplied {
				if len(got.Timeline) != len(tt.incident.Timeline)+1 {
					t.Fatalf("timeline length = %d, want %d", len(got.Timeline), len(tt.incident.Timeline)+1)
				}
				last := got.Timeline[len(got.Timeline)-1]
				if last.Kind != string(tt.next) {
					t.Fatalf("timeline kind = %q, want %q", last.Kind, tt.next)
				}
				if last.EventID != tt.incident.Evidence.EventID {
					t.Fatalf("timeline event id = %q, want %q", last.EventID, tt.incident.Evidence.EventID)
				}
			} else if !reflect.DeepEqual(got, tt.incident) {
				t.Fatal("failed transition modified the incident")
			}
		})
	}
}

func TestGenerateFogStep(t *testing.T) {
	scope := "run-fog"
	tests := []struct {
		step           int
		wantTime       string
		wantScores     map[string]int
		wantSeverities map[string]domain.Severity
	}{
		{
			step:     1,
			wantTime: "2026-12-17T01:30:00Z",
			wantScores: map[string]int{
				domain.ZoneNorthGate: 50,
				domain.ZoneLakeRoad:  30,
				domain.ZoneMainDepot: 0,
			},
			wantSeverities: map[string]domain.Severity{
				domain.ZoneNorthGate: domain.SeverityHigh,
				domain.ZoneLakeRoad:  domain.SeverityModerate,
				domain.ZoneMainDepot: domain.SeverityLow,
			},
		},
		{
			step:     2,
			wantTime: "2026-12-17T01:35:00Z",
			wantScores: map[string]int{
				domain.ZoneNorthGate: 85,
				domain.ZoneLakeRoad:  30,
				domain.ZoneMainDepot: 0,
			},
			wantSeverities: map[string]domain.Severity{
				domain.ZoneNorthGate: domain.SeverityCritical,
				domain.ZoneLakeRoad:  domain.SeverityModerate,
				domain.ZoneMainDepot: domain.SeverityLow,
			},
		},
		{
			step:     3,
			wantTime: "2026-12-17T01:40:00Z",
			wantScores: map[string]int{
				domain.ZoneNorthGate: 0,
				domain.ZoneLakeRoad:  30,
				domain.ZoneMainDepot: 0,
			},
			wantSeverities: map[string]domain.Severity{
				domain.ZoneNorthGate: domain.SeverityLow,
				domain.ZoneLakeRoad:  domain.SeverityModerate,
				domain.ZoneMainDepot: domain.SeverityLow,
			},
		},
	}

	order := []string{domain.ZoneNorthGate, domain.ZoneLakeRoad, domain.ZoneMainDepot}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("step %d", tt.step), func(t *testing.T) {
			observations, err := GenerateFogStep(scope, tt.step)
			if err != nil {
				t.Fatalf("GenerateFogStep: %v", err)
			}
			if len(observations) != 3 {
				t.Fatalf("observations = %d, want 3", len(observations))
			}
			for index, observation := range observations {
				if observation.ZoneID != order[index] {
					t.Fatalf("observation %d zone = %q, want %q", index, observation.ZoneID, order[index])
				}
				if observation.ObservedAt != tt.wantTime {
					t.Fatalf("observedAt = %q, want %q", observation.ObservedAt, tt.wantTime)
				}
				if observation.Source != domain.SourceSimulation {
					t.Fatalf("source = %q, want simulation", observation.Source)
				}
				if observation.Scope != scope {
					t.Fatalf("scope = %q, want %q", observation.Scope, scope)
				}
				if observation.EventID != domain.StableEventID(scope, observation.ZoneID, observation.ObservedAt) {
					t.Fatal("event id is not stable")
				}
				zone := demoZone(t, observation.ZoneID)
				evaluation := domain.Evaluate(observation, zone.Thresholds, time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC))
				if evaluation.RiskScore != tt.wantScores[observation.ZoneID] {
					t.Fatalf("zone %q score = %d, want %d", observation.ZoneID, evaluation.RiskScore, tt.wantScores[observation.ZoneID])
				}
				if evaluation.Severity != tt.wantSeverities[observation.ZoneID] {
					t.Fatalf("zone %q severity = %s, want %s", observation.ZoneID, evaluation.Severity, tt.wantSeverities[observation.ZoneID])
				}
			}
		})
	}
}

func TestGenerateFogStepIsStable(t *testing.T) {
	first, err := GenerateFogStep("run-stable", 1)
	if err != nil {
		t.Fatalf("first GenerateFogStep: %v", err)
	}
	second, err := GenerateFogStep("run-stable", 1)
	if err != nil {
		t.Fatalf("second GenerateFogStep: %v", err)
	}
	if !reflect.DeepEqual(first, second) {
		t.Fatal("same step produced different observations")
	}
}

func TestGenerateFogStepIndependentScopes(t *testing.T) {
	first, err := GenerateFogStep("run-a", 1)
	if err != nil {
		t.Fatalf("first GenerateFogStep: %v", err)
	}
	second, err := GenerateFogStep("run-b", 1)
	if err != nil {
		t.Fatalf("second GenerateFogStep: %v", err)
	}
	for index := range first {
		if first[index].EventID == second[index].EventID {
			t.Fatalf("scope did not change event id for zone %q", first[index].ZoneID)
		}
	}
}

func TestGenerateFogStepRejectsInvalidInput(t *testing.T) {
	for _, step := range []int{-1, 0, 4} {
		if _, err := GenerateFogStep("run-invalid", step); !errors.Is(err, ErrInvalidStep) {
			t.Fatalf("step %d error = %v, want ErrInvalidStep", step, err)
		}
	}
	for _, scope := range []string{"", "   ", "provider"} {
		if _, err := GenerateFogStep(scope, 1); !errors.Is(err, domain.ErrInvalidScope) {
			t.Fatalf("scope %q error = %v, want ErrInvalidScope", scope, err)
		}
	}
}

func TestFogStepTime(t *testing.T) {
	want := map[int]string{
		1: "2026-12-17T01:30:00Z",
		2: "2026-12-17T01:35:00Z",
		3: "2026-12-17T01:40:00Z",
	}
	for step, wantTime := range want {
		got, err := FogStepTime(step)
		if err != nil {
			t.Fatalf("FogStepTime(%d): %v", step, err)
		}
		if got.Format(time.RFC3339) != wantTime {
			t.Fatalf("FogStepTime(%d) = %s, want %s", step, got.Format(time.RFC3339), wantTime)
		}
	}
	if _, err := FogStepTime(0); !errors.Is(err, ErrInvalidStep) {
		t.Fatalf("FogStepTime(0) error = %v, want ErrInvalidStep", err)
	}
}

func TestBuildBriefing(t *testing.T) {
	zone := demoZone(t, domain.ZoneNorthGate)
	at := time.Date(2026, 12, 17, 1, 35, 0, 0, time.UTC)
	evaluation := newEvaluation(t, zone, at, 180, 1, 45, "run-brief")
	briefing := BuildBriefing(evaluation)
	if briefing != BuildBriefing(evaluation) {
		t.Fatal("briefing is not deterministic")
	}
	for _, want := range []string{
		"Zone north",
		"CRITICAL risk, 85/100",
		"visibility 180 m below severe threshold 500 m (+50 points)",
		"temperature 1 °C below cold threshold 3 °C (+20 points)",
		"wind 45 km/h above strong threshold 40 km/h (+15 points)",
		"Observed 2026-12-17T01:35:00Z",
		"(simulation)",
		"Rules v1",
	} {
		if !strings.Contains(briefing, want) {
			t.Fatalf("briefing %q does not contain %q", briefing, want)
		}
	}

	low := newEvaluation(t, zone, at, 1500, 6, 10, "run-brief")
	lowBriefing := BuildBriefing(low)
	if !strings.Contains(lowBriefing, "No threshold factors.") {
		t.Fatalf("low briefing = %q", lowBriefing)
	}
	if !strings.Contains(lowBriefing, "LOW risk, 0/100") {
		t.Fatalf("low briefing = %q", lowBriefing)
	}
}

func TestScopeIsolation(t *testing.T) {
	if _, err := GenerateFogStep("run#north", 1); err == nil {
		t.Fatal("accepted partition delimiter")
	}
	a, _ := GenerateFogStep("run-a", 1)
	b, _ := GenerateFogStep("run-b", 2)
	z := domain.DemoZones()[0]
	now := time.Now()
	first := ApplyEvaluation(z, nil, domain.Evaluate(a[0], z.Thresholds, now), now)
	e := domain.Evaluate(b[0], z.Thresholds, now)
	if ApplyEvaluation(first.Zone, nil, e, now).Outcome != ApplyConflict || ApplyEvaluation(z, first.Active, e, now).Outcome != ApplyConflict {
		t.Fatal("mixed scopes")
	}
}
