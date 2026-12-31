#[macro_use]
extern crate log;

use geo::algorithm::contains::Contains;
use geo::{Coordinate, Rect};
use log::debug;
use rand::Rng;

use fastgtfs::gtfs_data::{GtfsData, GtfsTime, LatLng};
use fastgtfs::navigator::RaptorNavigator;
use fastgtfs::navigator_models::{NavigationParams, Solution};
use fastgtfs::raw_parser::RawParser;
use fastgtfs::test_utils::get_test_paths;

#[cfg(test)]
mod tests {
    use crate::random_point;

    use super::*;

    fn init() {
        let _ = env_logger::builder()
            .is_test(true)
            .format_timestamp(None)
            .format_module_path(false)
            .filter_level(log::LevelFilter::Trace)
            .try_init();
    }

    #[test]
    fn test_walk_time() {
        let seconds_1_km = RaptorNavigator::seconds_by_walk(1000);
        println!("Time 1km: {} min ({} s)", seconds_1_km / 60, seconds_1_km);
        assert!(seconds_1_km > 60 * 60 / 5); // slower than 5 km/h
        assert!(seconds_1_km < 60 * 60 / 2); // faster than 2 km/h
    }

    #[test]
    fn test_simple_navigation() {
        init();
        let dataset = get_dataset();

        let venice = LatLng {
            lat: 45.437_771_117_019_466,
            lng: 12.318_656_444_549_56,
        };
        let nave_de_vero = LatLng {
            lat: 45.459_262_090_230_05,
            lng: 12.212_569_713_592_53,
        };

        let solutions = navigate(&dataset, &venice, &nave_de_vero);
        assert!(!solutions.is_empty());
        assert_eq!(solutions.len(), 3);

        for sol in solutions {
            debug!("solution: {}", sol);
        }
    }

    #[test]
    fn test_many_random_navigations_in_venice() {
        init();
        let dataset = get_dataset();
        test_many_random_navigations(&dataset, get_venice_rect(), get_venice_rect());
    }

    #[test]
    fn test_many_random_navigations_from_marghera_to_venice() {
        init();
        let dataset = get_dataset();
        test_many_random_navigations(&dataset, get_venice_rect(), get_marghera_rect());
    }

    #[test]
    fn test_many_random_navigations_from_marghera_to_lido() {
        init();
        let dataset = get_dataset();
        test_many_random_navigations(&dataset, get_marghera_rect(), get_lido_rect());
    }

    #[test]
    fn test_random_point_in_rect() {
        init();

        let venice_rect = Rect::new(
            Coordinate { y: 0.0, x: 0.0 },
            Coordinate { y: 100.0, x: 10.0 },
        );
        (1..1000).for_each(|_| {
            let random_point = random_point(&venice_rect);
            assert!(venice_rect.contains(&random_point.as_point()));
        })
    }

    #[test]
    fn test_stale_date_still_navigates_on_real_data() {
        init();
        let dataset = get_dataset();

        let venice = LatLng {
            lat: 45.437_771_117_019_466,
            lng: 12.318_656_444_549_56,
        };
        let nave_de_vero = LatLng {
            lat: 45.459_262_090_230_05,
            lng: 12.212_569_713_592_53,
        };
        // Searching with a date outside the feed's start_date..=end_date should still work
        // by day-of-week so offline/old datasets keep navigating.
        let stale_date = GtfsTime::from_date("20200830").new_replacing_time(13 * 3600 + 30 * 60);
        let params = NavigationParams {
            from: venice,
            to: nave_de_vero,
            max_changes: 4,
            start_time: stale_date.clone(),
            num_solutions_to_find: 3,
        };
        let solutions = RaptorNavigator::navigate_blocking(&dataset, params);
        assert_eq!(solutions.len(), 3);
        for sol in &solutions {
            assert!(sol.start_time().is_same_day(&stale_date));
        }
    }

    #[test]
    fn test_solution_timestamps_match_searched_date_on_real_data() {
        init();
        let dataset = get_dataset();
        let start_time = default_start_time(&dataset);

        let venice = LatLng {
            lat: 45.437_771_117_019_466,
            lng: 12.318_656_444_549_56,
        };
        let nave_de_vero = LatLng {
            lat: 45.459_262_090_230_05,
            lng: 12.212_569_713_592_53,
        };
        let params = NavigationParams {
            from: venice,
            to: nave_de_vero,
            max_changes: 4,
            start_time: start_time.clone(),
            num_solutions_to_find: 3,
        };
        let solutions = RaptorNavigator::navigate_blocking(&dataset, params);
        assert_eq!(solutions.len(), 3);
        for sol in &solutions {
            assert!(
                sol.start_time().is_same_day(&start_time),
                "Expected solution start {} on searched day {}",
                sol.start_time(),
                start_time
            );
            assert!(sol.start_time() >= start_time);
            assert!(sol.start_time() <= sol.end_time());
            assert!(sol.duration_seconds() > 0);
        }
    }

    #[test]
    fn test_near_stops_exact_across_all_real_stops() {
        let dataset = get_dataset();
        assert!(!dataset.stops.is_empty());
        for stop in &dataset.stops {
            let nearest = dataset.get_near_stops(&stop.stop_pos, 1);
            assert_eq!(nearest.len(), 1);
            let matched = dataset.get_stop(nearest[0]);
            let dist = stop.stop_pos.distance_meters(&matched.stop_pos);
            assert_eq!(
                dist, 0,
                "Stop {} ({}) matched {} ({}) at {}m",
                stop.stop_id, stop.stop_name, matched.stop_id, matched.stop_name, dist
            );
        }
    }

    #[test]
    fn test_post_midnight_real_trips_active_next_morning() {
        let dataset = get_dataset();
        let seconds_in_day = 24 * 60 * 60;
        let mut checked = 0usize;

        for trip in &dataset.trips {
            let (_, arrival) = dataset.get_trip_departure_arrival_times(trip);
            if arrival <= seconds_in_day + 60 {
                continue;
            }
            let Some(service_id) = trip.service_id else {
                continue;
            };
            let service = dataset.get_service(service_id);
            let epoch_2000 = GtfsTime::from_date("20000101");
            if service.start_date < epoch_2000 || service.start_date > service.end_date {
                continue;
            }

            // Find an active service day (not excluded by calendar_dates).
            let mut active_day = None;
            let mut d = service.start_date.clone();
            for _ in 0..14 {
                if d > service.end_date {
                    break;
                }
                let excluded = service
                    .exceptions
                    .iter()
                    .any(|e| e.date.is_same_day(&d) && !e.running);
                if !excluded && service.days[d.day_of_week() as usize] {
                    active_day = Some(d);
                    break;
                }
                d.add_seconds(seconds_in_day as u64);
            }

            if let Some(day) = active_day {
                let next_morning_sec = (arrival - seconds_in_day - 30).max(0);
                let query_time = GtfsTime::new_from_timestamp(
                    day.timestamp() + seconds_in_day + next_morning_sec,
                );
                assert!(
                    dataset.is_trip_active_on_time(trip, &query_time, Some(300)),
                    "Expected post-midnight trip {} (start={}, arr={}) to be active at {}",
                    trip.trip_id,
                    trip.start_time,
                    arrival,
                    query_time
                );
                checked += 1;
                if checked >= 20 {
                    break;
                }
            }
        }
        assert!(
            checked > 0,
            "Expected at least one post-midnight trip in live ACTV/Alilaguna feeds"
        );
    }
}

fn get_dataset() -> GtfsData {
    let test_paths = get_test_paths();
    let mut parser = RawParser::new(test_paths);
    parser.ensure_data_serialized_created();
    RawParser::read_preprocessed_data_from_default()
}

fn test_many_random_navigations(dataset: &GtfsData, from_rect: Rect<f64>, to_rect: Rect<f64>) {
    let total_runs = 50;
    let without_results = (0..total_runs)
        .map(|_| spawn_random_navigation(from_rect, to_rect, dataset))
        .filter(|v| v.is_empty())
        .count();
    println!("without results: {}/{}", without_results, total_runs);
    // Less than 50% can be without solution.
    assert!(without_results < total_runs / 2);
}

fn default_start_time(dataset: &GtfsData) -> GtfsTime {
    let today_noon = GtfsTime::new_from_midnight(13 * 60 * 60 + 30 * 60);
    let epoch_2000 = GtfsTime::from_date("20000101");

    // Candidate dates: today..today+14 plus the start_date..+6 of each valid service range.
    let mut candidate_days: Vec<GtfsTime> = (0..14)
        .map(|d| GtfsTime::new_from_timestamp(today_noon.timestamp() + d * 86_400))
        .collect();
    for s in &dataset.services {
        if s.start_date >= epoch_2000 && s.start_date <= s.end_date {
            let start_noon = s.start_date.new_replacing_time(13 * 60 * 60 + 30 * 60);
            for d in 0..7 {
                candidate_days.push(GtfsTime::new_from_timestamp(
                    start_noon.timestamp() + d * 86_400,
                ));
            }
        }
    }
    candidate_days.sort();
    candidate_days.dedup();

    candidate_days
        .into_iter()
        .max_by_key(|day| {
            dataset
                .routes
                .iter()
                .filter(|r| dataset.route_active_on_day(r.route_id, day, Some(5 * 3600)))
                .count()
        })
        .unwrap_or(today_noon)
}

fn navigate(dataset: &GtfsData, from: &LatLng, to: &LatLng) -> Vec<Solution> {
    let start_time = default_start_time(dataset);
    let params = NavigationParams {
        from: from.clone(),
        to: to.clone(),
        max_changes: 4,
        start_time: start_time.clone(),
        num_solutions_to_find: 3,
    };
    let solutions = RaptorNavigator::navigate_blocking(dataset, params);
    validate_solutions(&solutions, &start_time);
    solutions
}

fn random_point(rect: &Rect<f64>) -> LatLng {
    let mut rng = rand::thread_rng();
    LatLng {
        lat: rng.gen_range(rect.min().y..rect.max().y),
        lng: rng.gen_range(rect.min().x..rect.max().x),
    }
}

fn spawn_random_navigation(
    from_rect: Rect<f64>,
    to_rect: Rect<f64>,
    dataset: &GtfsData,
) -> Vec<Solution> {
    let from = random_point(&from_rect);
    let to = random_point(&to_rect);

    let solutions = navigate(&dataset, &from, &to);

    if solutions.is_empty() {
        error!(
            "No solutions. Path: https://www.google.com/maps/dir/{},{}/{},{}",
            from.lat, from.lng, to.lat, to.lng
        )
    }

    solutions
}

fn validate_solutions(solutions: &[Solution], start_time: &GtfsTime) {
    for sol in solutions {
        RaptorNavigator::validate_solution(sol, start_time);
    }
}

fn get_venice_rect() -> Rect<f64> {
    Rect::new(
        Coordinate {
            y: 45.424_602_681_318_376,
            x: 12.303_094_520_121_759,
        },
        Coordinate {
            y: 45.450_890_160_854_27,
            x: 12.368_869_537_836_584,
        },
    )
}

fn get_marghera_rect() -> Rect<f64> {
    Rect::new(
        Coordinate {
            y: 45.454_297_120_360_685,
            x: 12.206_721_034_086_588,
        },
        Coordinate {
            y: 45.481_887_219_441_8,
            x: 12.236_169_051_095_533,
        },
    )
}

fn get_lido_rect() -> Rect<f64> {
    Rect::new(
        Coordinate {
            y: 45.338_964_245_294_484,
            x: 12.307_974_898_081_248,
        },
        Coordinate {
            y: 45.418_940_534_627_6,
            x: 12.387_781_177_677_978,
        },
    )
}
