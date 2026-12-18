package domain

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"strings"
	"time"
)

var (
	ErrMissingField      = errors.New("missing required field")
	ErrInvalidField      = errors.New("invalid field")
	ErrUnknownZone       = errors.New("unknown zone")
	ErrInvalidTimestamp  = errors.New("invalid timestamp")
	ErrInvalidSource     = errors.New("invalid source")
	ErrInvalidScope      = errors.New("invalid scope")
	ErrInvalidThresholds = errors.New("invalid thresholds")
)

func StableEventID(scope, zoneID, observedAt string) string {
	sum := sha256.Sum256([]byte(scope + "|" + zoneID + "|" + observedAt))
	return hex.EncodeToString(sum[:])
}

func FormatTimestamp(value time.Time) string {
	return value.UTC().Truncate(time.Second).Format(time.RFC3339)
}

func NormalizeTimestamp(value string) (string, error) {
	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		return "", fmt.Errorf("%w: %q", ErrInvalidTimestamp, value)
	}
	if parsed.Nanosecond() != 0 {
		return "", fmt.Errorf("%w: %q", ErrInvalidTimestamp, value)
	}
	canonical := parsed.UTC().Format(time.RFC3339)
	if canonical != value {
		return "", fmt.Errorf("%w: %q", ErrInvalidTimestamp, value)
	}
	return canonical, nil
}

func ValidateThresholds(thresholds Thresholds) error {
	values := []struct {
		name  string
		value float64
	}{
		{name: "severeVisibilityM", value: thresholds.SevereVisibilityM},
		{name: "reducedVisibilityM", value: thresholds.ReducedVisibilityM},
		{name: "coldC", value: thresholds.ColdC},
		{name: "strongWindKmh", value: thresholds.StrongWindKmh},
	}
	for _, item := range values {
		if math.IsNaN(item.value) || math.IsInf(item.value, 0) {
			return fmt.Errorf("%w: %s must be finite", ErrInvalidThresholds, item.name)
		}
	}
	if thresholds.SevereVisibilityM <= 0 {
		return fmt.Errorf("%w: severeVisibilityM must be positive", ErrInvalidThresholds)
	}
	if thresholds.ReducedVisibilityM <= thresholds.SevereVisibilityM {
		return fmt.Errorf("%w: reducedVisibilityM must exceed severeVisibilityM", ErrInvalidThresholds)
	}
	if thresholds.StrongWindKmh <= 0 {
		return fmt.Errorf("%w: strongWindKmh must be positive", ErrInvalidThresholds)
	}
	if strings.TrimSpace(thresholds.Version) == "" {
		return fmt.Errorf("%w: version must not be empty", ErrInvalidThresholds)
	}
	return nil
}

func ValidateObservation(obs Observation) error {
	if _, ok := DemoZoneByID(obs.ZoneID); !ok {
		return fmt.Errorf("%w: %q", ErrUnknownZone, obs.ZoneID)
	}
	if err := ValidateScope(obs.Scope, obs.Source); err != nil {
		return err
	}
	if _, err := NormalizeTimestamp(obs.ObservedAt); err != nil {
		return err
	}
	if strings.TrimSpace(obs.EventID) == "" {
		return missing("eventId")
	}
	expected := StableEventID(obs.Scope, obs.ZoneID, obs.ObservedAt)
	if obs.EventID != expected {
		return fmt.Errorf("%w: eventId does not match scope, zoneId and observedAt", ErrInvalidField)
	}
	if err := validateFinite("visibilityMeters", obs.VisibilityMeters); err != nil {
		return err
	}
	if err := validateFinite("temperatureCelsius", obs.TemperatureCelsius); err != nil {
		return err
	}
	if err := validateFinite("windSpeedKmh", obs.WindSpeedKmh); err != nil {
		return err
	}
	if obs.VisibilityMeters < 0 {
		return fmt.Errorf("%w: visibilityMeters must not be negative", ErrInvalidField)
	}
	if obs.WindSpeedKmh < 0 {
		return fmt.Errorf("%w: windSpeedKmh must not be negative", ErrInvalidField)
	}
	return nil
}

var validRun = regexp.MustCompile("^[A-Za-z0-9_-]{1,64}$")

func ValidateScope(scope string, source Source) error {
	switch source {
	case SourceProvider:
		if scope != "provider" {
			return fmt.Errorf("%w: provider source requires scope %q", ErrInvalidScope, "provider")
		}
	case SourceSimulation:
		if !validRun.MatchString(scope) || scope == "provider" {
			return fmt.Errorf("%w: simulation source requires a run id scope", ErrInvalidScope)
		}
	default:
		return fmt.Errorf("%w: %q", ErrInvalidSource, source)
	}
	return nil
}

func DecodeObservationJSON(data []byte) (Observation, error) {
	type rawObservation struct {
		EventID            *string  `json:"eventId"`
		ZoneID             *string  `json:"zoneId"`
		ObservedAt         *string  `json:"observedAt"`
		VisibilityMeters   *float64 `json:"visibilityMeters"`
		TemperatureCelsius *float64 `json:"temperatureCelsius"`
		WindSpeedKmh       *float64 `json:"windSpeedKmh"`
		Source             *string  `json:"source"`
		Scope              *string  `json:"scope"`
	}

	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var raw rawObservation
	if err := decoder.Decode(&raw); err != nil {
		return Observation{}, fmt.Errorf("%w: %v", ErrInvalidField, err)
	}
	if err := ensureJSONEOF(decoder); err != nil {
		return Observation{}, err
	}

	fields := []struct {
		name    string
		present bool
	}{
		{name: "eventId", present: raw.EventID != nil},
		{name: "zoneId", present: raw.ZoneID != nil},
		{name: "observedAt", present: raw.ObservedAt != nil},
		{name: "visibilityMeters", present: raw.VisibilityMeters != nil},
		{name: "temperatureCelsius", present: raw.TemperatureCelsius != nil},
		{name: "windSpeedKmh", present: raw.WindSpeedKmh != nil},
		{name: "source", present: raw.Source != nil},
		{name: "scope", present: raw.Scope != nil},
	}
	for _, field := range fields {
		if !field.present {
			return Observation{}, missing(field.name)
		}
	}

	obs := Observation{
		EventID:            *raw.EventID,
		ZoneID:             *raw.ZoneID,
		ObservedAt:         *raw.ObservedAt,
		VisibilityMeters:   *raw.VisibilityMeters,
		TemperatureCelsius: *raw.TemperatureCelsius,
		WindSpeedKmh:       *raw.WindSpeedKmh,
		Source:             Source(*raw.Source),
		Scope:              *raw.Scope,
	}
	if err := ValidateObservation(obs); err != nil {
		return Observation{}, err
	}
	return obs, nil
}

func missing(field string) error {
	return fmt.Errorf("%w: %s", ErrMissingField, field)
}

func validateFinite(field string, value float64) error {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return fmt.Errorf("%w: %s must be finite", ErrInvalidField, field)
	}
	return nil
}

func ensureJSONEOF(decoder *json.Decoder) error {
	var extra any
	err := decoder.Decode(&extra)
	if err == io.EOF {
		return nil
	}
	if err == nil {
		return fmt.Errorf("%w: trailing JSON value", ErrInvalidField)
	}
	return fmt.Errorf("%w: %v", ErrInvalidField, err)
}
