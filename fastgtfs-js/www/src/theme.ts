import { createTheme } from '@mui/material/styles';

// Palette matched directly to Orari Autobus ACTV Android app (res/values/color.xml)
const theme = createTheme({
    palette: {
        primary: {
            main: '#2196F3',
            dark: '#1976D2',
            light: '#62B8FD',
            contrastText: '#FFFFFF',
        },
        secondary: {
            main: '#FF5722',
            dark: '#E64A19',
            light: '#FF8A65',
            contrastText: '#FFFFFF',
        },
        background: {
            default: '#F5F7FA',
            paper: '#FFFFFF',
        },
        text: {
            primary: '#1E293B',
            secondary: '#64748B',
        },
    },
    typography: {
        fontFamily: "'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        h6: {
            fontWeight: 600,
            letterSpacing: '-0.01em',
        },
        button: {
            textTransform: 'none',
            fontWeight: 500,
        },
    },
    shape: {
        borderRadius: 10,
    },
    components: {
        MuiCard: {
            styleOverrides: {
                root: {
                    borderRadius: 12,
                },
            },
        },
        MuiChip: {
            styleOverrides: {
                root: {
                    fontWeight: 500,
                },
            },
        },
    },
});

export default theme;
