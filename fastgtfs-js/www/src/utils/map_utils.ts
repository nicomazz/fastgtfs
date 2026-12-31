import L from 'leaflet';

export function addShape(
    shape: LatLng[],
    map: L.Map,
    color: string = '#2196F3',
    options?: L.PolylineOptions
): L.Polyline {
    const latLngs: L.LatLngExpression[] = shape.map((p) => [p.lat, p.lng]);
    return L.polyline(latLngs, {
        color,
        weight: 5,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
        ...options,
    }).addTo(map);
}

export function ease(from: LatLng, to: LatLng, duration: number, onStep: (pos: LatLng) => void) {
    const initialTime = new Date().getTime();
    const finalTime = initialTime + duration;

    const initialLat = from.lat;
    const initialLng = from.lng;

    const deltaLat = to.lat - from.lat;
    const deltaLng = to.lng - from.lng;

    function changePosition() {
        const currentTime = new Date().getTime();
        if (currentTime > finalTime) return;
        const percentage = (currentTime - initialTime) / duration;
        const currentPosition: LatLng = new LatLng(
            initialLat + deltaLat * percentage,
            initialLng + deltaLng * percentage
        );
        onStep(currentPosition);

        requestAnimationFrame(() => {
            changePosition();
        });
    }

    changePosition();
}

export class LatLng {
    constructor(readonly lat: number, readonly lng: number) {}
}
