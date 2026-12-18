package app

import (
	"context"
	"errors"
	d "frostwatch/internal/domain"
	w "frostwatch/internal/workflow"
	"sort"
	"sync"
	"time"
)

var ErrConflict = errors.New("conflict")
var ErrMissing = errors.New("not found")

// Store returns immutable snapshots. Apply and Transition are atomic per scope and zone.
// Apply persists newer observations only. Duplicate and stale deliveries succeed as no-ops.
// Transition must check both partition state and incident revisions before committing.
type Store interface {
	Zones(ctx context.Context, scope string) ([]d.Zone, error)
	History(ctx context.Context, scope, zone string) ([]d.Evaluation, error) // newest 20
	Incidents(ctx context.Context, scope string) ([]d.Incident, error)       // active first, newest updates, limit 20
	Incident(ctx context.Context, scope, id string) (d.Incident, error)
	Apply(ctx context.Context, e d.Evaluation, now time.Time) (w.ApplyOutcome, error)
	Transition(ctx context.Context, scope, id string, status d.IncidentStatus, revision int, now time.Time) (d.Incident, error)
}

type partition struct {
	latest  *d.Evaluation
	history []d.Evaluation
	active  *d.Incident
}
type Memory struct {
	mu     sync.Mutex
	states map[[2]string]partition
	cases  map[[2]string]*d.Incident
}

func NewMemory() *Memory {
	return &Memory{states: make(map[[2]string]partition), cases: make(map[[2]string]*d.Incident)}
}
func (m *Memory) Zones(_ context.Context, s string) ([]d.Zone, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	zs := d.DemoZones()
	for i, z := range zs {
		zs[i].Latest = m.states[[2]string{s, z.ZoneID}].latest
	}
	return zs, nil
}
func (m *Memory) History(_ context.Context, s, z string) ([]d.Evaluation, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	h := m.states[[2]string{s, z}].history
	out := []d.Evaluation{}
	for i := len(h) - 1; i >= 0 && len(out) < 20; i-- {
		out = append(out, h[i])
	}
	return out, nil
}
func (m *Memory) Incidents(_ context.Context, s string) ([]d.Incident, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := []d.Incident{}
	for k, c := range m.cases {
		if k[0] == s {
			out = append(out, *c)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if (a.Status == d.StatusResolved) != (b.Status == d.StatusResolved) {
			return b.Status == d.StatusResolved
		}
		if a.UpdatedAt == b.UpdatedAt {
			return a.IncidentID > b.IncidentID
		}
		return a.UpdatedAt > b.UpdatedAt
	})
	return out[:min(20, len(out))], nil
}
func (m *Memory) Incident(_ context.Context, s, id string) (d.Incident, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.cases[[2]string{s, id}]
	if c == nil {
		return d.Incident{}, ErrMissing
	}
	return *c, nil
}
func (m *Memory) Apply(_ context.Context, e d.Evaluation, now time.Time) (w.ApplyOutcome, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	k := [2]string{e.Scope, e.ZoneID}
	p := m.states[k]
	z, ok := d.DemoZoneByID(e.ZoneID)
	if !ok {
		return w.ApplyConflict, ErrMissing
	}
	z.Latest = p.latest
	r := w.ApplyEvaluation(z, p.active, e, now)
	switch r.Outcome {
	case w.ApplyConflict:
		return r.Outcome, ErrConflict
	case w.ApplyNoOp:
		return r.Outcome, nil
	}
	p.latest = r.Zone.Latest
	p.history = append(p.history, *p.latest)
	p.active = r.Active
	if p.active != nil {
		m.cases[[2]string{e.Scope, p.active.IncidentID}] = p.active
	}
	m.states[k] = p
	return r.Outcome, nil
}
func (m *Memory) Transition(_ context.Context, s, id string, status d.IncidentStatus, revision int, now time.Time) (d.Incident, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := [2]string{s, id}
	c := m.cases[key]
	if c == nil {
		return d.Incident{}, ErrMissing
	}
	k := [2]string{s, c.ZoneID}
	p := m.states[k]
	next, result := w.TransitionIncident(*c, status, revision, now)
	if result != w.TransitionApplied || p.active != c {
		return d.Incident{}, ErrConflict
	}
	m.cases[key] = &next
	p.active = &next
	if status == d.StatusResolved {
		p.active = nil
	}
	m.states[k] = p
	return next, nil
}
