#[cfg(test)]
mod tests {

    use fastgtfs::gtfs_data::{GtfsData, TripId};

    use fastgtfs::raw_parser::RawParser;
    use fastgtfs::test_utils::get_test_paths;

    use fastgtfs::realtime_position::TripRealTimePositionData;
    use rayon::iter::IntoParallelRefIterator;
    use rayon::iter::ParallelIterator;

    fn init() {
        let _ = env_logger::builder()
            .is_test(true)
            .format_timestamp(None)
            .format_module_path(false)
            .filter_level(log::LevelFilter::Debug)
            .try_init();
    }

    #[test]
    fn realtime_position_test() {
        init();
        let test_paths = get_test_paths();
        let mut parser = RawParser::new(test_paths);
        parser.ensure_data_serialized_created();
        let dataset = RawParser::read_preprocessed_data_from_default();
        println!("All data readed");

        // Test first 1000 trips plus at least one trip from every route across all feeds.
        let mut trip_ids: Vec<TripId> = dataset.trips.iter().take(1000).map(|t| t.trip_id).collect();
        for route in &dataset.routes {
            if let Some(&t_id) = route.trips.first() {
                trip_ids.push(t_id);
            }
        }
        trip_ids.sort_unstable();
        trip_ids.dedup();

        trip_ids
            .par_iter()
            .for_each(|&t_id| verify_realtime_position_for_trip_id(&dataset, t_id));
    }

    fn verify_realtime_position_for_trip_id(ds: &GtfsData, trip_id: TripId) {
        let trip = ds.get_trip(trip_id);
        let shape = ds.get_shape(trip.shape_id);
        let realtime_handler = TripRealTimePositionData::new(&ds, trip_id);
        let stop_times = ds.get_stop_times(trip.stop_times_id);

        assert_eq!(realtime_handler.trip_id(), trip_id);

        let time_path = realtime_handler.get_time_point_path();
        assert_eq!(time_path.len(), shape.points.len());
        assert!(
            time_path.windows(2).all(|w| w[0] <= w[1]),
            "Non-monotonic time_at_shape_point for trip {}",
            trip_id
        );

        let start_pos = realtime_handler.get_position(0);
        let end_pos = realtime_handler.get_position(60 * 60 * 24 * 2);

        assert!(start_pos.distance_meters(&shape.points[0]) < 10);
        assert!(end_pos.distance_meters(&shape.points.last().unwrap()) < 10);

        let mut over = 0;
        for (_i, stop_time) in stop_times.stop_times.iter().enumerate() {
            let real_stop_time = trip.start_time + stop_time.time;
            let real_stop_position = &ds.get_stop(stop_time.stop_id).stop_pos;

            let dist = realtime_handler
                .get_position(real_stop_time)
                .distance_meters(real_stop_position);
            if dist > 20 {
                over += 1;
            }
        }
        assert!(over <= stop_times.stop_times.len() / 2);
    }

    #[test]
    fn realtime_position_interpolates_from_start_and_handles_trailing_points() {
        use fastgtfs::gtfs_data::{LatLng, Shape, Stop, StopTime, StopTimes, Trip};

        let mut ds = GtfsData::default();
        let mut s0 = Stop::default();
        s0.stop_id = 0;
        s0.stop_pos = LatLng { lat: 45.0, lng: 12.0 };
        let mut s1 = Stop::default();
        s1.stop_id = 1;
        s1.stop_pos = LatLng { lat: 45.01, lng: 12.0 };
        ds.stops = vec![s0, s1];

        // Shape has an extra trailing point beyond the last stop.
        let mut shape = Shape::default();
        shape.points = vec![
            LatLng { lat: 45.0, lng: 12.0 },
            LatLng { lat: 45.01, lng: 12.0 },
            LatLng { lat: 45.02, lng: 12.0 },
        ];
        ds.shapes.push(shape);
        ds.stop_times.push(StopTimes {
            stop_times_id: 0,
            stop_times: vec![
                StopTime { stop_id: 0, time: 0 },
                StopTime { stop_id: 1, time: 100 },
            ],
        });
        ds.trips.push(Trip {
            trip_id: 0,
            shape_id: 0,
            stop_times_id: 0,
            start_time: 1000,
            ..Default::default()
        });

        let rt = TripRealTimePositionData::new(&ds, 0);
        assert_eq!(rt.trip_id(), 0);
        // Timestamps must be monotonically non-decreasing (no trailing zero).
        let times = rt.get_time_point_path();
        assert_eq!(times, vec![1000, 1100, 1100]);

        // Midpoint between point 0 (t=1000) and point 1 (t=1100) must interpolate, not return point 0.
        let mid = rt.get_position(1050);
        assert!((mid.lat - 45.005).abs() < 1e-6, "got lat {}", mid.lat);
    }
}
