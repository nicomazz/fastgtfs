import React, { useEffect, useState } from 'react';
import { Box, Chip, FormControlLabel, Paper, Stack, Switch, Typography } from '@mui/material';
import Map from './map';
import { getTripsForSimulation } from './utils/public_network_simulator';
import { LatLng } from './utils/map_utils';
import { formatSecondsAsHHMMSS, getSecondsSinceMidnight } from './utils/time_utils';

const PRESET_AREAS: { name: string; pos: LatLng }[] = [
    { name: 'Venice', pos: new LatLng(45.4375, 12.3300) },
    { name: 'P.le Roma', pos: new LatLng(45.4381, 12.3186) },
    { name: 'Mestre', pos: new LatLng(45.4890, 12.2380) },
    { name: 'Lido', pos: new LatLng(45.4176, 12.3693) },
];

export default function Simulation() {
    const [trips, setTrips] = useState<number[] | null>(null);
    const [showRoutePaths, setShowRoutePaths] = useState<boolean>(false);
    const [centerPos, setCenterPos] = useState<LatLng | null>(PRESET_AREAS[0].pos);
    const [activeArea, setActiveArea] = useState<string>('Venice');
    const [clock, setClock] = useState<string>(() =>
        formatSecondsAsHHMMSS(getSecondsSinceMidnight())
    );

    useEffect(() => {
        if (trips != null) return;
        const tripsForSimulation = getTripsForSimulation(PRESET_AREAS[0].pos, 50);
        setTrips(tripsForSimulation);
    }, [trips]);

    useEffect(() => {
        const timer = setInterval(() => {
            setClock(formatSecondsAsHHMMSS(getSecondsSinceMidnight()));
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const onMapTap = (pos: LatLng) => {
        setActiveArea('');
        const tripsForSimulation = getTripsForSimulation(pos, 50);
        setTrips(tripsForSimulation);
    };

    const handleSelectArea = (area: { name: string; pos: LatLng }) => {
        setActiveArea(area.name);
        setCenterPos(area.pos);
        setTrips(getTripsForSimulation(area.pos, 50));
    };

    return (
        <Box sx={{ position: 'relative', flex: 1, minHeight: 0, width: '100%' }}>
            <Map
                tripIds={trips}
                showRoutePaths={showRoutePaths}
                centerPosition={centerPos}
                onTapCallback={onMapTap}
                key="simulation-map"
            />

            {/* Floating Material Control Card (Overview style) */}
            <Paper
                elevation={4}
                sx={{
                    position: 'absolute',
                    top: 16,
                    left: 16,
                    zIndex: 1000,
                    p: 2,
                    width: { xs: 'calc(100% - 32px)', sm: 320 },
                    borderRadius: 3,
                    bgcolor: 'rgba(255, 255, 255, 0.96)',
                    backdropFilter: 'blur(8px)',
                }}
            >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                    <Typography variant="subtitle1" fontWeight={700} color="primary.dark">
                        Live Network Simulation
                    </Typography>
                    <Chip
                        label={`${trips ? trips.length : 0} live`}
                        size="small"
                        color="secondary"
                        sx={{ fontWeight: 700, height: 22, fontSize: 11 }}
                    />
                </Box>

                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
                    Tap anywhere on the map to load nearby buses &amp; vaporetti, or click a vehicle badge to inspect its route.
                </Typography>

                <Stack direction="row" spacing={0.75} sx={{ mb: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
                    {PRESET_AREAS.map((area) => (
                        <Chip
                            key={area.name}
                            label={area.name}
                            size="small"
                            clickable
                            color={activeArea === area.name ? 'primary' : 'default'}
                            variant={activeArea === area.name ? 'filled' : 'outlined'}
                            onClick={() => handleSelectArea(area)}
                            sx={{ fontWeight: 600 }}
                        />
                    ))}
                </Stack>

                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        pt: 1,
                        borderTop: '1px solid rgba(0,0,0,0.08)',
                    }}
                >
                    <FormControlLabel
                        control={
                            <Switch
                                size="small"
                                checked={showRoutePaths}
                                onChange={(e) => setShowRoutePaths(e.target.checked)}
                                color="primary"
                            />
                        }
                        label={
                            <Typography variant="caption" fontWeight={500} color="text.primary">
                                Show all route paths
                            </Typography>
                        }
                        sx={{ m: 0 }}
                    />
                    <Typography
                        variant="caption"
                        sx={{
                            fontFamily: 'monospace',
                            fontWeight: 600,
                            color: 'text.secondary',
                        }}
                    >
                        {clock}
                    </Typography>
                </Box>
            </Paper>
        </Box>
    );
}
