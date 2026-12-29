import L from 'leaflet';

export function addShape(shape: LatLng[], map: L.Map, color: string = getRandomColor()): L.Polyline {
    const latLngs: L.LatLngExpression[] = shape.map((p) => [p.lat, p.lng]);
    return L.polyline(latLngs, { color, weight: 4 }).addTo(map);
}

export function getRandomColor(): string {
    const letters = '0123456789ABCDEF';
    let color = '#';
    for (let i = 0; i < 6; i++) {
        color += letters[Math.floor(Math.random() * 16)];
    }
    return color;
}

export function getRandomSVGColor(): string {
    const color: number[] = [];
    for (let i = 0; i < 3; i++) {
        color.push(Math.floor(Math.random() * 200));
    }
    return `rgb(${color.join(',')})`;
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
