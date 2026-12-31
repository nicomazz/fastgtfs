import React from 'react';
import ReactDOM from 'react-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import './App.css';
import theme from './theme';
import MainScreen from './main_screen';

ReactDOM.render(
    <ThemeProvider theme={theme}>
        <CssBaseline />
        <MainScreen />
    </ThemeProvider>,
    document.getElementById('root')
);
