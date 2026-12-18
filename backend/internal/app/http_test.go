package app

import (
	"encoding/json"
	"fmt"
	d "frostwatch/internal/domain"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestReplay(t *testing.T) {
	q := make(Queue, 1)
	a := API{Store: NewMemory(), Queue: q, Token: "test"}
	call := func(method, path, body string, status int, out any) {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if body != "anonymous" {
			r.Header.Set("Authorization", "Bearer test")
		}
		rw := httptest.NewRecorder()
		a.ServeHTTP(rw, r)
		if rw.Code != status {
			t.Fatalf("%s %s got %d %s want %d", method, path, rw.Code, rw.Body, status)
		}
		if out != nil {
			v := struct{ Data any }{out}
			if err := json.Unmarshal(rw.Body.Bytes(), &v); err != nil {
				t.Fatal(err)
			}
		}
	}
	const path = "/scenarios/fog/replay"
	call("POST", path, "anonymous", 401, nil)
	call("POST", "/ingestion/run", "", 503, nil)
	call("POST", path, `{"step":1,"scope":"provider"}`, 400, nil)
	call("GET", "/zones?scope=bad", "", 400, nil)
	var reply struct {
		Scope    string
		Accepted int
	}
	start := func() string {
		call("POST", path, `{"step":1}`, 202, &reply)
		if reply.Accepted != 3 || !runID.MatchString(reply.Scope) {
			t.Fatal(reply)
		}
		return reply.Scope
	}
	s := start()
	query := "?scope=" + s
	step := func(n, status int) { call("POST", path, fmt.Sprintf(`{"step":%d,"scope":"%s"}`, n, s), status, nil) }
	step(2, 409)
	call("POST", path, `{"step":1}`, 503, nil)
	// Close and drain each batch to verify even no-op deliveries before assertions.
	drain := func() { close(q); q.Run(t.Context(), a.Store); q = make(Queue, 1); a.Queue = q }
	check := func(score, rev, evidence int, status d.IncidentStatus, id string) string {
		t.Helper()
		drain()
		var zs []d.Zone
		call("GET", "/zones"+query, "", 200, &zs)
		if len(zs) != 3 {
			t.Fatal(zs)
		}
		for i, z := range zs {
			if z.ZoneID != []string{"north", "lake", "depot"}[i] || z.Latest == nil || z.Latest.Scope != s || z.Latest.Factors == nil || z.Latest.RiskScore != []int{score, 30, 0}[i] || z.Latest.ObservedAt != zs[0].Latest.ObservedAt {
				t.Fatal(z)
			}
		}
		var cases []d.Incident
		call("GET", "/incidents"+query, "", 200, &cases)
		if len(cases) != 1 {
			t.Fatal(cases)
		}
		c := cases[0]
		if c.Status != status || c.Revision != rev || len(c.Timeline) != rev || c.Evidence.RiskScore != evidence || c.IncidentID == "" || id != "" && id != c.IncidentID {
			t.Fatal(c)
		}
		return c.IncidentID
	}
	id := check(50, 1, 50, d.StatusOpen, "")
	step(1, 202)
	check(50, 1, 50, d.StatusOpen, id)
	item := "/incidents/" + id
	patch := func(status string, rev, code int) {
		call("PATCH", item+query, fmt.Sprintf(`{"status":"%s","revision":%d}`, status, rev), code, nil)
	}
	patch("RESOLVED", 1, 409)
	patch("ACKNOWLEDGED", 1, 200)
	step(2, 202)
	check(85, 3, 85, d.StatusAcknowledged, id)
	patch("RESOLVED", 2, 409)
	step(3, 202)
	check(0, 3, 85, d.StatusAcknowledged, id)
	patch("RESOLVED", 3, 200)
	step(2, 202)
	check(0, 4, 85, d.StatusResolved, id)
	var h []d.Evaluation
	call("GET", "/observations/north"+query, "", 200, &h)
	if len(h) != 3 || h[0].RiskScore != 0 || h[2].EventID != id {
		t.Fatal(h)
	}
	call("GET", item, "", 404, nil)
	second := start()
	drain()
	if second == s {
		t.Fatal(second)
	}
	call("GET", item+"?scope="+second, "", 404, nil)
	var z d.Zone
	call("GET", "/zones/north?scope="+second, "", 200, &z)
	if z.Latest == nil || z.Latest.Scope != second || z.Latest.RiskScore != 50 {
		t.Fatal(z)
	}
}
func TestWorker(t *testing.T) {
	q := make(Queue, 1)
	s := NewMemory()
	go q.Run(t.Context(), s)
	a := API{Store: s, Queue: q, Token: "test"}
	r := httptest.NewRequest("POST", "/scenarios/fog/replay", strings.NewReader(`{"step":1}`))
	r.Header.Set("Authorization", "Bearer test")
	rw := httptest.NewRecorder()
	a.ServeHTTP(rw, r)
	var response struct{ Data struct{ Scope string } }
	if err := json.Unmarshal(rw.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(2 * time.Second); time.Now().Before(deadline); {
		zs, _ := s.Zones(t.Context(), response.Data.Scope)
		if zs[2].Latest != nil {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("worker timeout")
}
