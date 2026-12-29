#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use std::time::Instant;

    use itertools::Itertools;
    use rayon::iter::IntoParallelRefIterator;
    use rayon::iter::ParallelIterator;

    use fastgtfs::gtfs_data::StopId;
    use fastgtfs::raw_parser::RawParser;

    use fastgtfs::test_utils::get_test_paths;
    use fastgtfs::timetable::TimeTable;

    fn init() {
        let _ = env_logger::builder()
            .is_test(true)
            .format_timestamp(None)
            .format_module_path(false)
            .filter_level(log::LevelFilter::Debug)
            .try_init();
    }

    #[test]
    fn test_timetable_creation() {
        init();
        let test_paths = get_test_paths();
        let mut parser = RawParser::new(test_paths);
        parser.ensure_data_serialized_created();
        let ds = RawParser::read_preprocessed_data_from_default();
        let now = Instant::now();

        let errors: i64 = ds
            .routes
            .par_iter()
            .map(|route| {
                let routes = vec![route.route_id];
                let timetable = TimeTable::new(&ds, routes.clone(), 0)
                    .or_else(|_| TimeTable::new(&ds, routes.clone(), 1));
                if timetable.is_err() {
                    return 1;
                }
                let timetable = timetable.unwrap();

                let direction = timetable.direction;
                let dir_trips: Vec<usize> = route
                    .trips
                    .iter()
                    .copied()
                    .filter(|&t| {
                        ds.get_trip(t).direction_id.parse::<i8>().ok() == Some(direction)
                    })
                    .collect();
                let route_stop_times = dir_trips
                    .iter()
                    .map(|&t| ds.get_trip(t).stop_times_id)
                    .unique()
                    .map(|st| &ds.get_stop_times(st).stop_times)
                    .collect_vec();

                // Verify get_column populates every stop for a real trip in this direction.
                let sample_trip = dir_trips[0];
                let col = timetable.get_column(&ds, sample_trip);
                assert_eq!(col.len(), timetable.stops.len());
                let sample_len = ds
                    .get_stop_times(ds.get_trip(sample_trip).stop_times_id)
                    .stop_times
                    .len();
                assert_eq!(col.iter().filter(|t| t.is_some()).count(), sample_len);

                let sorted_stops = timetable.stops;

                // The result should contains all the stops of the longest trip.
                let max_trip_len = route_stop_times.iter().map(|st| st.len()).max().unwrap();
                assert!(
                    sorted_stops.len() >= max_trip_len,
                    "sorted stops: {:?}",
                    sorted_stops
                );

                // Check that the first stop of the sorted set is the first stop of any trip.
                let first_stops: HashSet<StopId> = route_stop_times
                    .iter()
                    .map(|st| st.first().unwrap().stop_id)
                    .unique()
                    .collect();
                assert!(first_stops.contains(sorted_stops.first().unwrap()));
                0
            })
            .sum();

        println!(
            "timetable for all routes created in {}",
            now.elapsed().as_millis()
        );
        print!("Errors: {}", errors);
        assert!(errors < 5, "{} Errors", errors);
    }

    #[test]
    fn test_timetable_repeated_stops_and_missing_direction() {
        use fastgtfs::gtfs_data::{GtfsData, Route, StopTime, StopTimes, Trip};

        let mut ds = GtfsData::default();
        ds.stop_times.push(StopTimes {
            stop_times_id: 0,
            stop_times: vec![
                StopTime { stop_id: 1, time: 0 },
                StopTime { stop_id: 2, time: 60 },
                StopTime { stop_id: 1, time: 120 },
                StopTime { stop_id: 3, time: 180 },
            ],
        });
        ds.trips.push(Trip {
            trip_id: 0,
            route_id: 0,
            stop_times_id: 0,
            direction_id: "0".to_string(),
            start_time: 3600,
            ..Default::default()
        });
        ds.trips.push(Trip {
            trip_id: 1,
            route_id: 0,
            stop_times_id: 0,
            direction_id: "".to_string(),
            start_time: 7200,
            ..Default::default()
        });
        ds.routes.push(Route {
            route_id: 0,
            trips: vec![0, 1],
            ..Default::default()
        });

        let tt = TimeTable::new(&ds, vec![0], 0).expect("timetable should build");
        assert_eq!(tt.stops, vec![1, 2, 1, 3]);
    }
}
