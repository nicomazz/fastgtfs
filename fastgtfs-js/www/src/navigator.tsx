import React, { useEffect, useMemo, useState } from 'react';
import {
    Autocomplete,
    Box,
    Button,
    Card,
    CardActionArea,
    CardContent,
    Chip,
    Divider,
    IconButton,
    Paper,
    Stack,
    TextField,
    Tooltip,
    Typography,
    createFilterOptions,
} from '@mui/material';
import Map from './map';
import { LatLng } from './utils/map_utils';
import {
    BusComponent,
    getAllStops,
    getBusAlightStopId,
    getBusArrivalSeconds,
    getBusBoardStopId,
    getBusDepartureSeconds,
    getSolutionTiming,
    getStopName,
    navigate,
    Solution,
    SolutionComponent,
    walkSecondsForDistance,
} from './utils/navigation_utils';
import { getRouteColor } from './utils/route_colors';
import {
    formatDuration,
    formatSecondsAsHHMM,
    getSecondsSinceMidnight,
    parseHHMMToSeconds,
} from './utils/time_utils';

interface PlaceOption {
    label: string;
    subtitle?: string;
    pos: LatLng;
}

const LANDMARKS: PlaceOption[] = [
    { label: 'Piazzale Roma', subtitle: 'Venice bus & vaporetto hub', pos: new LatLng(45.4381, 12.3186) },
    { label: 'San Marco', subtitle: 'Piazza San Marco', pos: new LatLng(45.4337, 12.3388) },
    { label: 'Venezia Santa Lucia (Ferrovia)', subtitle: 'Main train station', pos: new LatLng(45.4411, 12.3210) },
    { label: 'Rialto', subtitle: 'Grand Canal bridge', pos: new LatLng(45.4380, 12.3359) },
    { label: 'Mestre FS', subtitle: 'Mestre train station', pos: new LatLng(45.4823, 12.2319) },
    { label: 'Mestre Centro (Piazza Ferretto)', subtitle: 'Mainland center', pos: new LatLng(45.4926, 12.2427) },
    { label: 'Aeroporto Marco Polo', subtitle: 'Venice Airport (VCE)', pos: new LatLng(45.5053, 12.3519) },
    { label: 'Lido S.M.E.', subtitle: 'Lido di Venezia', pos: new LatLng(45.4176, 12.3693) },
];

const QUICK_ROUTES: { title: string; from: PlaceOption; to: PlaceOption }[] = [
    { title: 'P.le Roma → San Marco', from: LANDMARKS[0], to: LANDMARKS[1] },
    { title: 'Mestre FS → Venezia', from: LANDMARKS[4], to: LANDMARKS[0] },
    { title: 'Aeroporto → P.le Roma', from: LANDMARKS[6], to: LANDMARKS[0] },
    { title: 'Ferrovia → Lido', from: LANDMARKS[2], to: LANDMARKS[7] },
];

const filterPlaceOptions = createFilterOptions<PlaceOption>({
    limit: 40,
    stringify: (opt) => `${opt.label} ${opt.subtitle || ''}`,
});

export default function Navigator() {
    const [fromPlace, setFromPlace] = useState<PlaceOption | null>(null);
    const [toPlace, setToPlace] = useState<PlaceOption | null>(null);
    const [departureTime, setDepartureTime] = useState<string>('13:30');
    const [solutions, setSolutions] = useState<Solution[] | null>(null);
    const [selectedIdx, setSelectedIdx] = useState<number>(0);
    const [elapsedMs, setElapsedMs] = useState<number | null>(null);

    const placeOptions = useMemo<PlaceOption[]>(() => {
        const stops = getAllStops();
        const seen = new Set<string>(LANDMARKS.map((l) => l.label.toLowerCase()));
        const stopOpts: PlaceOption[] = [];
        for (const s of stops) {
            const key = s.name.trim().toLowerCase();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            stopOpts.push({
                label: s.name,
                subtitle: 'ACTV stop',
                pos: new LatLng(s.lat, s.lng),
            });
        }
        return [...LANDMARKS, ...stopOpts];
    }, []);

    const onMapTap = (pos: LatLng) => {
        const label = `Map point (${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)})`;
        const tapped: PlaceOption = { label, pos };
        if (!fromPlace || (fromPlace && toPlace)) {
            setFromPlace(tapped);
            setToPlace(null);
            setSolutions(null);
            setElapsedMs(null);
        } else {
            setToPlace(tapped);
        }
    };

    useEffect(() => {
        if (!fromPlace || !toPlace) {
            setSolutions(null);
            setElapsedMs(null);
            return;
        }
        const t0 = performance.now();
        const startSec = parseHHMMToSeconds(departureTime);
        const found = navigate(fromPlace.pos, toPlace.pos, startSec);
        const dt = Math.round(performance.now() - t0);
        setElapsedMs(dt);
        setSolutions(found);
        setSelectedIdx(0);
    }, [fromPlace, toPlace, departureTime]);

    const handleSwap = () => {
        const prevFrom = fromPlace;
        setFromPlace(toPlace);
        setToPlace(prevFrom);
    };

    const handleClear = () => {
        setFromPlace(null);
        setToPlace(null);
        setSolutions(null);
        setElapsedMs(null);
    };

    const handleSetNow = () => {
        setDepartureTime(formatSecondsAsHHMM(getSecondsSinceMidnight()));
    };

    const selectedSolution =
        solutions && solutions.length > 0 ? solutions[selectedIdx] || solutions[0] : null;

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: { xs: 'column-reverse', md: 'row' },
                flex: 1,
                minHeight: 0,
                width: '100%',
                overflow: 'hidden',
            }}
        >
            {/* Left Material Sidebar */}
            <Paper
                elevation={3}
                square
                sx={{
                    width: { xs: '100%', md: 390 },
                    height: { xs: '48%', md: '100%' },
                    display: 'flex',
                    flexDirection: 'column',
                    zIndex: 2,
                    bgcolor: '#F5F7FA',
                    borderRight: { md: '1px solid rgba(0,0,0,0.08)' },
                }}
            >
                {/* Android DirectionsActivity-inspired Blue Header */}
                <Box
                    sx={{
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        px: 2,
                        pt: 2,
                        pb: 2,
                        boxShadow: '0 2px 8px rgba(25, 118, 210, 0.25)',
                    }}
                >
                    <Stack spacing={1.25}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Box
                                sx={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: '50%',
                                    bgcolor: 'rgba(255,255,255,0.22)',
                                    border: '2px solid #fff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    flexShrink: 0,
                                }}
                            >
                                A
                            </Box>
                            <Autocomplete
                                fullWidth
                                size="small"
                                options={placeOptions}
                                filterOptions={filterPlaceOptions}
                                value={fromPlace}
                                onChange={(_, val) => setFromPlace(val)}
                                getOptionLabel={(opt) => opt.label}
                                isOptionEqualToValue={(a, b) => a.label === b.label}
                                renderOption={(props, option) => (
                                    <li {...props} key={`${option.label}-${option.pos.lat}`}>
                                        <Box>
                                            <Typography variant="body2" fontWeight={500}>
                                                {option.label}
                                            </Typography>
                                            {option.subtitle && (
                                                <Typography variant="caption" color="text.secondary">
                                                    {option.subtitle}
                                                </Typography>
                                            )}
                                        </Box>
                                    </li>
                                )}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        placeholder="Origin stop or tap map..."
                                        sx={{
                                            bgcolor: '#fff',
                                            borderRadius: 1.5,
                                            '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                                        }}
                                    />
                                )}
                            />
                            <Tooltip title="Swap origin and destination">
                                <IconButton
                                    size="small"
                                    onClick={handleSwap}
                                    sx={{
                                        color: '#fff',
                                        bgcolor: 'rgba(255,255,255,0.16)',
                                        '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' },
                                    }}
                                >
                                    <span style={{ fontSize: 15, lineHeight: 1 }}>⇅</span>
                                </IconButton>
                            </Tooltip>
                        </Box>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Box
                                sx={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: '50%',
                                    bgcolor: 'secondary.main',
                                    border: '2px solid #fff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    flexShrink: 0,
                                }}
                            >
                                B
                            </Box>
                            <Autocomplete
                                fullWidth
                                size="small"
                                options={placeOptions}
                                filterOptions={filterPlaceOptions}
                                value={toPlace}
                                onChange={(_, val) => setToPlace(val)}
                                getOptionLabel={(opt) => opt.label}
                                isOptionEqualToValue={(a, b) => a.label === b.label}
                                renderOption={(props, option) => (
                                    <li {...props} key={`${option.label}-${option.pos.lat}`}>
                                        <Box>
                                            <Typography variant="body2" fontWeight={500}>
                                                {option.label}
                                            </Typography>
                                            {option.subtitle && (
                                                <Typography variant="caption" color="text.secondary">
                                                    {option.subtitle}
                                                </Typography>
                                            )}
                                        </Box>
                                    </li>
                                )}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        placeholder="Destination stop or tap map..."
                                        sx={{
                                            bgcolor: '#fff',
                                            borderRadius: 1.5,
                                            '& .MuiOutlinedInput-notchedOutline': { border: 'none' },
                                        }}
                                    />
                                )}
                            />
                            {(fromPlace || toPlace) && (
                                <Tooltip title="Clear route">
                                    <IconButton
                                        size="small"
                                        onClick={handleClear}
                                        sx={{
                                            color: '#fff',
                                            bgcolor: 'rgba(255,255,255,0.16)',
                                            '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' },
                                        }}
                                    >
                                        <span style={{ fontSize: 13, lineHeight: 1 }}>✕</span>
                                    </IconButton>
                                </Tooltip>
                            )}
                        </Box>

                        {/* Departure time bar */}
                        <Box
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                pt: 0.5,
                                gap: 1,
                            }}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Typography variant="caption" sx={{ opacity: 0.9, fontWeight: 500 }}>
                                    Depart at
                                </Typography>
                                <input
                                    type="time"
                                    value={departureTime}
                                    onChange={(e) => setDepartureTime(e.target.value)}
                                    style={{
                                        background: 'rgba(255,255,255,0.2)',
                                        color: '#fff',
                                        border: '1px solid rgba(255,255,255,0.35)',
                                        borderRadius: 6,
                                        padding: '3px 8px',
                                        fontFamily: 'Roboto, sans-serif',
                                        fontSize: 13,
                                        fontWeight: 500,
                                        outline: 'none',
                                    }}
                                />
                                <Button
                                    size="small"
                                    onClick={handleSetNow}
                                    sx={{
                                        minWidth: 0,
                                        px: 1.2,
                                        py: 0.25,
                                        fontSize: 12,
                                        color: '#fff',
                                        bgcolor: 'rgba(255,255,255,0.18)',
                                        '&:hover': { bgcolor: 'rgba(255,255,255,0.3)' },
                                    }}
                                >
                                    Now
                                </Button>
                            </Box>
                            {elapsedMs !== null && (
                                <Chip
                                    label={`${elapsedMs} ms`}
                                    size="small"
                                    sx={{
                                        height: 22,
                                        fontSize: 11,
                                        bgcolor: 'rgba(255,255,255,0.2)',
                                        color: '#fff',
                                        fontWeight: 600,
                                    }}
                                />
                            )}
                        </Box>
                    </Stack>
                </Box>

                {/* Results / Empty state */}
                <Box sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
                    {!fromPlace || !toPlace ? (
                        <Box sx={{ p: 1 }}>
                            <Typography variant="subtitle2" color="text.primary" fontWeight={600} gutterBottom>
                                Plan a journey in Venice &amp; Mestre
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                                Search any ACTV bus or vaporetto stop above, tap two points on the map, or try a popular route:
                            </Typography>
                            <Stack spacing={1}>
                                {QUICK_ROUTES.map((qr) => (
                                    <Card
                                        key={qr.title}
                                        variant="outlined"
                                        sx={{
                                            borderColor: 'rgba(33,150,243,0.25)',
                                            '&:hover': {
                                                borderColor: 'primary.main',
                                                bgcolor: '#F0F7FF',
                                            },
                                        }}
                                    >
                                        <CardActionArea
                                            onClick={() => {
                                                setFromPlace(qr.from);
                                                setToPlace(qr.to);
                                            }}
                                            sx={{ px: 1.5, py: 1.25 }}
                                        >
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                                <Typography variant="body2" fontWeight={600} color="primary.dark">
                                                    {qr.title}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    Try →
                                                </Typography>
                                            </Box>
                                        </CardActionArea>
                                    </Card>
                                ))}
                            </Stack>
                        </Box>
                    ) : solutions && solutions.length === 0 ? (
                        <Box sx={{ textAlign: 'center', py: 4, px: 2 }}>
                            <Typography variant="subtitle1" fontWeight={600} gutterBottom>
                                No transit routes found
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                Try adjusting the departure time (e.g. daytime hours) or selecting points closer to ACTV stops.
                            </Typography>
                        </Box>
                    ) : (
                        <Stack spacing={1.25}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 0.5 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600}>
                                    {solutions?.length ?? 0} ROUTE OPTIONS
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                    Click a card to view on map
                                </Typography>
                            </Box>
                            {solutions?.map((s, idx) => (
                                <SolutionCard
                                    key={idx}
                                    solution={s}
                                    selected={idx === selectedIdx}
                                    onSelect={() => setSelectedIdx(idx)}
                                />
                            ))}
                        </Stack>
                    )}
                </Box>
            </Paper>

            {/* Full-bleed Map */}
            <Box
                component="main"
                sx={{
                    flex: 1,
                    position: 'relative',
                    minHeight: 0,
                    width: '100%',
                    height: { xs: '52%', md: '100%' },
                }}
            >
                <Map
                    key="navigator-map"
                    onTapCallback={onMapTap}
                    selectedSolution={selectedSolution}
                    origin={fromPlace?.pos || null}
                    destination={toPlace?.pos || null}
                />
            </Box>
        </Box>
    );
}

function SolutionCard({
    solution,
    selected,
    onSelect,
}: {
    solution: Solution;
    selected: boolean;
    onSelect: () => void;
}) {
    const timing = getSolutionTiming(solution);

    return (
        <Card
            elevation={selected ? 3 : 0}
            sx={{
                border: selected ? '2px solid #2196F3' : '1px solid rgba(0,0,0,0.09)',
                bgcolor: selected ? '#FFFFFF' : '#FFFFFF',
                transition: 'all 0.15s ease',
                overflow: 'hidden',
            }}
        >
            <CardActionArea onClick={onSelect}>
                <CardContent sx={{ p: 1.75, '&:last-child': { pb: 1.75 } }}>
                    {/* Summary Row: Times + Duration */}
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            mb: 1,
                        }}
                    >
                        <Typography variant="subtitle1" fontWeight={700} color="text.primary">
                            {formatSecondsAsHHMM(timing.startSec)} – {formatSecondsAsHHMM(timing.endSec)}
                        </Typography>
                        <Chip
                            label={formatDuration(timing.durationSec)}
                            size="small"
                            color={selected ? 'primary' : 'default'}
                            sx={{ fontWeight: 700, fontSize: 12, height: 24 }}
                        />
                    </Box>

                    {/* Route Badges Strip */}
                    <Box
                        sx={{
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 0.75,
                            mb: 1.25,
                        }}
                    >
                        {solution.components?.map((c, idx) => (
                            <React.Fragment key={idx}>
                                {idx > 0 && (
                                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                                        ›
                                    </Typography>
                                )}
                                {'Walk' in c ? (
                                    <Chip
                                        label={`🚶 ${Math.max(1, Math.round(walkSecondsForDistance(c.Walk.distance) / 60))}m`}
                                        size="small"
                                        variant="outlined"
                                        sx={{
                                            height: 22,
                                            fontSize: 11,
                                            borderColor: 'rgba(0,0,0,0.16)',
                                            color: 'text.secondary',
                                        }}
                                    />
                                ) : (
                                    <Box
                                        component="span"
                                        sx={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            minWidth: 26,
                                            height: 22,
                                            px: 0.9,
                                            borderRadius: 1,
                                            bgcolor: getRouteColor(c.Bus.route.route_short_name),
                                            color: '#fff',
                                            fontSize: 12,
                                            fontWeight: 700,
                                            boxShadow: '0 1px 2px rgba(0,0,0,0.18)',
                                        }}
                                    >
                                        {c.Bus.route.route_short_name}
                                    </Box>
                                )}
                            </React.Fragment>
                        ))}
                    </Box>

                    <Divider sx={{ mb: 1.25 }} />

                    {/* Detailed Leg Timeline */}
                    <Stack spacing={1}>
                        {solution.components?.map((c: SolutionComponent, idx: number) => (
                            <SolutionComponentRow key={idx} component={c} />
                        ))}
                    </Stack>
                </CardContent>
            </CardActionArea>
        </Card>
    );
}

function SolutionComponentRow({ component }: { component: SolutionComponent }) {
    if ('Walk' in component) {
        const mins = Math.max(1, Math.round(walkSecondsForDistance(component.Walk.distance) / 60));
        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 0.5 }}>
                <Typography variant="caption" sx={{ fontSize: 13 }}>
                    🚶
                </Typography>
                <Typography variant="caption" color="text.secondary">
                    Walk {mins} min ({component.Walk.distance} m)
                </Typography>
            </Box>
        );
    }

    const bus: BusComponent = component.Bus;
    const color = getRouteColor(bus.route.route_short_name);
    const depStr = formatSecondsAsHHMM(getBusDepartureSeconds(bus));
    const arrStr = formatSecondsAsHHMM(getBusArrivalSeconds(bus));
    const boardStop = getStopName(getBusBoardStopId(bus)) || 'Boarding stop';
    const alightStop = getStopName(getBusAlightStopId(bus)) || 'Alighting stop';
    const stopsCount = Math.max(1, (bus.to_inx ?? 0) - (bus.from_inx ?? 0));

    return (
        <Box
            sx={{
                display: 'flex',
                gap: 1.25,
                pl: 0.5,
            }}
        >
            {/* Vertical colored transit bar */}
            <Box
                sx={{
                    width: 4,
                    borderRadius: 2,
                    bgcolor: color,
                    flexShrink: 0,
                    my: 0.25,
                }}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.25 }}>
                    <Box
                        component="span"
                        sx={{
                            px: 0.75,
                            py: 0.1,
                            borderRadius: 0.75,
                            bgcolor: color,
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            lineHeight: 1.4,
                        }}
                    >
                        {bus.route.route_short_name}
                    </Box>
                    <Typography
                        variant="caption"
                        fontWeight={600}
                        color="text.primary"
                        noWrap
                        title={bus.route.route_long_name}
                    >
                        {bus.trip?.trip_headsign || bus.route.route_long_name}
                    </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                    <strong>{depStr}</strong> {boardStop}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                    <strong>{arrStr}</strong> {alightStop} · {stopsCount}{' '}
                    {stopsCount === 1 ? 'stop' : 'stops'}
                </Typography>
            </Box>
        </Box>
    );
}
