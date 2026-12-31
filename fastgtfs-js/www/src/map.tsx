import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { MutableRefObject, useEffect, useRef } from 'react';
import { updateTripsPosition } from './utils/public_network_simulator';
import { TripHandler } from './utils/trip_in_map_handler';
import { UPDATE_PERIOD } from './utils/time_utils';
import { LatLng } from './utils/map_utils';
import { addSolutionToMap, Solution } from './utils/navigation_utils';

type Props = {
    tripIds?: number[] | null;
    showRoutePaths?: boolean;
    selectedSolution?: Solution | null;
    origin?: LatLng | null;
    destination?: LatLng | null;
    centerPosition?: LatLng | null;
    onTapCallback: (pos: LatLng) => void;
};

function createPinIcon(label: string, color: string): L.DivIcon {
    return L.divIcon({
        className: 'nav-pin-icon',
        html: `<div class="nav-pin-badge" style="background:${color};"><span>${label}</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28],
    });
}

export default function Map({
    tripIds,
    showRoutePaths = false,
    selectedSolution,
    origin,
    destination,
    centerPosition,
    onTapCallback,
}: Props) {
    const mapContainer = useRef<HTMLDivElement | null>(null);
    const map: MutableRefObject<L.Map | null> = useRef(null);
    const tripHandlersRef = useRef<TripHandler[]>([]);
    const solutionLayersRef = useRef<L.Layer[]>([]);
    const endpointMarkersRef = useRef<L.Marker[]>([]);
    const timeoutId = useRef<ReturnType<typeof setTimeout> | null>(null);
    const onTapRef = useRef(onTapCallback);
    onTapRef.current = onTapCallback;

    useEffect(() => {
        if (map.current || !mapContainer.current) return;

        const leafletMap = L.map(mapContainer.current, {
            center: [45.440847, 12.315515],
            zoom: 13,
            zoomControl: false,
        });

        L.control.zoom({ position: 'bottomright' }).addTo(leafletMap);

        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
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

    // Recenter when requested (e.g. Simulation preset area buttons)
    useEffect(() => {
        if (!centerPosition || !map.current) return;
        map.current.flyTo([centerPosition.lat, centerPosition.lng], 13, {
            duration: 0.7,
        });
    }, [centerPosition]);

    // Simulation trips
    useEffect(() => {
        if (tripIds == null || map.current == null) return;
        const currentMap = map.current;
        const tripHandlers = tripIds.map((t: number) => new TripHandler(t, currentMap, showRoutePaths));
        tripHandlersRef.current = tripHandlers;

        const schedule = () => {
            timeoutId.current = setTimeout(() => {
                updateTripsPosition(tripHandlers);
                schedule();
            }, UPDATE_PERIOD);
        };
        schedule();

        return () => {
            if (timeoutId.current) {
                clearTimeout(timeoutId.current);
            }
            tripHandlers.forEach((th) => th.removeFromMap());
            tripHandlersRef.current = [];
        };
    }, [tripIds]);

    // Toggle route paths on existing simulation trip handlers without recreating them
    useEffect(() => {
        tripHandlersRef.current.forEach((th) => th.setShowPath(showRoutePaths));
    }, [showRoutePaths]);

    // Origin (A) and Destination (B) markers for Navigator
    useEffect(() => {
        const currentMap = map.current;
        if (!currentMap) return;

        endpointMarkersRef.current.forEach((m) => m.remove());
        endpointMarkersRef.current = [];

        if (origin) {
            const mA = L.marker([origin.lat, origin.lng], {
                icon: createPinIcon('A', '#2196F3'),
                zIndexOffset: 500,
            })
                .bindTooltip('Origin', { direction: 'top', offset: [0, -26] })
                .addTo(currentMap);
            endpointMarkersRef.current.push(mA);
        }

        if (destination) {
            const mB = L.marker([destination.lat, destination.lng], {
                icon: createPinIcon('B', '#FF5722'),
                zIndexOffset: 500,
            })
                .bindTooltip('Destination', { direction: 'top', offset: [0, -26] })
                .addTo(currentMap);
            endpointMarkersRef.current.push(mB);
        }

        return () => {
            endpointMarkersRef.current.forEach((m) => m.remove());
            endpointMarkersRef.current = [];
        };
    }, [origin, destination]);

    // Selected Navigator solution polylines & stop markers
    useEffect(() => {
        const currentMap = map.current;
        if (!currentMap) return;

        solutionLayersRef.current.forEach((layer) => layer.remove());
        solutionLayersRef.current = [];

        if (selectedSolution) {
            solutionLayersRef.current = addSolutionToMap(
                selectedSolution,
                currentMap,
                origin,
                destination
            );
        }

        return () => {
            solutionLayersRef.current.forEach((layer) => layer.remove());
            solutionLayersRef.current = [];
        };
    }, [selectedSolution, origin, destination]);

    return <div style={{ width: '100%', height: '100%' }} ref={mapContainer} />;
}
