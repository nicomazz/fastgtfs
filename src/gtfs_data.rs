extern crate flexbuffers;
extern crate serde;

use chrono::{DateTime, Datelike, NaiveDate, TimeZone, Timelike, Utc};
use geo::algorithm::euclidean_distance::EuclideanDistance;
use geo::algorithm::geodesic_distance::GeodesicDistance;
use geo::{Coordinate, Point};
use itertools::Itertools;
use log::debug;
use log::error;
#[cfg(not(target_arch = "wasm32"))]
use rayon::iter::ParallelIterator;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fmt;
use std::fmt::Formatter;
#[cfg(not(target_arch = "wasm32"))]
use std::time::SystemTime;
#[cfg(target_arch = "wasm32")]
use wasm_timer::SystemTime;

use crate::wasm_aware_rayon_iterators::{
    IntoParallelIteratorIfPossible, ParallelIteratorIfPossible,
};

/// This is the core of the library. A GTFS dataset is represented by `GtfsData`.
/// a `GtfsData` object is created by the `RawParser`.
#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct GtfsData {
    pub dataset_id: u32,
    pub routes: Vec<Route>,
    pub trips: Vec<Trip>,
    pub shapes: Vec<Shape>,
    pub stops: Vec<Stop>,
    pub services: Vec<Service>,
    pub stop_times: Vec<StopTimes>,
    pub walk_times: Vec<StopWalkTime>,
    /// Runtime live delays in seconds per trip (positive = late, negative = early).
    /// Skipped during flexbuffer serialization to remain compatible with static datasets.
    #[serde(skip)]
    pub trip_delays: HashMap<TripId, i64>,
}

impl GtfsData {
    pub fn get_stop(&self, id: usize) -> &Stop {
        &self.stops[id]
    }

    pub fn get_trip(&self, id: usize) -> &Trip {
        &self.trips[id]
    }

    pub fn get_route(&self, id: usize) -> &Route {
        &self.routes[id]
    }

    pub fn get_stop_times(&self, id: usize) -> &StopTimes {
        &self.stop_times[id]
    }

    pub fn get_near_stops_by_walk(&self, stop_id: usize) -> &StopWalkTime {
        &self.walk_times[stop_id]
    }

    pub fn get_service(&self, id: usize) -> &Service {
        &self.services[id]
    }

    pub fn get_route_stop_times(&self, route_id: usize) -> Vec<&StopTimes> {
        let route = self.get_route(route_id);
        // `route.stop_times` contains all the stop times of all the trips,
        // without duplicates.
        route
            .stop_times
            .iter()
            .map(|&st| self.get_stop_times(st))
            .collect()
    }

    pub fn get_shape(&self, id: usize) -> &Shape {
        &self.shapes[id]
    }

    pub fn set_trip_delays(&mut self, delays: HashMap<TripId, i64>) {
        self.trip_delays = delays;
    }

    pub fn set_trip_delay(&mut self, trip_id: TripId, delay_seconds: i64) {
        if delay_seconds == 0 {
            self.trip_delays.remove(&trip_id);
        } else {
            self.trip_delays.insert(trip_id, delay_seconds);
        }
    }

    pub fn clear_trip_delays(&mut self) {
        self.trip_delays.clear();
    }

    pub fn get_trip_delay(&self, trip_id: TripId) -> i64 {
        *self.trip_delays.get(&trip_id).unwrap_or(&0)
    }

    pub fn get_effective_trip_start_time(&self, trip: &Trip) -> i64 {
        trip.start_time + self.get_trip_delay(trip.trip_id)
    }

    /// returns the first trip that has `stop` (with inx after `start_stop_inx`)
    /// after `min_time` (not in excluded_trips).
    pub fn trip_after_time(
        &self,
        trips: &[TripId],
        stop_id: StopId,
        min_time: &GtfsTime,
        start_stop_inx: StopIndex,
        stop_times_id: StopTimesId,
        banned_trip_ids: &HashSet<TripId>,
    ) -> Option<(&Trip, StopIndex)> {
        // TODO: This function should not use `since_midnight`, otherwise cross day trips are broken.
        if trips.is_empty() || *min_time == GtfsTime::new_infinite() {
            return None;
        }
        let stop_times = &self.get_stop_times(stop_times_id).stop_times;
        let trips_duration = stop_times.last().unwrap().time;

        // indexes of the stops in `stop_times` matching `stop_id`
        let inxes_for_stop = stop_times
            .iter()
            .enumerate()
            .skip(start_stop_inx)
            .filter(|(_inx, stop_time)| stop_time.stop_id == stop_id)
            .map(|(inx, _)| inx)
            .collect::<Vec<usize>>();

        trips
            .iter()
            .filter(|t_id| !banned_trip_ids.contains(t_id))
            .map(|&t_id| self.get_trip(t_id))
            .filter(|t| {
                t.stop_times_id == stop_times_id
                    && self.is_trip_active_on_time(t, min_time, None)
                    && self.get_effective_trip_start_time(t) + trips_duration
                        >= min_time.since_midnight() as i64
            })
            .find_map(|trip| {
                let effective_start = self.get_effective_trip_start_time(trip);
                // this returns the first for which the content is a Some result.
                inxes_for_stop
                    .iter()
                    .filter(|&&inx| {
                        stop_times[inx].time + effective_start > min_time.since_midnight() as i64
                    })
                    .map(|&inx| (trip, inx))
                    .next()
            })
    }

    // TODO: This is pretty slow. It should be opitimized
    pub fn find_nearest_stop(&self, pos: &LatLng) -> &Stop {
        let coord = pos.as_point();
        let item = self
            .stops
            .par_iter_if_possible()
            .min_by_key(|s| s.stop_pos.distance_meters_to_point(&coord) as i64);
        item.unwrap()
    }

    pub fn get_stops_in_range(&self, pos: LatLng, meters: f64) -> Vec<usize> {
        let coord = pos.as_point();
        self.stops
            .par_iter_if_possible()
            .filter(|&stop| stop.stop_pos.distance_meters_to_point(&coord) < meters)
            .map(|s| s.stop_id)
            .collect::<Vec<usize>>()
    }

    /// The result of this query is actually cached. See `near_stops` for more details.
    pub fn get_near_stops(&self, pos: &LatLng, number: usize) -> Vec<usize> {
        near_stops(pos, number, &self.stops)
    }

    pub fn is_trip_id_active_on_time(
        &self,
        trip_id: usize,
        day: &GtfsTime,
        within_seconds: Option<i64>,
    ) -> bool {
        let trip = self.get_trip(trip_id);
        self.is_trip_active_on_time(trip, day, within_seconds)
    }

    /// returns the number of seconds since midnight this trip departs and arrives,
    /// taking any live delay into account.
    pub fn get_trip_departure_arrival_times(&self, trip: &Trip) -> (i64, i64) {
        let stop_times = self.get_stop_times(trip.stop_times_id);
        let trip_duration = stop_times.stop_times.last().unwrap().time;
        let effective_start = self.get_effective_trip_start_time(trip);
        (effective_start, effective_start + trip_duration)
    }
    fn is_service_active_on_day(&self, service: &Service, day: &GtfsTime) -> bool {
        for exception in &service.exceptions {
            if exception.date.is_same_day(day) {
                return exception.running;
            }
        }
        // Intentionally ignore service.start_date..=service.end_date so stale/offline datasets
        // and early-published ACTV feeds still navigate by day of week.
        service.days[day.day_of_week() as usize]
    }

    /// returns true if this trip is active within `[time, time + within_seconds]`,
    /// taking care of the service exceptions, day of week, live delays, and post-midnight spillover.
    pub fn is_trip_active_on_time(
        &self,
        trip: &Trip,
        time: &GtfsTime,
        within_seconds: Option<i64>,
    ) -> bool {
        let service_id = match trip.service_id {
            Some(id) => id,
            None => {
                error!("Trip without service id! {}", trip.trip_short_name);
                return true;
            }
        };
        let seconds_in_day = 24 * 60 * 60;
        let within_seconds = within_seconds.unwrap_or(seconds_in_day);
        let target_time = time.since_midnight() as i64;
        let (effective_start, arrival_time) = self.get_trip_departure_arrival_times(trip);
        let service = self.get_service(service_id);

        if effective_start <= target_time + within_seconds
            && arrival_time >= target_time
            && self.is_service_active_on_day(service, time)
        {
            return true;
        }

        // Handle GTFS trips running past midnight (>= 24:00:00) from the previous service day.
        if arrival_time >= seconds_in_day {
            let prev_target = target_time + seconds_in_day;
            if effective_start <= prev_target + within_seconds && arrival_time >= prev_target {
                let prev_day = GtfsTime::new_from_timestamp(time.timestamp() - seconds_in_day);
                if self.is_service_active_on_day(service, &prev_day) {
                    return true;
                }
            }
        }

        false
    }

    /// Returns true if `route_id` has at least one actrive trip on `[day, day + within_seconds]`
    pub fn route_active_on_day(
        &self,
        route_id: usize,
        day: &GtfsTime,
        within_seconds: Option<i64>,
    ) -> bool {
        let route = self.get_route(route_id);
        route
            .trips
            .iter()
            .any(|&t| self.is_trip_id_active_on_time(t, &day, within_seconds))
    }

    pub fn get_trips_active_on_date_within_hours(
        &self,
        route_id: usize,
        time: &GtfsTime,
        within_h: i64,
    ) -> Vec<usize> {
        let route = self.get_route(route_id);
        route
            .trips
            .iter()
            .filter(|&&t| self.is_trip_id_active_on_time(t, time, Some(within_h * 60 * 60)))
            .cloned()
            .collect::<Vec<usize>>()
    }

    /// Returns all the trips near to `position` at a given `time`
    pub fn get_near_trips(&self, time: &GtfsTime, position: &LatLng, number: usize) -> Vec<&Trip> {
        self.get_near_trips_near_stops(time, position, number, 300)
    }

    pub fn get_near_trips_near_stops(
        &self,
        time: &GtfsTime,
        position: &LatLng,
        number: usize,
        near_stops: usize,
    ) -> Vec<&Trip> {
        let near_stops = self.get_near_stops(position, near_stops);

        let unique_routes = near_stops
            .into_par_iter_if_possible()
            .map(|s| self.get_stop(s))
            .flat_map(|stop| &stop.routes)
            .collect::<Vec<&RouteId>>()
            .into_iter()
            .unique()
            .collect::<Vec<&RouteId>>();

        let active_trips = unique_routes
            .into_par_iter_if_possible()
            .flat_map(|&r_id| &self.get_route(r_id).trips)
            .map(|&t_id| self.get_trip(t_id))
            .filter(|&trip| self.is_trip_active_on_time(trip, time, Some(1)))
            .collect::<Vec<&Trip>>();

        active_trips
            .into_iter()
            .take(number)
            .collect::<Vec<&Trip>>()
    }

    /// Returns all the route's trips that have stop_id in the time range [date, date + within_sec]
    pub fn trips_active_in_stop_at_time_range(
        &self,
        route_id: RouteId,
        stop_id: StopId,
        date: GtfsTime,
        within_sec: i64,
    ) -> Vec<(TripId, StopIndex)> {
        let route = self.get_route(route_id);
        let trips = &route.trips;

        let stop_indexes = route
            .stop_times
            .par_iter_if_possible()
            .map(|&st| self.get_stop_times(st))
            .map(|st| {
                (
                    st.stop_times_id,
                    st.stop_times
                        .iter()
                        .enumerate()
                        .filter(|(_inx, st_att)| st_att.stop_id == stop_id)
                        .map(|(i, _)| i)
                        .collect(),
                )
            })
            .collect::<HashMap<StopTimesId, Vec<StopIndex>>>();

        trips
            .par_iter_if_possible()
            .map(|&t_id| self.get_trip(t_id))
            .filter(|t| self.is_trip_active_on_time(t, &date, Some(within_sec)))
            .map(|t| (t.trip_id, self.get_stop_times(t.stop_times_id)))
            .filter_map(|(t_id, _stop_times)| {
                let trip = self.get_trip(t_id);
                let indexes = stop_indexes.get(&trip.stop_times_id).unwrap();
                self.trip_has_stop_in_time_range(trip, &indexes, date.clone(), within_sec)
            })
            .collect()
    }

    pub fn trip_has_stop_in_time_range(
        &self,
        trip: &Trip,
        stop_indexes: &[StopIndex],
        date: GtfsTime,
        within_sec: i64,
    ) -> Option<(TripId, StopIndex)> {
        let stop_times = &self.get_stop_times(trip.stop_times_id).stop_times;
        let effective_start = self.get_effective_trip_start_time(trip);
        let upper_time = GtfsTime::new_from_timestamp(date.timestamp + within_sec);
        for &inx in stop_indexes {
            let time = date.new_replacing_time(stop_times[inx].time + effective_start);
            if date <= time && time <= upper_time {
                return Some((trip.trip_id, inx));
            }
        }
        None
    }

    pub fn get_shape_between(&self, shape_id: usize, from: &LatLng, to: &LatLng) -> Vec<LatLng> {
        let shape = self.get_shape(shape_id);
        let from_inx = nearest_index(&shape.points, from);
        let to_inx = nearest_index(&shape.points, to);
        if from_inx >= to_inx {
            debug!("Error in getting shape between two points");
            return vec![];
        }
        (&shape.points[from_inx..to_inx]).to_vec()
    }
}

fn nearest_index(points: &[LatLng], target: &LatLng) -> usize {
    points
        .iter()
        .enumerate()
        .collect::<Vec<(usize, &LatLng)>>()
        .into_par_iter_if_possible()
        .map(|(inx, p)| (inx, p.fast_distance(target)))
        .min_by_key(|(_, d)| *d)
        .map(|(i, _)| i)
        .unwrap_or_else(|| 0)
}

pub fn near_stops(pos: &LatLng, number: usize, stops: &[Stop]) -> Vec<usize> {
    if number == 0 || stops.is_empty() {
        return vec![];
    }
    let coord = pos.as_point();
    let mut ranked: Vec<(i64, usize)> = stops
        .iter()
        .map(|stop| {
            (
                (stop.stop_pos.as_point().euclidean_distance(&coord) * 1_000_000.0) as i64,
                stop.stop_id,
            )
        })
        .collect();
    let k = number.min(ranked.len());
    if k < ranked.len() {
        ranked.select_nth_unstable_by_key(k, |&(dist, _)| dist);
        ranked.truncate(k);
    }
    ranked.sort_unstable_by_key(|&(dist, _)| dist);
    ranked.into_iter().map(|(_, id)| id).collect()
}

/// contains a list of stops, and the time for each in seconds (the first has always time 0)
#[derive(Hash, Eq, Default, PartialEq, Debug, Serialize, Deserialize, Clone)]
pub struct StopTimes {
    pub stop_times_id: usize,
    pub stop_times: Vec<StopTime>,
}

impl StopTimes {
    pub fn get_stop_inx(&self, stop_id: StopId) -> Option<usize> {
        self.stop_times
            .iter()
            .map(|stop_time| stop_time.stop_id)
            .position(|s| s == stop_id)
    }
}

#[derive(Hash, Eq, PartialEq, Debug, Serialize, Deserialize, Clone)]
pub struct StopTime {
    pub stop_id: usize,
    pub time: i64, // in seconds
}

impl StopTime {
    pub fn offset_with_trip(&self, trip_start_time_since_midnight: i64) -> i64 {
        self.time + trip_start_time_since_midnight
    }
}

impl Ord for GtfsData {
    fn cmp(&self, other: &Self) -> Ordering {
        self.trips.len().cmp(&other.trips.len())
    }
}

impl PartialOrd for GtfsData {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl PartialEq for GtfsData {
    fn eq(&self, other: &Self) -> bool {
        self.cmp(other) == Ordering::Equal
    }
}

impl Eq for GtfsData {}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct Route {
    pub route_id: usize,
    pub route_short_name: String,
    pub route_long_name: String,

    pub trips: Vec<usize>,
    pub dataset_index: u64,
    /// set of all the trips stop_times. Those are usually a very low number (<5?)
    pub stop_times: BTreeSet<usize>,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct Trip {
    pub route_id: usize,
    pub trip_id: usize,
    pub shape_id: usize,
    /// this points to a vec<StopTime>
    pub stop_times_id: usize,

    pub service_id: Option<usize>,
    pub start_time: i64, // in seconds since midnight. To get all stop times use stop_times_id and add the start time to each.

    pub trip_headsign: String,
    pub trip_short_name: String,
    pub direction_id: String,
    pub block_id: String,
    pub wheelchair_accessible: String,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone, Eq, Ord, PartialEq, PartialOrd)]
pub struct GtfsTime {
    timestamp: i64,
}

impl GtfsTime {
    pub fn new_from_midnight(time: i64) -> GtfsTime {
        let ts = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let sec_since_midnight = Utc
            .timestamp_opt(ts, 0)
            .single()
            .unwrap()
            .num_seconds_from_midnight() as i64;
        let last_midnight = ts - sec_since_midnight;

        GtfsTime {
            timestamp: last_midnight + time,
        }
    }

    pub fn new_replacing_time(&self, seconds_from_midnight: i64) -> GtfsTime {
        GtfsTime {
            timestamp: self.timestamp - (self.since_midnight() as i64) + seconds_from_midnight,
        }
    }
    pub fn new_from_timestamp(timestamp: i64) -> GtfsTime {
        GtfsTime { timestamp }
    }

    pub fn new_infinite() -> GtfsTime {
        GtfsTime::new_from_timestamp(32_503_680_000) // First January 3000
    }

    pub fn from_date(yyyymmdd: &str) -> GtfsTime {
        let date = NaiveDate::parse_from_str(yyyymmdd, "%Y%m%d")
            .unwrap_or_else(|_| panic!("Invalid date: {}", yyyymmdd));
        let date = date.and_hms_opt(0, 0, 0).unwrap().and_utc();
        GtfsTime::new_from_timestamp(date.timestamp())
    }

    pub fn set_day_from(&mut self, other: &GtfsTime) {
        let since_midnight = self.since_midnight();
        self.timestamp = (other.timestamp as u64 - other.since_midnight() + since_midnight) as i64;
    }

    pub fn add_seconds(&mut self, sec: u64) -> &GtfsTime {
        self.timestamp += sec as i64;
        self
    }
    fn date_time(&self) -> DateTime<Utc> {
        Utc.timestamp_opt(self.timestamp, 0).single().unwrap()
    }
    pub fn is_same_day(&self, other: &GtfsTime) -> bool {
        self.date_time().num_days_from_ce() == other.date_time().num_days_from_ce()
    }
    pub fn day_of_week(&self) -> u32 {
        self.date_time().weekday().num_days_from_monday()
    }
    pub fn h(&self) -> u32 {
        self.date_time().hour()
    }
    pub fn m(&self) -> u32 {
        self.date_time().minute()
    }
    pub fn s(&self) -> u32 {
        self.date_time().second()
    }
    pub fn since_midnight(&self) -> u64 {
        self.date_time().num_seconds_from_midnight() as u64
    }

    pub fn distance(&self, other: &GtfsTime) -> u64 {
        (self.timestamp - other.timestamp).abs() as u64
    }
    pub fn timestamp(&self) -> i64 {
        self.timestamp
    }
}

impl fmt::Display for GtfsTime {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.date_time().to_rfc2822())
    }
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct Shape {
    pub(crate) shape_id: usize,
    pub points: Vec<LatLng>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct Stop {
    pub stop_id: usize,
    pub stop_name: String,
    pub stop_pos: LatLng,
    pub(crate) stop_timezone: String,

    pub routes: BTreeSet<usize>,
}

pub fn to_coordinates(lat: &str, lng: &str) -> LatLng {
    LatLng {
        lat: lat.parse::<f64>().unwrap_or(0.0),
        lng: lng.parse::<f64>().unwrap_or(0.0),
    }
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct Service {
    pub service_id: usize,
    pub days: Vec<bool>,
    pub start_date: GtfsTime,
    pub end_date: GtfsTime,
    pub exceptions: Vec<ServiceException>,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct ServiceException {
    pub date: GtfsTime,
    pub running: bool,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct LatLng {
    pub lat: f64,
    pub lng: f64,
}

impl LatLng {
    pub fn as_point(&self) -> Point<f64> {
        Coordinate {
            y: self.lat,
            x: self.lng,
        }
        .into()
    }
    pub fn distance_meters(&self, other: &LatLng) -> u64 {
        self.as_point().geodesic_distance(&other.as_point()) as u64
    }

    pub fn distance_meters_to_point(&self, other: &Point<f64>) -> f64 {
        self.as_point().geodesic_distance(&other)
    }
    // this should be used only for comparison
    pub fn fast_distance(&self, other: &LatLng) -> u64 {
        (self.as_point().euclidean_distance(&other.as_point()) * 1000000.0) as u64
    }
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct StopWalkTime {
    pub stop_id: usize,
    pub near_stops: Vec<StopDistance>,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
pub struct StopDistance {
    pub stop_id: usize,
    pub distance_meters: usize,
}

pub type RouteId = usize;
pub type TripId = usize;
pub type StopId = usize;
pub type StopTimesId = usize;
pub type StopIndex = usize;

#[cfg(test)]
mod live_delay_tests {
    use super::*;
    use crate::navigator::RaptorNavigator;
    use crate::navigator_models::{NavigationParams, SolutionComponent};

    fn make_two_stop_dataset() -> GtfsData {
        let mut ds = GtfsData::default();
        ds.services.push(Service {
            service_id: 0,
            days: vec![true; 7],
            start_date: GtfsTime::from_date("20260101"),
            end_date: GtfsTime::from_date("20261231"),
            exceptions: vec![],
        });
        let mut routes_set = BTreeSet::new();
        routes_set.insert(0);
        ds.stops.push(Stop {
            stop_id: 0,
            stop_name: "Stop A".to_string(),
            stop_pos: LatLng { lat: 45.440, lng: 12.310 },
            stop_timezone: "".to_string(),
            routes: routes_set.clone(),
        });
        ds.stops.push(Stop {
            stop_id: 1,
            stop_name: "Stop B".to_string(),
            stop_pos: LatLng { lat: 45.540, lng: 12.420 },
            stop_timezone: "".to_string(),
            routes: routes_set,
        });
        ds.walk_times.push(StopWalkTime { stop_id: 0, near_stops: vec![] });
        ds.walk_times.push(StopWalkTime { stop_id: 1, near_stops: vec![] });
        ds.shapes.push(Shape {
            shape_id: 0,
            points: vec![
                LatLng { lat: 45.440, lng: 12.310 },
                LatLng { lat: 45.540, lng: 12.420 },
            ],
        });
        ds.stop_times.push(StopTimes {
            stop_times_id: 0,
            stop_times: vec![
                StopTime { stop_id: 0, time: 0 },
                StopTime { stop_id: 1, time: 600 }, // 10 min ride
            ],
        });
        let mut route_st = BTreeSet::new();
        route_st.insert(0);
        ds.routes.push(Route {
            route_id: 0,
            route_short_name: "5E".to_string(),
            route_long_name: "A - B".to_string(),
            trips: vec![0],
            dataset_index: 1,
            stop_times: route_st,
        });
        // Scheduled 10:00:00 -> 10:10:00
        ds.trips.push(Trip {
            route_id: 0,
            trip_id: 0,
            shape_id: 0,
            stop_times_id: 0,
            service_id: Some(0),
            start_time: 10 * 3600,
            direction_id: "0".to_string(),
            ..Default::default()
        });
        ds
    }

    #[test]
    fn live_delay_shifts_active_window_and_trip_after_time() {
        let mut ds = make_two_stop_dataset();
        let day = GtfsTime::from_date("20261231");
        let at_10_05 = day.new_replacing_time(10 * 3600 + 300);

        // Without delay, the 10:00 trip already departed Stop A by 10:05.
        assert!(ds
            .trip_after_time(&[0], 0, &at_10_05, 0, 0, &HashSet::new())
            .is_none());

        // With a +10 min (+600s) live delay, it now departs Stop A at 10:10 -> catchable at 10:05!
        ds.set_trip_delay(0, 600);
        assert_eq!(
            ds.get_trip_departure_arrival_times(ds.get_trip(0)),
            (10 * 3600 + 600, 10 * 3600 + 1200)
        );
        let found = ds.trip_after_time(&[0], 0, &at_10_05, 0, 0, &HashSet::new());
        assert_eq!(found.map(|(t, idx)| (t.trip_id, idx)), Some((0, 0)));

        // At 10:15, without delay it would have finished at 10:10; with +600s delay it finishes at 10:20 -> still active!
        let at_10_15 = day.new_replacing_time(10 * 3600 + 900);
        assert!(ds.is_trip_id_active_on_time(0, &at_10_15, Some(1)));
    }

    #[test]
    fn raptor_navigator_uses_live_delays() {
        let mut ds = make_two_stop_dataset();
        let day = GtfsTime::from_date("20261231");
        let params = NavigationParams {
            from: LatLng { lat: 45.440, lng: 12.310 },
            to: LatLng { lat: 45.540, lng: 12.420 },
            start_time: day.new_replacing_time(10 * 3600 + 300), // 10:05
            max_changes: 1,
            num_solutions_to_find: 1,
        };

        // Without delay, no trip departs after 10:05.
        assert!(RaptorNavigator::navigate_blocking(&ds, params.clone()).is_empty());

        // With +10 min delay, RAPTOR finds the delayed trip departing at 10:10 and arriving at 10:20.
        ds.set_trip_delay(0, 600);
        let solutions = RaptorNavigator::navigate_blocking(&ds, params);
        assert_eq!(solutions.len(), 1);
        let bus = solutions[0]
            .components
            .iter()
            .find_map(|c| match c {
                SolutionComponent::Bus(b) => Some(b),
                _ => None,
            })
            .expect("expected bus component");
        assert_eq!(bus.trip.start_time, 10 * 3600 + 600);
    }
}
