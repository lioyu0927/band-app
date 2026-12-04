import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { ErrorBoundary } from './components/Common.jsx';
import { App } from './App.jsx';

// 모바일 두 손가락 핀치 확대 차단 (iOS Safari 및 모바일 웹뷰 포함)
if (typeof document !== 'undefined') {
    const preventPinch = (e) => e.preventDefault();
    document.addEventListener('gesturestart', preventPinch, { passive: false });
    document.addEventListener('gesturechange', preventPinch, { passive: false });
    document.addEventListener('gestureend', preventPinch, { passive: false });
    document.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
}

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <ErrorBoundary>
            <App />
        </ErrorBoundary>
    </React.StrictMode>
);
