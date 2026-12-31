import L from 'leaflet';
import * as wasm from 'fastgtfs-js';
import { addShape, LatLng } from './map_utils';
import { getRouteColor } from './route_colors';

export interface StopSummary {
    id: number;
    name: string;
    lat: number;
    lng: number;
}

export interface WalkComponent {
    from_stop_id: number;
    to_stop_id: number;
    distance: number;
}

export interface StopTimeEntry {
    stop_id: number;
    time: number;
}

export interface BusComponent {
    route: {
        route_id: number;
        route_short_name: string;
        route_long_name: string;
    };
    trip: {
        trip_id: number;
        start_time: number;
        trip_headsign: string;
    };
    path: {
        stop_times: StopTimeEntry[];
    };
    from_inx: number;
    to_inx: number;
    shape: LatLng[];
}

export type SolutionComponent = { Walk: WalkComponent } | { Bus: BusComponent };

export interface Solution {
    navigation_start_time: { timestamp: number };
    components: SolutionComponent[];
}

const WALK_SPEED_MPS = 1.4; // ~5 km/h

export function walkSecondsForDistance(distanceMeters: number): number {
    return Math.max(60, Math.round(distanceMeters / WALK_SPEED_MPS));
}

export function getBusDepartureSeconds(bus: BusComponent): number {
    const st = bus.path?.stop_times?.[bus.from_inx];
    return (bus.trip?.start_time ?? 0) + (st?.time ?? 0);
}

export function getBusArrivalSeconds(bus: BusComponent): number {
    const st = bus.path?.stop_times?.[bus.to_inx];
    return (bus.trip?.start_time ?? 0) + (st?.time ?? 0);
}

export function getBusBoardStopId(bus: BusComponent): number | null {
    const st = bus.path?.stop_times?.[bus.from_inx];
    return st ? st.stop_id : null;
}

export function getBusAlightStopId(bus: BusComponent): number | null {
    const st = bus.path?.stop_times?.[bus.to_inx];
    return st ? st.stop_id : null;
}

export function getSolutionTiming(solution: Solution): {
    startSec: number;
    endSec: number;
    durationSec: number;
} {
    const comps = solution.components || [];
    let leadingWalk = 0;
    let firstBusDep: number | null = null;

    for (const c of comps) {
        if ('Walk' in c) {
            leadingWalk += walkSecondsForDistance(c.Walk.distance);
        } else if ('Bus' in c) {
            firstBusDep = getBusDepartureSeconds(c.Bus);
            break;
        }
    }

    let trailingWalk = 0;
    let lastBusArr: number | null = null;
    for (let i = comps.length - 1; i >= 0; i -= 1) {
        const c = comps[i];
        if ('Walk' in c) {
            trailingWalk += walkSecondsForDistance(c.Walk.distance);
        } else if ('Bus' in c) {
            lastBusArr = getBusArrivalSeconds(c.Bus);
            break;
        }
    }

    if (firstBusDep !== null && lastBusArr !== null) {
        const startSec = firstBusDep - leadingWalk;
        const endSec = lastBusArr + trailingWalk;
        return {
            startSec,
            endSec,
            durationSec: Math.max(60, endSec - startSec),
        };
    }

    return {
        startSec: 0,
        endSec: leadingWalk,
        durationSec: Math.max(60, leadingWalk),
    };
}

let cachedStops: StopSummary[] | null = null;

export function getAllStops(): StopSummary[] {
    if (!cachedStops) {
        cachedStops = (wasm.get_all_stops() as StopSummary[]) || [];
    }
    return cachedStops;
}

export function getStopName(stopId: number | null): string {
    if (stopId === null || stopId === undefined) return '';
    return wasm.get_stop_name(stopId);
}

export function navigate(from: LatLng, to: LatLng, startSeconds?: number): Solution[] {
    console.log('Navigating from', from, 'to', to, 'at', startSeconds);
    const solutions: Solution[] =
        startSeconds !== undefined
            ? wasm.get_solutions_at_time(from.lat, from.lng, to.lat, to.lng, BigInt(Math.round(startSeconds)))
            : wasm.get_solutions(from.lat, from.lng, to.lat, to.lng);
    if (!solutions || solutions.length === 0) {
        console.warn('No solution found');
        return [];
    }
    return solutions;
}

// Draws a solution's colored bus polylines, dashed walk connectors, and stop dots.
// Returns all created Leaflet layers for clean teardown.
export function addSolutionToMap(
    solution: Solution,
    map: L.Map,
    origin?: LatLng | null,
    destination?: LatLng | null
): L.Layer[] {
    const layers: L.Layer[] = [];
    const boundsPoints: L.LatLngExpression[] = [];

    if (origin) boundsPoints.push([origin.lat, origin.lng]);
    if (destination) boundsPoints.push([destination.lat, destination.lng]);

    let lastPoint: LatLng | null = origin || null;

    solution.components.forEach((component) => {
        if ('Bus' in component) {
            const bus = component.Bus;
            const color = getRouteColor(bus.route.route_short_name);

            if (bus.shape && bus.shape.length >= 2) {
                const startPt = bus.shape[0];
                const endPt = bus.shape[bus.shape.length - 1];

                // Dashed walking connector from previous point to boarding stop
                if (lastPoint) {
                    const walkLine = L.polyline(
                        [
                            [lastPoint.lat, lastPoint.lng],
                            [startPt.lat, startPt.lng],
                        ],
                        {
                            color: '#546E7A',
                            weight: 4,
                            opacity: 0.75,
                            dashArray: '6, 8',
                            lineCap: 'round',
                        }
                    ).addTo(map);
                    layers.push(walkLine);
                }

                // White casing underneath for crisp contrast on map
                layers.push(
                    addShape(bus.shape, map, '#FFFFFF', {
                        weight: 8,
                        opacity: 0.9,
                    })
                );

                // Colored transit line
                const transitLine = addShape(bus.shape, map, color, {
                    weight: 5,
                    opacity: 0.95,
                });
                transitLine.bindTooltip(
                    `<strong>Line ${bus.route.route_short_name}</strong> · ${bus.route.route_long_name}`,
                    { sticky: true }
                );
                layers.push(transitLine);

                // Boarding and alighting stop dots
                const boardName = getStopName(getBusBoardStopId(bus)) || 'Boarding stop';
                const alightName = getStopName(getBusAlightStopId(bus)) || 'Alighting stop';

                const boardDot = L.circleMarker([startPt.lat, startPt.lng], {
                    radius: 6,
                    fillColor: '#FFFFFF',
                    color,
                    weight: 3,
                    fillOpacity: 1,
                })
                    .bindTooltip(`Board Line ${bus.route.route_short_name}: ${boardName}`)
                    .addTo(map);
                layers.push(boardDot);

                const alightDot = L.circleMarker([endPt.lat, endPt.lng], {
                    radius: 6,
                    fillColor: '#FFFFFF',
                    color,
                    weight: 3,
                    fillOpacity: 1,
                })
                    .bindTooltip(`Exit Line ${bus.route.route_short_name}: ${alightName}`)
                    .addTo(map);
                layers.push(alightDot);

                bus.shape.forEach((pt) => boundsPoints.push([pt.lat, pt.lng]));
                lastPoint = endPt;
            }
        }
    });

    // Final dashed walking connector to destination
    if (lastPoint && destination) {
        const finalWalk = L.polyline(
            [
                [lastPoint.lat, lastPoint.lng],
                [destination.lat, destination.lng],
            ],
            {
                color: '#546E7A',
                weight: 4,
                opacity: 0.75,
                dashArray: '6, 8',
                lineCap: 'round',
            }
        ).addTo(map);
        layers.push(finalWalk);
    }

    if (boundsPoints.length >= 2) {
        map.fitBounds(L.latLngBounds(boundsPoints), {
            padding: [48, 48],
            maxZoom: 15,
            animate: true,
        });
    }

    return layers;
}
