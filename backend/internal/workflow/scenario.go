package workflow

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"frostwatch/internal/domain"
)

var ErrInvalidStep = errors.New("invalid fog replay step")

type fogStep struct {
	at    time.Time
	north [3]float64
	lake  [3]float64
	depot [3]float64
}

var fogSteps = map[int]fogStep{
	1: {
		at:    time.Date(2026, 12, 17, 1, 30, 0, 0, time.UTC),
		north: [3]float64{420, 5, 12},
		lake:  [3]float64{800, 6, 10},
		depot: [3]float64{1500, 6, 10},
	},
	2: {
		at:    time.Date(2026, 12, 17, 1, 35, 0, 0, time.UTC),
		north: [3]float64{180, 1, 45},
		lake:  [3]float64{800, 6, 10},
		depot: [3]float64{1500, 6, 10},
	},
	3: {
		at:    time.Date(2026, 12, 17, 1, 40, 0, 0, time.UTC),
		north: [3]float64{1400, 6, 10},
		lake:  [3]float64{800, 6, 10},
		depot: [3]float64{1500, 6, 10},
	},
}

func FogStepTime(step int) (time.Time, error) {
	definition, ok := fogSteps[step]
	if !ok {
		return time.Time{}, fmt.Errorf("%w: %d", ErrInvalidStep, step)
	}
	return definition.at, nil
}

func GenerateFogStep(scope string, step int) ([]domain.Observation, error) {
	definition, ok := fogSteps[step]
	if !ok {
		return nil, fmt.Errorf("%w: %d", ErrInvalidStep, step)
	}
	if strings.TrimSpace(scope) == "" || scope == "provider" {
		return nil, fmt.Errorf("%w: simulation source requires a run id scope", domain.ErrInvalidScope)
	}

	observedAt := definition.at.Format(time.RFC3339)
	zones := []struct {
		zoneID  string
		reading [3]float64
	}{
		{zoneID: domain.ZoneNorthGate, reading: definition.north},
		{zoneID: domain.ZoneLakeRoad, reading: definition.lake},
		{zoneID: domain.ZoneMainDepot, reading: definition.depot},
	}

	observations := make([]domain.Observation, 0, len(zones))
	for _, zone := range zones {
		observation := domain.Observation{
			EventID:            domain.StableEventID(scope, zone.zoneID, observedAt),
			ZoneID:             zone.zoneID,
			ObservedAt:         observedAt,
			VisibilityMeters:   zone.reading[0],
			TemperatureCelsius: zone.reading[1],
			WindSpeedKmh:       zone.reading[2],
			Source:             domain.SourceSimulation,
			Scope:              scope,
		}
		if err := domain.ValidateObservation(observation); err != nil {
			return nil, fmt.Errorf("generated observation is invalid: %w", err)
		}
		observations = append(observations, observation)
	}
	return observations, nil
}
