import L from 'leaflet';
import * as wasm from 'fastgtfs-js';
import { addShape, ease, getRandomSVGColor, LatLng } from './map_utils';
import { getSecondsSinceMidnight, UPDATE_PERIOD } from './time_utils';

export class TripHandler {
    private pin: L.Marker | null;

    private readonly initialTime: number; // start time of the trip (seconds since midnight)

    private polyline: L.Polyline | null;

    private lastLocation: LatLng;

    constructor(private trip_id: number, private map: L.Map) {
        this.initialTime = Number(wasm.init_trip_position_in_real_time(trip_id));

        const shape = wasm.get_shape(trip_id);
        this.lastLocation = this.getCurrentLocation();

        this.pin = L.marker([this.lastLocation.lat, this.lastLocation.lng], {
            icon: this.createIcon(),
        }).addTo(map);

        this.polyline = shape.length >= 2 ? addShape(shape, this.map) : null;
    }

    createIcon(): L.DivIcon {
        const color = getRandomSVGColor();
        const label = wasm.get_trip_name(this.trip_id);
        return L.divIcon({
            className: 'bus-marker-icon',
            html: `<div style="background:${color};color:#fff;font:bold 11px sans-serif;padding:2px 5px;border-radius:10px;border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,0.4);white-space:nowrap;">${label}</div>`,
            iconSize: [30, 20],
            iconAnchor: [15, 10],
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
