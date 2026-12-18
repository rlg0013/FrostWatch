package app

import (
	"context"
	d "frostwatch/internal/domain"
	"log/slog"
	"time"
)

type Queue chan []d.Observation

func (q Queue) Enqueue(_ context.Context, b []d.Observation) error {
	select {
	case q <- b:
		return nil
	default:
		return ErrBusy
	}
}
func Process(ctx context.Context, s Store, o d.Observation) error {
	if err := d.ValidateObservation(o); err != nil {
		return err
	}
	z, _ := d.DemoZoneByID(o.ZoneID)
	now := time.Now()
	result, err := s.Apply(ctx, d.Evaluate(o, z.Thresholds, now), now)
	slog.Info("processed", "scope", o.Scope, "eventId", o.EventID, "outcome", result)
	return err
}
func (q Queue) Run(ctx context.Context, s Store) {
	for {
		select {
		case <-ctx.Done():
			return
		case batch, ok := <-q:
			if !ok {
				return
			}
			for _, o := range batch {
				if Process(ctx, s, o) != nil {
					slog.Error("processing failed", "scope", o.Scope, "eventId", o.EventID)
				}
			}
		}
	}
}
