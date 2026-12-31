// Route badge palette from Orari Autobus ACTV Android app (res/values/color.xml)
export const ANDROID_ROUTE_COLORS = [
    '#F44336', // Red
    '#E91E63', // Pink
    '#9C27B0', // Purple
    '#2196F3', // Material Blue
    '#039BE5', // Light Blue (darkened slightly for white text contrast)
    '#00ACC1', // Cyan
    '#009688', // Teal
    '#43A047', // Green
    '#FF5722', // Deep Orange
    '#7E57C2', // Deep Purple
    '#FF3D00', // Orange Accent
    '#536DFE', // Indigo Accent
    '#EF6C00', // Amber Dark
    '#1976D2', // Blue Dark
    '#8E24AA', // Purple Dark
    '#00897B', // Teal Dark
];

export function getRouteColor(routeShortName: string): string {
    const key = (routeShortName || '').trim().toUpperCase();
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    return ANDROID_ROUTE_COLORS[hash % ANDROID_ROUTE_COLORS.length];
}
