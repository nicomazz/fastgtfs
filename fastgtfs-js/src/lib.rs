use std::sync::RwLock;

use lazy_static::lazy_static;
use log::trace;
use wasm_bindgen::prelude::*;
use wasm_bindgen_console_logger::DEFAULT_LOGGER;

use crate::utils::set_panic_hook;
use fastgtfs::gtfs_data::{GtfsData, GtfsTime, LatLng};
use fastgtfs::navigator::RaptorNavigator;
use fastgtfs::navigator_models::{NavigationParams, Solution};
use fastgtfs::raw_parser::RawParser;

mod realtime_position;
mod utils;

#[cfg(feature = "wee_alloc")]
#[global_allocator]
static ALLOC: wee_alloc::WeeAlloc = wee_alloc::WeeAlloc::INIT;

lazy_static! {
    pub static ref GTFS_DATASET: RwLock<GtfsData> = RwLock::new(Default::default());
}

#[wasm_bindgen]
extern "C" {
    fn alert(s: &str);
    #[wasm_bindgen(js_namespace = console)]
    fn log(s: &str);
}

#[wasm_bindgen]
pub async fn download_and_parse(file_url: String) {
    set_panic_hook();
    let _ = log::set_logger(&DEFAULT_LOGGER);
    log::set_max_level(log::LevelFilter::Trace);

    trace!("downloading and parsing data");
    let data = RawParser::read_from_url(&file_url).await;
    trace!("data len: {:?}", data.stops.len());
    let mut datasets = GTFS_DATASET.write().unwrap();
    *datasets = data;
    trace!("global dataset set successfully");
}

#[wasm_bindgen]
pub fn get_stop_number() -> usize {
    let stop_number = GTFS_DATASET.read().unwrap().stops.len();
    trace!("Trying to get stop number from rust: {}", stop_number);
    stop_number
}

#[wasm_bindgen]
pub fn get_shape(trip_id: usize) -> JsValue {
    let dataset = GTFS_DATASET.read().unwrap();
    let shape = &dataset.get_shape(dataset.get_trip(trip_id).shape_id).points;
    JsValue::from_serde(shape).unwrap()
}

#[wasm_bindgen]
pub fn get_trip_name(trip_id: usize) -> String {
    let dataset = GTFS_DATASET.read().unwrap();
    dataset
        .get_route(dataset.get_trip(trip_id).route_id)
        .route_short_name
        .clone()
}

#[wasm_bindgen]
pub fn get_trip_headsign(trip_id: usize) -> String {
    let dataset = GTFS_DATASET.read().unwrap();
    let trip = dataset.get_trip(trip_id);
    if !trip.trip_headsign.is_empty() {
        trip.trip_headsign.clone()
    } else {
        dataset.get_route(trip.route_id).route_long_name.clone()
    }
}

#[wasm_bindgen]
pub fn get_stop_name(stop_id: usize) -> String {
    let dataset = GTFS_DATASET.read().unwrap();
    if stop_id < dataset.stops.len() {
        dataset.get_stop(stop_id).stop_name.clone()
    } else {
        String::new()
    }
}

#[derive(serde::Serialize)]
struct StopSummary {
    id: usize,
    name: String,
    lat: f64,
    lng: f64,
}

#[wasm_bindgen]
pub fn get_all_stops() -> JsValue {
    let dataset = GTFS_DATASET.read().unwrap();
    let stops: Vec<StopSummary> = dataset
        .stops
        .iter()
        .map(|s| StopSummary {
            id: s.stop_id,
            name: s.stop_name.clone(),
            lat: s.stop_pos.lat,
            lng: s.stop_pos.lng,
        })
        .collect();
    JsValue::from_serde(&stops).unwrap()
}

#[wasm_bindgen]
pub fn try_navigate() -> JsValue {
    trace!("Starting navigation from venice to nave de vero");

    let venice = LatLng {
        lat: 45.437_771_117_019_466,
        lng: 12.318_656_444_549_56,
    };
    let nave_de_vero = LatLng {
        lat: 45.459_262_090_230_05,
        lng: 12.212_569_713_592_53,
    };
    let solutions = get_solutions(venice.lat, venice.lng, nave_de_vero.lat, nave_de_vero.lng);
    trace!("solutions: {:?}", solutions);
    solutions
}

#[wasm_bindgen]
pub fn get_solutions(from_lat: f64, from_lng: f64, to_lat: f64, to_lng: f64) -> JsValue {
    get_solutions_at_time(from_lat, from_lng, to_lat, to_lng, 13 * 60 * 60 + 30 * 60)
}

#[wasm_bindgen]
pub fn get_solutions_at_time(
    from_lat: f64,
    from_lng: f64,
    to_lat: f64,
    to_lng: f64,
    seconds_since_midnight: i64,
) -> JsValue {
    let dataset = GTFS_DATASET.read().unwrap();

    let from = LatLng {
        lat: from_lat,
        lng: from_lng,
    };
    let to = LatLng {
        lat: to_lat,
        lng: to_lng,
    };

    trace!("Starting navigation at {}s", seconds_since_midnight);
    let solutions = navigate_at(&dataset, &from, &to, seconds_since_midnight);
    trace!("Found {} solutions", solutions.len());
    JsValue::from_serde(&solutions).unwrap()
}

fn navigate_at(
    dataset: &GtfsData,
    from: &LatLng,
    to: &LatLng,
    seconds_since_midnight: i64,
) -> Vec<Solution> {
    let params = NavigationParams {
        from: from.clone(),
        to: to.clone(),
        max_changes: 4,
        start_time: GtfsTime::new_from_midnight(seconds_since_midnight),
        num_solutions_to_find: 4,
    };
    RaptorNavigator::navigate_blocking(&dataset, params)
}
