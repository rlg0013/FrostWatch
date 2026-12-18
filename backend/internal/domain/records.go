package domain

type Severity string

const (
	SeverityLow      Severity = "LOW"
	SeverityModerate Severity = "MODERATE"
	SeverityHigh     Severity = "HIGH"
	SeverityCritical Severity = "CRITICAL"
)

type Source string

const (
	SourceProvider   Source = "provider"
	SourceSimulation Source = "simulation"
)

type IncidentStatus string

const (
	StatusOpen         IncidentStatus = "OPEN"
	StatusAcknowledged IncidentStatus = "ACKNOWLEDGED"
	StatusResolved     IncidentStatus = "RESOLVED"
)

type Thresholds struct {
	SevereVisibilityM  float64 `json:"severeVisibilityM"`
	ReducedVisibilityM float64 `json:"reducedVisibilityM"`
	ColdC              float64 `json:"coldC"`
	StrongWindKmh      float64 `json:"strongWindKmh"`
	Version            string  `json:"version"`
}

type Observation struct {
	EventID            string  `json:"eventId"`
	ZoneID             string  `json:"zoneId"`
	ObservedAt         string  `json:"observedAt"`
	VisibilityMeters   float64 `json:"visibilityMeters"`
	TemperatureCelsius float64 `json:"temperatureCelsius"`
	WindSpeedKmh       float64 `json:"windSpeedKmh"`
	Source             Source  `json:"source"`
	Scope              string  `json:"scope"`
}

type Evaluation struct {
	Observation
	RiskScore    int      `json:"riskScore"`
	Severity     Severity `json:"severity"`
	Factors      []string `json:"factors"`
	EvaluatedAt  string   `json:"evaluatedAt"`
	RulesVersion string   `json:"rulesVersion"`
}

type TimelineEntry struct {
	At      string `json:"at"`
	Kind    string `json:"kind"`
	EventID string `json:"eventId"`
}

type Incident struct {
	IncidentID string          `json:"incidentId"`
	ZoneID     string          `json:"zoneId"`
	Status     IncidentStatus  `json:"status"`
	CreatedAt  string          `json:"createdAt"`
	UpdatedAt  string          `json:"updatedAt"`
	Revision   int             `json:"revision"`
	Evidence   Evaluation      `json:"evidence"`
	Timeline   []TimelineEntry `json:"timeline"`
	Briefing   string          `json:"briefing"`
}

type Zone struct {
	ZoneID     string      `json:"zoneId"`
	Name       string      `json:"name"`
	Latitude   float64     `json:"latitude"`
	Longitude  float64     `json:"longitude"`
	Thresholds Thresholds  `json:"thresholds"`
	Latest     *Evaluation `json:"latest"`
}
