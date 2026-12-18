package domain

import (
	"fmt"
	"strconv"
	"time"
)

const (
	DefaultSevereVisibilityM  = 500.0
	DefaultReducedVisibilityM = 1000.0
	DefaultColdC              = 3.0
	DefaultStrongWindKmh      = 40.0
	DefaultRulesVersion       = "v1"
)

func DefaultThresholds() Thresholds {
	return Thresholds{
		SevereVisibilityM:  DefaultSevereVisibilityM,
		ReducedVisibilityM: DefaultReducedVisibilityM,
		ColdC:              DefaultColdC,
		StrongWindKmh:      DefaultStrongWindKmh,
		Version:            DefaultRulesVersion,
	}
}

func SeverityForScore(score int) Severity {
	switch {
	case score >= 75:
		return SeverityCritical
	case score >= 50:
		return SeverityHigh
	case score >= 25:
		return SeverityModerate
	default:
		return SeverityLow
	}
}

func Evaluate(obs Observation, thresholds Thresholds, now time.Time) Evaluation {
	score := 0
	factors := make([]string, 0, 3)

	if obs.VisibilityMeters < thresholds.SevereVisibilityM {
		score += 50
		factors = append(factors, fmt.Sprintf(
			"visibility %s m below severe threshold %s m (+50 points)",
			formatNumber(obs.VisibilityMeters),
			formatNumber(thresholds.SevereVisibilityM),
		))
	} else if obs.VisibilityMeters < thresholds.ReducedVisibilityM {
		score += 30
		factors = append(factors, fmt.Sprintf(
			"visibility %s m below reduced threshold %s m (+30 points)",
			formatNumber(obs.VisibilityMeters),
			formatNumber(thresholds.ReducedVisibilityM),
		))
	}

	if obs.TemperatureCelsius < thresholds.ColdC {
		score += 20
		factors = append(factors, fmt.Sprintf(
			"temperature %s °C below cold threshold %s °C (+20 points)",
			formatNumber(obs.TemperatureCelsius),
			formatNumber(thresholds.ColdC),
		))
	}

	if obs.WindSpeedKmh > thresholds.StrongWindKmh {
		score += 15
		factors = append(factors, fmt.Sprintf(
			"wind %s km/h above strong threshold %s km/h (+15 points)",
			formatNumber(obs.WindSpeedKmh),
			formatNumber(thresholds.StrongWindKmh),
		))
	}

	if score > 100 {
		score = 100
	}
	if score < 0 {
		score = 0
	}

	return Evaluation{
		Observation:  obs,
		RiskScore:    score,
		Severity:     SeverityForScore(score),
		Factors:      factors,
		EvaluatedAt:  FormatTimestamp(now),
		RulesVersion: thresholds.Version,
	}
}

func formatNumber(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}
