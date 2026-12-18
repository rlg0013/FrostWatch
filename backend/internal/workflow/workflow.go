package workflow

import (
	"time"

	"frostwatch/internal/domain"
)

type ApplyOutcome string

const (
	ApplyNoOp            ApplyOutcome = "noop"
	ApplyZoneUpdated     ApplyOutcome = "zone_updated"
	ApplyIncidentOpened  ApplyOutcome = "incident_opened"
	ApplyIncidentUpdated ApplyOutcome = "incident_updated"
	ApplyConflict        ApplyOutcome = "conflict"
)

type ApplyResult struct {
	Outcome ApplyOutcome
	Zone    domain.Zone
	Active  *domain.Incident
	Reason  string
}

type TransitionOutcome string

const (
	TransitionApplied           TransitionOutcome = "applied"
	TransitionStaleRevision     TransitionOutcome = "stale_revision"
	TransitionInvalidTransition TransitionOutcome = "invalid_transition"
)

func ApplyEvaluation(zone domain.Zone, active *domain.Incident, evaluation domain.Evaluation, now time.Time) ApplyResult {
	if (zone.Latest != nil && zone.Latest.Scope != evaluation.Scope) || (active != nil && active.Evidence.Scope != evaluation.Scope) {
		return ApplyResult{Outcome: ApplyConflict, Zone: zone, Active: active, Reason: "scope mismatch"}
	}
	if evaluation.ZoneID != zone.ZoneID {
		return ApplyResult{
			Outcome: ApplyConflict,
			Zone:    zone,
			Active:  active,
			Reason:  "evaluation zone does not match zone state",
		}
	}
	if active != nil && active.ZoneID != zone.ZoneID {
		return ApplyResult{
			Outcome: ApplyConflict,
			Zone:    zone,
			Active:  active,
			Reason:  "active incident zone does not match zone state",
		}
	}
	if zone.Latest != nil {
		if zone.Latest.EventID == evaluation.EventID {
			return ApplyResult{
				Outcome: ApplyNoOp,
				Zone:    zone,
				Active:  active,
				Reason:  "duplicate event",
			}
		}
		latestAt, err := time.Parse(time.RFC3339, zone.Latest.ObservedAt)
		if err != nil {
			return ApplyResult{
				Outcome: ApplyConflict,
				Zone:    zone,
				Active:  active,
				Reason:  "zone latest observation has an invalid timestamp",
			}
		}
		observedAt, err := time.Parse(time.RFC3339, evaluation.ObservedAt)
		if err != nil {
			return ApplyResult{
				Outcome: ApplyConflict,
				Zone:    zone,
				Active:  active,
				Reason:  "evaluation has an invalid timestamp",
			}
		}
		if !observedAt.After(latestAt) {
			return ApplyResult{
				Outcome: ApplyNoOp,
				Zone:    zone,
				Active:  active,
				Reason:  "observation is not newer than zone state",
			}
		}
	}

	updatedZone := zone
	evaluationCopy := cloneEvaluation(evaluation)
	updatedZone.Latest = &evaluationCopy

	activeIncident := active
	if activeIncident != nil && activeIncident.Status == domain.StatusResolved {
		activeIncident = nil
	}

	if evaluation.RiskScore < 50 {
		return ApplyResult{
			Outcome: ApplyZoneUpdated,
			Zone:    updatedZone,
			Active:  activeIncident,
			Reason:  "score below incident threshold",
		}
	}

	nowText := domain.FormatTimestamp(now)
	if activeIncident == nil {
		incident := domain.Incident{
			IncidentID: evaluation.EventID,
			ZoneID:     evaluation.ZoneID,
			Status:     domain.StatusOpen,
			CreatedAt:  nowText,
			UpdatedAt:  nowText,
			Revision:   1,
			Evidence:   cloneEvaluation(evaluation),
			Timeline: []domain.TimelineEntry{
				{At: nowText, Kind: "OPENED", EventID: evaluation.EventID},
			},
			Briefing: BuildBriefing(evaluation),
		}
		return ApplyResult{
			Outcome: ApplyIncidentOpened,
			Zone:    updatedZone,
			Active:  &incident,
		}
	}

	incident := cloneIncident(*activeIncident)
	incident.Evidence = cloneEvaluation(evaluation)
	incident.UpdatedAt = nowText
	incident.Revision++
	incident.Timeline = append(incident.Timeline, domain.TimelineEntry{
		At:      nowText,
		Kind:    "UPDATED",
		EventID: evaluation.EventID,
	})
	incident.Briefing = BuildBriefing(evaluation)
	return ApplyResult{
		Outcome: ApplyIncidentUpdated,
		Zone:    updatedZone,
		Active:  &incident,
	}
}

func TransitionIncident(incident domain.Incident, next domain.IncidentStatus, expectedRevision int, now time.Time) (domain.Incident, TransitionOutcome) {
	if expectedRevision != incident.Revision {
		return cloneIncident(incident), TransitionStaleRevision
	}

	valid := false
	switch incident.Status {
	case domain.StatusOpen:
		valid = next == domain.StatusAcknowledged
	case domain.StatusAcknowledged:
		valid = next == domain.StatusResolved
	}
	if !valid {
		return cloneIncident(incident), TransitionInvalidTransition
	}

	updated := cloneIncident(incident)
	updated.Status = next
	updated.UpdatedAt = domain.FormatTimestamp(now)
	updated.Revision++
	updated.Timeline = append(updated.Timeline, domain.TimelineEntry{
		At:      updated.UpdatedAt,
		Kind:    string(next),
		EventID: incident.Evidence.EventID,
	})
	return updated, TransitionApplied
}

func cloneEvaluation(evaluation domain.Evaluation) domain.Evaluation {
	cloned := evaluation
	if evaluation.Factors != nil {
		cloned.Factors = append([]string{}, evaluation.Factors...)
	}
	return cloned
}

func cloneIncident(incident domain.Incident) domain.Incident {
	cloned := incident
	cloned.Evidence = cloneEvaluation(incident.Evidence)
	if incident.Timeline != nil {
		cloned.Timeline = append([]domain.TimelineEntry(nil), incident.Timeline...)
	}
	return cloned
}
