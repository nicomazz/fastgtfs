export const UPDATE_PERIOD = 2000;

export function getSecondsSinceMidnight(): number {
    const now = new Date();
    const then = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    return (now.getTime() - then.getTime()) / 1000;
}

export function getDateYYYYMMDD(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}${m}${d}`;
}

export function formatSecondsAsHHMM(totalSeconds: number): string {
    const normalized = ((Math.round(totalSeconds) % 86400) + 86400) % 86400;
    const hours = Math.floor(normalized / 3600);
    const minutes = Math.floor((normalized % 3600) / 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatSecondsAsHHMMSS(totalSeconds: number): string {
    const normalized = ((Math.round(totalSeconds) % 86400) + 86400) % 86400;
    const hours = Math.floor(normalized / 3600);
    const minutes = Math.floor((normalized % 3600) / 60);
    const seconds = normalized % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
        seconds
    ).padStart(2, '0')}`;
}

export function formatDuration(seconds: number): string {
    const totalMinutes = Math.max(1, Math.round(seconds / 60));
    if (totalMinutes < 60) {
        return `${totalMinutes} min`;
    }
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return mins === 0 ? `${hours} h` : `${hours}h ${String(mins).padStart(2, '0')}m`;
}

export function parseHHMMToSeconds(hhmm: string): number {
    const parts = hhmm.split(':');
    const h = parseInt(parts[0] || '0', 10);
    const m = parseInt(parts[1] || '0', 10);
    if (Number.isNaN(h) || Number.isNaN(m)) {
        return 13 * 3600 + 30 * 60;
    }
    return h * 3600 + m * 60;
}
