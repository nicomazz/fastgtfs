import L from 'leaflet';
import { addShape, LatLng } from './map_utils';
import * as wasm from 'fastgtfs-js';

export interface Solution {
    components: SolutionComponent[];
}
export interface SolutionComponent {
    Bus: BusComponent;
}
interface BusComponent {
    shape: LatLng[];
}

export function navigate(from: LatLng, to: LatLng): Solution[] {
    console.log('Navigating from ', from, 'to', to);
    const solutions: Solution[] = wasm.get_solutions(from.lat, from.lng, to.lat, to.lng);
    if (solutions.length === 0) {
        console.error('No solution found');
        return [];
    }
    return solutions;
}

// Returns the paths to clean them up afterwards.
export function addSolutionToMap(solution: Solution, map: L.Map): L.Polyline[] {
    const paths: L.Polyline[] = [];

    solution.components.forEach((component: any) => {
        if ('Walk' in component) {
            // todo
        } else if ('Bus' in component && component.Bus.shape.length >= 2) {
            paths.push(addShape(component.Bus.shape, map));
        }
    });
    return paths;
}
