import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { MutableRefObject, useEffect, useRef } from 'react';
import { updateTripsPosition } from './utils/public_network_simulator';
import { TripHandler } from './utils/trip_in_map_handler';
import { UPDATE_PERIOD } from './utils/time_utils';
import { LatLng } from './utils/map_utils';
import { addSolutionToMap, Solution } from './utils/navigation_utils';

type Props = {
    tripIds?: number[];
    navigationSolutions?: Solution[];
    onTapCallback: (pos: LatLng) => void;
};

export default function Map({ tripIds, navigationSolutions, onTapCallback }: Props) {
    const mapContainer = useRef<HTMLDivElement | null>(null);
    const map: MutableRefObject<L.Map | null> = useRef(null);
    const shapesOnMap: MutableRefObject<L.Polyline[] | null> = useRef(null);
    const timeoutId = useRef<ReturnType<typeof setTimeout> | null>(null);
    const onTapRef = useRef(onTapCallback);
    onTapRef.current = onTapCallback;

    useEffect(() => {
        if (map.current || !mapContainer.current) return;

        const leafletMap = L.map(mapContainer.current, {
            center: [45.440847, 12.315515],
            zoom: 12,
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19,
        }).addTo(leafletMap);

        leafletMap.on('click', (evt: L.LeafletMouseEvent) => {
            onTapRef.current(new LatLng(evt.latlng.lat, evt.latlng.lng));
        });

        map.current = leafletMap;
        return () => {
            leafletMap.remove();
            map.current = null;
        };
    }, []);

    useEffect(() => {
        if (tripIds == null || map.current == null) return;
        console.log('Adding trips:', tripIds.length);
        const currentMap = map.current;
        const tripHandlers = tripIds.map((t: number) => new TripHandler(t, currentMap));
        timeoutId.current = scheduleUpdateTripsPosition(tripHandlers);
        return () => {
            console.log('Removing trips from map');
            if (timeoutId.current) {
                clearTimeout(timeoutId.current);
            }
            tripHandlers.forEach((th) => th.removeFromMap());
        };
    }, [tripIds]);

    useEffect(() => {
        if (navigationSolutions == null || navigationSolutions.length == 0 || map.current == null) {
            return;
        }
        const currentMap = map.current;
        const firstSolution = navigationSolutions[0];
        shapesOnMap.current = addSolutionToMap(firstSolution, currentMap);
        return () => {
            if (shapesOnMap.current) {
                shapesOnMap.current.forEach((poly) => poly.remove());
            }
            shapesOnMap.current = null;
        };
    }, [navigationSolutions]);

    function scheduleUpdateTripsPosition(handlers: TripHandler[]) {
        return setTimeout(() => {
            console.log("Updating trips' position on map");
            updateTripsPosition(handlers);
            timeoutId.current = scheduleUpdateTripsPosition(handlers);
        }, UPDATE_PERIOD);
    }

    return <div style={{ width: '100%', height: '100%' }} ref={mapContainer} />;
}
