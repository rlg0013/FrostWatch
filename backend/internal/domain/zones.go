package domain

const (
	ZoneNorthGate = "north"
	ZoneLakeRoad  = "lake"
	ZoneMainDepot = "depot"
)

func DemoZones() []Zone {
	return []Zone{
		{
			ZoneID:     ZoneNorthGate,
			Name:       "North Gate",
			Latitude:   28.7301,
			Longitude:  77.1152,
			Thresholds: DefaultThresholds(),
		},
		{
			ZoneID:     ZoneLakeRoad,
			Name:       "Lake Road",
			Latitude:   28.6890,
			Longitude:  77.1230,
			Thresholds: DefaultThresholds(),
		},
		{
			ZoneID:     ZoneMainDepot,
			Name:       "Main Depot",
			Latitude:   28.6612,
			Longitude:  77.0810,
			Thresholds: DefaultThresholds(),
		},
	}
}

func DemoZoneByID(zoneID string) (Zone, bool) {
	for _, zone := range DemoZones() {
		if zone.ZoneID == zoneID {
			return zone, true
		}
	}
	return Zone{}, false
}
