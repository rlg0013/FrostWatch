package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	d "frostwatch/internal/domain"
	w "frostwatch/internal/workflow"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var ErrBusy = errors.New("unavailable")
var invalid = errors.New("invalid request")
var runID = regexp.MustCompile("^run-[a-f0-9]{32}$")

type API struct {
	Farm      func(context.Context, string) (any, error)
	Store     Store
	Queue     Publisher
	Weather   Forecast
	Origin    string
	TokenHash string
	Token     string
}

func (a API) authorized(r *http.Request) bool {
	value, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || value == "" {
		return false
	}
	if a.TokenHash != "" {
		hash := sha256.Sum256([]byte(value))
		return subtle.ConstantTimeCompare([]byte(hex.EncodeToString(hash[:])), []byte(a.TokenHash)) == 1
	}
	return a.Token != "" && subtle.ConstantTimeCompare([]byte(value), []byte(a.Token)) == 1
}
func Health() map[string]bool { return map[string]bool{"ok": true} }
func (a API) ServeHTTP(rw http.ResponseWriter, r *http.Request) {
	rw.Header().Set("Content-Type", "application/json")
	rw.Header().Set("Cache-Control", "no-store")
	fail := func(n int, code, msg string) {
		rw.WriteHeader(n)
		json.NewEncoder(rw).Encode(map[string]any{"error": map[string]string{"code": code, "message": msg}})
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		if (a.Origin != "" && origin != a.Origin) || (a.Origin == "" && origin != "http://localhost:5173" && origin != "http://127.0.0.1:5173") {
			fail(403, "forbidden", "Origin denied")
			return
		}
		rw.Header().Set("Vary", "Origin")
		rw.Header().Set("Access-Control-Allow-Origin", origin)
		rw.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		rw.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH")
	}
	if r.Method == "OPTIONS" {
		rw.WriteHeader(204)
		return
	}
	if r.Method != "GET" && !a.authorized(r) {
		fail(401, "unauthorized", "Bearer token required")
		return
	}
	r.Body = http.MaxBytesReader(rw, r.Body, 4096)
	data, err := a.route(r)
	switch {
	case errors.Is(err, invalid):
		fail(400, "invalid", "Invalid request")
	case errors.Is(err, ErrMissing):
		fail(404, "not_found", "Resource not found")
	case errors.Is(err, ErrConflict):
		fail(409, "conflict", "Refresh state before retrying")
	case err != nil:
		fail(503, "unavailable", "Service unavailable")
	default:
		if r.Method == "POST" {
			rw.WriteHeader(202)
		}
		json.NewEncoder(rw).Encode(map[string]any{"data": data})
	}
}
func decode(r *http.Request, v any) bool {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(v) == nil && dec.Decode(new(any)) == io.EOF
}
func (a API) route(r *http.Request) (any, error) {
	ctx := r.Context()
	q, err := url.ParseQuery(r.URL.RawQuery)
	s := "provider"
	if err != nil || len(q) > 0 && (len(q) != 1 || len(q["scope"]) != 1 || r.Method == "POST") {
		return nil, invalid
	}
	if q.Has("scope") {
		s = q.Get("scope")
		if s != "provider" && !runID.MatchString(s) {
			return nil, invalid
		}
	}
	if id, ok := strings.CutPrefix(r.URL.Path, "/nursery/weather/"); ok && r.Method == "GET" && a.Farm != nil && len(q) == 0 {
		return a.Farm(ctx, id)
	}
	switch r.Method + " " + r.URL.Path {
	case "GET /health":
		return Health(), nil
	case "GET /zones":
		return a.Store.Zones(ctx, s)
	case "GET /incidents":
		return a.Store.Incidents(ctx, s)
	case "POST /ingestion/run":
		if err := Ingest(ctx, a.Weather, a.Queue); err != nil {
			return nil, ErrBusy
		}
		return map[string]any{"scope": "provider", "accepted": len(d.DemoZones())}, nil
	case "POST /scenarios/fog/replay":
		return a.replay(r)
	}
	resource, id, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	if !ok || id == "" || strings.Contains(id, "/") {
		return nil, ErrMissing
	}
	switch r.Method + " " + resource {
	case "GET zones", "GET observations":
		if _, ok := d.DemoZoneByID(id); !ok {
			return nil, ErrMissing
		}
		if resource == "observations" {
			return a.Store.History(ctx, s, id)
		}
		zones, err := a.Store.Zones(ctx, s)
		if err != nil {
			return nil, err
		}
		for _, z := range zones {
			if z.ZoneID == id {
				return z, nil
			}
		}
	case "GET incidents":
		return a.Store.Incident(ctx, s, id)
	case "PATCH incidents":
		var b struct {
			Status   d.IncidentStatus
			Revision int
		}
		if !decode(r, &b) || b.Status == "" || b.Revision < 1 {
			return nil, invalid
		}
		return a.Store.Transition(ctx, s, id, b.Status, b.Revision, time.Now())
	}
	return nil, ErrMissing
}
func (a API) replay(r *http.Request) (any, error) {
	var b struct {
		Step  int
		Scope json.RawMessage
	}
	if !decode(r, &b) || b.Step < 1 || b.Step > 3 {
		return nil, invalid
	}
	var s string
	if b.Scope == nil {
		if b.Step != 1 {
			return nil, invalid
		}
		var buf [16]byte
		rand.Read(buf[:])
		s = fmt.Sprintf("run-%x", buf)
	} else {
		if json.Unmarshal(b.Scope, &s) != nil || !runID.MatchString(s) {
			return nil, invalid
		}
		zs, err := a.Store.Zones(r.Context(), s)
		if err != nil {
			return nil, err
		}
		seen := false
		prev, _ := w.FogStepTime(b.Step - 1)
		for _, z := range zs {
			if z.Latest != nil {
				seen = true
			}
			if b.Step > 1 && (z.Latest == nil || z.Latest.ObservedAt < d.FormatTimestamp(prev)) {
				return nil, ErrConflict
			}
		}
		if !seen {
			return nil, ErrConflict
		}
	}
	batch, err := w.GenerateFogStep(s, b.Step)
	if err != nil {
		return nil, invalid
	}
	if err = a.Queue.Enqueue(r.Context(), batch); err != nil {
		return nil, err
	}
	return map[string]any{"scope": s, "accepted": len(batch)}, nil
}
