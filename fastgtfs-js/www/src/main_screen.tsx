import React, { useEffect, useState } from 'react';
import * as wasm from 'fastgtfs-js';
import {
    AppBar,
    Box,
    Chip,
    CircularProgress,
    Link,
    Paper,
    Tab,
    Tabs,
    Toolbar,
    Typography,
} from '@mui/material';
import Simulation from './simulation';
import Navigator from './navigator';

export default function MainScreen() {
    const [dataLoaded, setDataLoaded] = useState(false);
    const [stopCount, setStopCount] = useState<number | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [tab, setTab] = useState(0);

    useEffect(() => {
        let cancelled = false;
        async function downloadDataAndParse() {
            try {
                const fileUrl = new URL('gtfs_serialized.zip', window.location.href).toString();
                console.log('Downloading and parsing GTFS data from', fileUrl);
                await wasm.download_and_parse(fileUrl);
                const stops = wasm.get_stop_number();
                if (!cancelled) {
                    setStopCount(stops);
                    setDataLoaded(true);
                }
            } catch (err) {
                console.error('Failed to load GTFS WASM data:', err);
                if (!cancelled) {
                    setLoadError(String(err));
                }
            }
        }

        downloadDataAndParse();
        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <Box
            sx={{
                bgcolor: 'background.default',
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
            }}
        >
            {/* Branded Orari ACTV Material Blue AppBar */}
            <AppBar
                position="static"
                elevation={2}
                sx={{
                    bgcolor: 'primary.dark',
                    zIndex: (theme) => theme.zIndex.drawer + 1,
                }}
            >
                <Toolbar
                    variant="dense"
                    sx={{
                        minHeight: 56,
                        px: { xs: 1.5, sm: 2.5 },
                        justifyContent: 'space-between',
                        gap: 1,
                    }}
                >
                    {/* App Brand */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                        <Box
                            sx={{
                                width: 34,
                                height: 34,
                                borderRadius: 2,
                                bgcolor: 'primary.main',
                                border: '1.5px solid rgba(255,255,255,0.35)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 18,
                                boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
                            }}
                        >
                            🚌
                        </Box>
                        <Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                <Typography
                                    variant="subtitle1"
                                    fontWeight={700}
                                    sx={{ lineHeight: 1.15, color: '#fff' }}
                                >
                                    Orari ACTV
                                </Typography>
                                <Chip
                                    label="WASM"
                                    size="small"
                                    sx={{
                                        height: 18,
                                        fontSize: 10,
                                        fontWeight: 700,
                                        bgcolor: 'secondary.main',
                                        color: '#fff',
                                        '& .MuiChip-label': { px: 0.75 },
                                    }}
                                />
                            </Box>
                            <Typography
                                variant="caption"
                                sx={{
                                    display: { xs: 'none', sm: 'block' },
                                    color: 'rgba(255,255,255,0.8)',
                                    lineHeight: 1.1,
                                }}
                            >
                                Venice transit powered by fastgtfs
                                {stopCount ? ` · ${stopCount.toLocaleString()} stops` : ''}
                            </Typography>
                        </Box>
                    </Box>

                    {/* Navigation Tabs */}
                    <Tabs
                        value={tab}
                        onChange={(_, newValue) => setTab(newValue)}
                        textColor="inherit"
                        TabIndicatorProps={{
                            style: {
                                backgroundColor: '#FF5722',
                                height: 3,
                                borderRadius: '3px 3px 0 0',
                            },
                        }}
                        sx={{
                            minHeight: 56,
                            '& .MuiTab-root': {
                                minHeight: 56,
                                fontWeight: 600,
                                fontSize: { xs: 13, sm: 14 },
                                px: { xs: 1.5, sm: 2.5 },
                                color: 'rgba(255,255,255,0.78)',
                                '&.Mui-selected': {
                                    color: '#fff',
                                },
                            },
                        }}
                    >
                        <Tab label="Navigator" />
                        <Tab label="Live Simulation" />
                    </Tabs>

                    {/* GitHub Repo Link */}
                    <Link
                        href="https://github.com/nicomazz/fastgtfs"
                        target="_blank"
                        rel="noopener noreferrer"
                        underline="none"
                        sx={{
                            display: { xs: 'none', md: 'inline-flex' },
                            alignItems: 'center',
                            gap: 0.5,
                            color: 'rgba(255,255,255,0.88)',
                            fontSize: 13,
                            fontWeight: 500,
                            px: 1.25,
                            py: 0.5,
                            borderRadius: 1.5,
                            bgcolor: 'rgba(255,255,255,0.12)',
                            '&:hover': {
                                bgcolor: 'rgba(255,255,255,0.22)',
                                color: '#fff',
                            },
                        }}
                    >
                        GitHub ↗
                    </Link>
                </Toolbar>
            </AppBar>

            {/* Body */}
            {loadError ? (
                <Box
                    sx={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: 3,
                    }}
                >
                    <Paper elevation={2} sx={{ p: 3, maxWidth: 480, borderLeft: '4px solid #F44336' }}>
                        <Typography variant="h6" color="error" gutterBottom>
                            Failed to load Venice GTFS data
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                            {loadError}
                        </Typography>
                    </Paper>
                </Box>
            ) : !dataLoaded ? (
                <Box
                    sx={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        p: 3,
                    }}
                >
                    <Paper
                        elevation={3}
                        sx={{
                            p: 4,
                            textAlign: 'center',
                            maxWidth: 360,
                            borderRadius: 3,
                        }}
                    >
                        <CircularProgress size={44} thickness={4} sx={{ color: 'primary.main', mb: 2 }} />
                        <Typography variant="h6" color="primary.dark" gutterBottom>
                            Loading Venice ACTV network…
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Downloading &amp; parsing the GTFS timetable locally in WebAssembly
                        </Typography>
                    </Paper>
                </Box>
            ) : tab === 0 ? (
                <Navigator />
            ) : (
                <Simulation />
            )}
        </Box>
    );
}
