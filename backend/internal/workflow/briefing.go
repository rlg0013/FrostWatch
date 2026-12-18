package workflow

import (
	"fmt"
	"strings"

	"frostwatch/internal/domain"
)

func BuildBriefing(evaluation domain.Evaluation) string {
	factorText := "No threshold factors."
	if len(evaluation.Factors) > 0 {
		factorText = strings.Join(evaluation.Factors, "; ") + "."
	}
	source := string(evaluation.Source)
	if source == "" {
		source = "unknown"
	}
	return fmt.Sprintf(
		"Zone %s: %s risk, %d/100. %s Observed %s (%s). Rules %s.",
		evaluation.ZoneID,
		evaluation.Severity,
		evaluation.RiskScore,
		factorText,
		evaluation.ObservedAt,
		source,
		evaluation.RulesVersion,
	)
}
