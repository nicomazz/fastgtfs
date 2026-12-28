use std::iter::Iterator;

#[cfg(test)]
#[cfg(test)]
use itertools::Itertools;

#[cfg(test)]
use fastgtfs::gtfs_data::GtfsTime;

#[test]
fn groupby_test() {
    let s = "1,1,1,2,2,2,2";
    for (key, group) in &s.split(',').group_by(|n| n.parse::<i32>().unwrap()) {
        print!("{}", key);
        print!("{:#?}", group.collect::<Vec<&str>>());
    }
}

#[test]
fn test_gtfs_time() {
    let seeconds_in_day = 60 * 60 * 24;

    let mut t = GtfsTime::from_date(&"20200830".to_string());
    let t2 = GtfsTime::from_date(&"20200831".to_string());
    assert_eq!(t2.day_of_week(), 0);
    assert!(t < t2);

    t.add_seconds(seeconds_in_day);
    assert_eq!(t, t2);

    t.add_seconds(seeconds_in_day);
    assert!(t > t2);

    t.set_day_from(&t2);
    assert_eq!(t, t2);

    let inf = GtfsTime::new_infinite();
    assert!(GtfsTime::from_date(&"21000101".to_string()) < inf);

    let from_mid = GtfsTime::new_from_midnight(42);
    assert_eq!(from_mid.since_midnight(), 42);
}

#[test]
fn test_service_date_bounds_and_post_midnight() {
    use fastgtfs::gtfs_data::{
        GtfsData, Service, ServiceException, StopTime, StopTimes, Trip,
    };

    let mut ds = GtfsData::default();
    ds.stop_times.push(StopTimes {
        stop_times_id: 0,
        stop_times: vec![
            StopTime { stop_id: 0, time: 0 },
            StopTime { stop_id: 1, time: 1800 },
        ],
    });
    // Service active Mon-Sun only from 2026-06-01 to 2026-06-30, with 2026-06-15 removed.
    ds.services.push(Service {
        service_id: 0,
        days: vec![true; 7],
        start_date: GtfsTime::from_date("20260601"),
        end_date: GtfsTime::from_date("20260630"),
        exceptions: vec![ServiceException {
            date: GtfsTime::from_date("20260615"),
            running: false,
        }],
    });
    // Daytime trip 10:00 -> 10:30
    ds.trips.push(Trip {
        trip_id: 0,
        stop_times_id: 0,
        service_id: Some(0),
        start_time: 10 * 3600,
        ..Default::default()
    });
    // Night bus trip 24:15 -> 24:45
    ds.trips.push(Trip {
        trip_id: 1,
        stop_times_id: 0,
        service_id: Some(0),
        start_time: 24 * 3600 + 15 * 60,
        ..Default::default()
    });

    let in_range = GtfsTime::from_date("20260610").new_replacing_time(9 * 3600);
    let before_range = GtfsTime::from_date("20260531").new_replacing_time(9 * 3600);
    let after_range = GtfsTime::from_date("20260701").new_replacing_time(9 * 3600);
    let excluded_day = GtfsTime::from_date("20260615").new_replacing_time(9 * 3600);

    assert!(ds.is_trip_id_active_on_time(0, &in_range, Some(7200)));
    assert!(!ds.is_trip_id_active_on_time(0, &before_range, Some(7200)));
    assert!(!ds.is_trip_id_active_on_time(0, &after_range, Some(7200)));
    assert!(!ds.is_trip_id_active_on_time(0, &excluded_day, Some(7200)));

    // 00:10 on 2026-07-01 should see the 24:15 trip from previous active day 2026-06-30.
    let early_july_1 = GtfsTime::from_date("20260701").new_replacing_time(10 * 60);
    assert!(ds.is_trip_id_active_on_time(1, &early_july_1, Some(3600)));

    // 00:10 on 2026-06-16 should NOT see the 24:15 trip because 2026-06-15 was excluded.
    let early_june_16 = GtfsTime::from_date("20260616").new_replacing_time(10 * 60);
    assert!(!ds.is_trip_id_active_on_time(1, &early_june_16, Some(3600)));
}

#[test]
fn test_near_stops_no_grid_collision_or_negative_clamp() {
    use fastgtfs::gtfs_data::{near_stops, LatLng, Stop};

    // Two stops ~30m apart in the same 0.001-degree cell (and with negative coordinates).
    let mut stop_a = Stop::default();
    stop_a.stop_id = 0;
    stop_a.stop_name = "A".to_string();
    stop_a.stop_pos = LatLng {
        lat: -33.8681,
        lng: -151.2091,
    };
    let mut stop_b = Stop::default();
    stop_b.stop_id = 1;
    stop_b.stop_name = "B".to_string();
    stop_b.stop_pos = LatLng {
        lat: -33.8684,
        lng: -151.2094,
    };
    let stops = vec![stop_a, stop_b];

    assert_eq!(near_stops(&stops[0].stop_pos, 1, &stops), vec![0]);
    assert_eq!(near_stops(&stops[1].stop_pos, 1, &stops), vec![1]);
}
