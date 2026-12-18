package weather

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"frostwatch/internal/domain"
)

const (
	DefaultBaseURL              = "https://api.open-meteo.com/v1/forecast"
	DefaultTimeout              = 8 * time.Second
	DefaultMaxResponseBytes     = int64(64 << 10)
	DefaultUserAgent            = "FrostWatch/1.0 (provider adapter; non-commercial demo)"
	providerScope               = "provider"
	requiredWeatherVariableList = "temperature_2m,visibility,wind_speed_10m"
)

var (
	ErrInvalidZone        = errors.New("weather: invalid zone")
	ErrInvalidConfig      = errors.New("weather: invalid client configuration")
	ErrUpstreamRequest    = errors.New("weather: upstream request failed")
	ErrUpstreamStatus     = errors.New("weather: upstream returned non-200 status")
	ErrResponseTooLarge   = errors.New("weather: response exceeds size limit")
	ErrMalformedResponse  = errors.New("weather: malformed response")
	ErrUnexpectedTimezone = errors.New("weather: response is not in UTC")
	ErrWrongUnits         = errors.New("weather: unexpected response units")
	ErrMalformedTime      = errors.New("weather: malformed timestamp")
	ErrMissingValue       = errors.New("weather: required value unavailable")
	ErrInvalidValue       = errors.New("weather: invalid weather value")
)

type HTTPDoer interface {
	Do(req *http.Request) (*http.Response, error)
}

type Client struct {
	HTTP             HTTPDoer
	BaseURL          string
	Now              func() time.Time
	Timeout          time.Duration
	MaxResponseBytes int64
}

func NewClient(httpClient HTTPDoer, now func() time.Time) *Client {
	if now == nil {
		now = time.Now
	}
	return &Client{
		HTTP:             httpClient,
		BaseURL:          DefaultBaseURL,
		Now:              now,
		Timeout:          DefaultTimeout,
		MaxResponseBytes: DefaultMaxResponseBytes,
	}
}

type forecastResponse struct {
	UTCOffsetSeconds *float64          `json:"utc_offset_seconds"`
	CurrentUnits     map[string]string `json:"current_units"`
	Current          *currentBlock     `json:"current"`
	HourlyUnits      map[string]string `json:"hourly_units"`
	Hourly           *hourlyBlock      `json:"hourly"`
}

type currentBlock struct {
	Time          *string  `json:"time"`
	Temperature2m *float64 `json:"temperature_2m"`
	Visibility    *float64 `json:"visibility"`
	WindSpeed10m  *float64 `json:"wind_speed_10m"`
}

type hourlyBlock struct {
	Time          []*string  `json:"time"`
	Temperature2m []*float64 `json:"temperature_2m"`
	Visibility    []*float64 `json:"visibility"`
	WindSpeed10m  []*float64 `json:"wind_speed_10m"`
}

type reading struct {
	at          time.Time
	visibility  float64
	temperature float64
	wind        float64
}

func (c *Client) Fetch(ctx context.Context, zone domain.Zone) (domain.Observation, error) {
	if c == nil {
		return domain.Observation{}, fmt.Errorf("%w: nil client", ErrInvalidConfig)
	}
	if _, ok := domain.DemoZoneByID(zone.ZoneID); !ok {
		return domain.Observation{}, fmt.Errorf("%w: unknown zone %q", ErrInvalidZone, zone.ZoneID)
	}
	if !validCoordinates(zone.Latitude, zone.Longitude) {
		return domain.Observation{}, fmt.Errorf("%w: coordinates out of range", ErrInvalidZone)
	}
	if c.HTTP == nil {
		return domain.Observation{}, fmt.Errorf("%w: HTTP client is required", ErrInvalidConfig)
	}

	baseURL := strings.TrimSpace(c.BaseURL)
	if baseURL == "" {
		baseURL = DefaultBaseURL
	}
	timeout := c.Timeout
	if timeout <= 0 {
		timeout = DefaultTimeout
	}
	maxResponseBytes := c.MaxResponseBytes
	if maxResponseBytes <= 0 {
		maxResponseBytes = DefaultMaxResponseBytes
	}
	now := c.Now
	if now == nil {
		now = time.Now
	}

	requestURL, err := buildRequestURL(baseURL, zone)
	if err != nil {
		return domain.Observation{}, err
	}

	requestCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(requestCtx, http.MethodGet, requestURL, nil)
	if err != nil {
		return domain.Observation{}, fmt.Errorf("%w: %v", ErrInvalidConfig, err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", DefaultUserAgent)

	resp, err := c.HTTP.Do(req)
	if err != nil {
		return domain.Observation{}, upstreamError(requestCtx, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return domain.Observation{}, fmt.Errorf("%w: %d", ErrUpstreamStatus, resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil {
		return domain.Observation{}, upstreamError(requestCtx, err)
	}
	if int64(len(body)) > maxResponseBytes {
		return domain.Observation{}, ErrResponseTooLarge
	}

	var forecast forecastResponse
	if err := json.Unmarshal(body, &forecast); err != nil {
		return domain.Observation{}, fmt.Errorf("%w: %v", ErrMalformedResponse, err)
	}
	if forecast.UTCOffsetSeconds == nil {
		return domain.Observation{}, fmt.Errorf("%w: utc_offset_seconds missing", ErrMalformedResponse)
	}
	if *forecast.UTCOffsetSeconds != 0 {
		return domain.Observation{}, fmt.Errorf("%w: utc_offset_seconds=%v", ErrUnexpectedTimezone, *forecast.UTCOffsetSeconds)
	}

	selected, err := selectReading(&forecast, now().UTC())
	if err != nil {
		return domain.Observation{}, err
	}

	observedAt := domain.FormatTimestamp(selected.at)
	observation := domain.Observation{
		EventID:            domain.StableEventID(providerScope, zone.ZoneID, observedAt),
		ZoneID:             zone.ZoneID,
		ObservedAt:         observedAt,
		VisibilityMeters:   selected.visibility,
		TemperatureCelsius: selected.temperature,
		WindSpeedKmh:       selected.wind,
		Source:             domain.SourceProvider,
		Scope:              providerScope,
	}
	if err := domain.ValidateObservation(observation); err != nil {
		return domain.Observation{}, fmt.Errorf("%w: %v", ErrInvalidValue, err)
	}
	return observation, nil
}

func upstreamError(requestCtx context.Context, err error) error {
	if requestCtx.Err() != nil {
		return fmt.Errorf("%w: %w", ErrUpstreamRequest, requestCtx.Err())
	}
	return fmt.Errorf("%w: %w", ErrUpstreamRequest, err)
}

func buildRequestURL(baseURL string, zone domain.Zone) (string, error) {
	parsed, err := url.Parse(baseURL)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return "", fmt.Errorf("%w: invalid base URL", ErrInvalidConfig)
	}
	query := parsed.Query()
	query.Set("latitude", strconv.FormatFloat(zone.Latitude, 'f', -1, 64))
	query.Set("longitude", strconv.FormatFloat(zone.Longitude, 'f', -1, 64))
	query.Set("current", requiredWeatherVariableList)
	query.Set("hourly", requiredWeatherVariableList)
	query.Set("temperature_unit", "celsius")
	query.Set("wind_speed_unit", "kmh")
	query.Set("timeformat", "iso8601")
	query.Set("timezone", "UTC")
	query.Set("forecast_days", "2")
	query.Set("past_days", "1")
	parsed.RawQuery = query.Encode()
	return parsed.String(), nil
}

func selectReading(forecast *forecastResponse, now time.Time) (reading, error) {
	if forecast.Hourly != nil {
		if err := verifyUnits(forecast.HourlyUnits); err != nil {
			return reading{}, err
		}
	}
	if forecast.Current != nil {
		if err := verifyUnits(forecast.CurrentUnits); err != nil {
			return reading{}, err
		}
		current := forecast.Current
		if current.Visibility != nil && current.Temperature2m != nil && current.WindSpeed10m != nil {
			at, err := parseTimestamp(current.Time)
			if err != nil {
				return reading{}, err
			}
			if at.After(now) {
				return selectHourly(forecast, now)
			}
			selected := reading{
				at:          at,
				visibility:  *current.Visibility,
				temperature: *current.Temperature2m,
				wind:        *current.WindSpeed10m,
			}
			if err := validateReading(selected); err != nil {
				return reading{}, err
			}
			return selected, nil
		}
	}
	return selectHourly(forecast, now)
}

func selectHourly(forecast *forecastResponse, now time.Time) (reading, error) {
	if forecast.Hourly == nil {
		return reading{}, fmt.Errorf("%w: current unavailable and no hourly block", ErrMissingValue)
	}
	if err := verifyUnits(forecast.HourlyUnits); err != nil {
		return reading{}, err
	}
	hourly := forecast.Hourly
	if len(hourly.Time) == 0 ||
		len(hourly.Time) != len(hourly.Temperature2m) ||
		len(hourly.Time) != len(hourly.Visibility) ||
		len(hourly.Time) != len(hourly.WindSpeed10m) {
		return reading{}, fmt.Errorf("%w: hourly arrays missing or misaligned", ErrMalformedResponse)
	}

	times := make([]time.Time, len(hourly.Time))
	for index, raw := range hourly.Time {
		parsed, err := parseTimestamp(raw)
		if err != nil {
			return reading{}, fmt.Errorf("hourly time index %d: %w", index, err)
		}
		times[index] = parsed
	}

	var chosen *reading
	for index, at := range times {
		if at.After(now) {
			continue
		}
		if hourly.Visibility[index] == nil || hourly.Temperature2m[index] == nil || hourly.WindSpeed10m[index] == nil {
			continue
		}
		candidate := reading{
			at:          at,
			visibility:  *hourly.Visibility[index],
			temperature: *hourly.Temperature2m[index],
			wind:        *hourly.WindSpeed10m[index],
		}
		if chosen == nil || candidate.at.After(chosen.at) {
			copy := candidate
			chosen = &copy
		}
	}
	if chosen == nil {
		return reading{}, fmt.Errorf("%w: no complete hourly estimate at or before now", ErrMissingValue)
	}
	if err := validateReading(*chosen); err != nil {
		return reading{}, err
	}
	return *chosen, nil
}

func verifyUnits(units map[string]string) error {
	required := []struct {
		field string
		unit  string
	}{
		{field: "temperature_2m", unit: "°C"},
		{field: "visibility", unit: "m"},
		{field: "wind_speed_10m", unit: "km/h"},
	}
	for _, item := range required {
		got, ok := units[item.field]
		if !ok || got != item.unit {
			return fmt.Errorf("%w: %s=%q, want %q", ErrWrongUnits, item.field, got, item.unit)
		}
	}
	return nil
}

func parseTimestamp(raw *string) (time.Time, error) {
	if raw == nil {
		return time.Time{}, fmt.Errorf("%w: missing timestamp", ErrMalformedTime)
	}
	value := strings.TrimSpace(*raw)
	if value == "" {
		return time.Time{}, fmt.Errorf("%w: empty timestamp", ErrMalformedTime)
	}
	layouts := []string{"2006-01-02T15:04", "2006-01-02T15:04:05", time.RFC3339}
	for _, layout := range layouts {
		if parsed, err := time.ParseInLocation(layout, value, time.UTC); err == nil {
			return parsed.UTC(), nil
		}
	}
	return time.Time{}, fmt.Errorf("%w: %q", ErrMalformedTime, value)
}

func validateReading(value reading) error {
	numbers := []struct {
		name  string
		value float64
	}{
		{name: "visibility", value: value.visibility},
		{name: "temperature_2m", value: value.temperature},
		{name: "wind_speed_10m", value: value.wind},
	}
	for _, item := range numbers {
		if math.IsNaN(item.value) || math.IsInf(item.value, 0) {
			return fmt.Errorf("%w: %s must be finite", ErrInvalidValue, item.name)
		}
	}
	if value.visibility < 0 {
		return fmt.Errorf("%w: visibility must not be negative", ErrInvalidValue)
	}
	if value.wind < 0 {
		return fmt.Errorf("%w: wind_speed_10m must not be negative", ErrInvalidValue)
	}
	return nil
}

func validCoordinates(latitude, longitude float64) bool {
	if math.IsNaN(latitude) || math.IsInf(latitude, 0) || math.IsNaN(longitude) || math.IsInf(longitude, 0) {
		return false
	}
	return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
}
