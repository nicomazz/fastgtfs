import L from 'leaflet';
import * as wasm from 'fastgtfs-js';
import { addShape, ease, LatLng } from './map_utils';
import { getRouteColor } from './route_colors';
import { getSecondsSinceMidnight, UPDATE_PERIOD } from './time_utils';

export class TripHandler {
    private pin: L.Marker | null;

    private polyline: L.Polyline | null = null;

    private lastLocation: LatLng;

    private readonly routeName: string;

    private readonly headsign: string;

    private readonly color: string;

    private readonly shape: LatLng[];

    constructor(private trip_id: number, private map: L.Map, showPath: boolean = false) {
        wasm.init_trip_position_in_real_time(trip_id);

        this.routeName = wasm.get_trip_name(this.trip_id);
        this.headsign = wasm.get_trip_headsign(this.trip_id);
        this.color = getRouteColor(this.routeName);
        this.shape = wasm.get_shape(trip_id) || [];
        this.lastLocation = this.getCurrentLocation();

        this.pin = L.marker([this.lastLocation.lat, this.lastLocation.lng], {
            icon: this.createIcon(),
        }).addTo(map);

        this.pin.bindPopup(
            `<div style="display:flex;align-items:center;gap:8px;min-width:140px;">
                <span style="background:${this.color};color:#fff;font-weight:700;font-size:12px;padding:2px 8px;border-radius:6px;">${this.routeName}</span>
                <div>
                    <div style="font-weight:600;font-size:13px;color:#1e293b;">${this.headsign || 'ACTV Service'}</div>
                    <div style="font-size:11px;color:#64748b;">Simulated real-time vehicle</div>
                </div>
            </div>`
        );

        this.pin.on('popupopen', () => {
            if (!this.polyline && this.shape.length >= 2) {
                this.polyline = addShape(this.shape, this.map, this.color, {
                    weight: 4,
                    opacity: 0.75,
                });
            }
        });

        this.pin.on('popupclose', () => {
            if (this.polyline && !this.alwaysShowPath) {
                this.polyline.remove();
                this.polyline = null;
            }
        });

        this.alwaysShowPath = showPath;
        if (showPath && this.shape.length >= 2) {
            this.polyline = addShape(this.shape, this.map, this.color, {
                weight: 3,
                opacity: 0.4,
            });
        }
    }

    private alwaysShowPath: boolean;

    setShowPath(show: boolean) {
        this.alwaysShowPath = show;
        if (show) {
            if (!this.polyline && this.shape.length >= 2) {
                this.polyline = addShape(this.shape, this.map, this.color, {
                    weight: 3,
                    opacity: 0.4,
                });
            }
        } else if (this.polyline) {
            this.polyline.remove();
            this.polyline = null;
        }
    }

    createIcon(): L.DivIcon {
        const safeLabel = this.routeName.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return L.divIcon({
            className: 'bus-marker-icon',
            html: `<div class="bus-marker-pill" style="background:${this.color};">${safeLabel}</div>`,
            iconSize: [34, 22],
            iconAnchor: [17, 11],
        });
    }

    removeFromMap() {
        if (this.pin) {
            this.pin.remove();
        }
        if (this.polyline) {
            this.polyline.remove();
        }
        wasm.delete_trip_position_in_real_time(this.trip_id);
        this.polyline = null;
        this.pin = null;
    }

    getCurrentLocation(currentSecondsSinceMidnight: number = getSecondsSinceMidnight()): LatLng {
        const newPosition = wasm.get_trip_position(this.trip_id, currentSecondsSinceMidnight);
        return new LatLng(newPosition.lat, newPosition.lng);
    }

    updateMarkerLocation(currentSecondsSinceMidnight: number) {
        const newLocation = this.getCurrentLocation(currentSecondsSinceMidnight);
        ease(this.lastLocation, newLocation, UPDATE_PERIOD, (pos: LatLng) => {
            if (!this.pin) return;
            this.pin.setLatLng([pos.lat, pos.lng]);
        });
        this.lastLocation = newLocation;
    }
}
