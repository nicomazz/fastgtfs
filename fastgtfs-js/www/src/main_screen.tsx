import React, { useEffect, useState } from 'react';
import * as wasm from 'fastgtfs-js';
import { AppBar, Box, Tab, Tabs } from '@mui/material';
import Simulation from './simulation';
import Navigator from './navigator';

export default function MainScreen() {
    const [dataLoaded, setDataLoaded] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [value, setValue] = useState(1);

    useEffect(() => {
        let cancelled = false;
        async function downloadDataAndParse() {
            try {
                const fileUrl = new URL('gtfs_serialized.zip', window.location.href).toString();
                console.log('Downloading and parsing GTFS data from', fileUrl);
                await wasm.download_and_parse(fileUrl);
                if (!cancelled) {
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

    const handleChange = (event: React.SyntheticEvent, newValue: number) => {
        setValue(newValue);
    };

    return (
        <Box
            sx={{
                bgcolor: 'background.paper',
                display: 'flex',
                flexDirection: 'column',
                flexGrow: 1,
                width: '100%',
                height: '100%',
            }}
        >
            <AppBar position="static" sx={{ zIndex: (theme) => theme.zIndex.drawer + 1 }}>
                <Tabs
                    value={value}
                    onChange={handleChange}
                    indicatorColor="secondary"
                    textColor="inherit"
                    variant="fullWidth"
                    aria-label="full width tabs example"
                >
                    <Tab label="Simulation" />
                    <Tab label="Navigator" />
                </Tabs>
            </AppBar>
            {loadError
                ? `Failed to load Wasm data: ${loadError}`
                : !dataLoaded
                ? 'Loading Wasm data...'
                : value == 0
                ? <Simulation />
                : <Navigator />}
        </Box>
    );
}
