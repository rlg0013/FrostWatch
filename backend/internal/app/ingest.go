package app

import (
	"context"
	d "frostwatch/internal/domain"
	"sync"
	"time"
)

type Publisher interface {
	Enqueue(context.Context, []d.Observation) error
}
type Forecast interface {
	Fetch(context.Context, d.Zone) (d.Observation, error)
}

// Fetch concurrently within one deadline. Publish only after validating all sites.
func Ingest(ctx context.Context, f Forecast, q Publisher) error {
	if f == nil || q == nil {
		return ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, 11*time.Second)
	defer cancel()
	zones := d.DemoZones()
	batch := make([]d.Observation, len(zones))
	var wg sync.WaitGroup
	for i, z := range zones {
		wg.Go(func() {
			o, err := f.Fetch(ctx, z)
			if err == nil && o.ZoneID == z.ZoneID && o.Source == d.SourceProvider && d.ValidateObservation(o) == nil {
				batch[i] = o
			} else {
				cancel()
			}
		})
	}
	wg.Wait()
	if ctx.Err() != nil {
		return ErrBusy
	}
	return q.Enqueue(ctx, batch)
}
