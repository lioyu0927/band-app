const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');

const CSP_HEADER = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://unpkg.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "font-src 'self' https://cdn.jsdelivr.net data:",
    "img-src 'self' data: blob: https://*.mzstatic.com https://*.apple.com",
    "media-src 'self' https://*.itunes.apple.com https://*.apple.com",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://itunes.apple.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'"
].join('; ');

app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', CSP_HEADER);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
});

// 공개 클라이언트 정적 파일만 허용 (서버 코드, SQL, package.json 등 노출 차단)
const PUBLIC_FILES = new Set(['/app.js', '/style.css', '/supabase-config.js']);
app.get(Array.from(PUBLIC_FILES), (req, res) => {
    const fileName = path.basename(req.path);
    res.sendFile(path.join(__dirname, fileName));
});

// 민감 파일 및 알 수 없는 확장자 요청 차단
app.use((req, res, next) => {
    if (/\.[a-zA-Z0-9]{1,8}$/.test(req.path) && req.path !== '/index.html') {
        return res.status(404).type('text/plain').send('Not Found');
    }
    next();
});

// SPA 라우트 대응
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`========================================`);
    console.log(`  합주실 대시보드 서버가 시작되었습니다!`);
    console.log(`  접속 주소: http://localhost:${PORT}`);
    console.log(`========================================`);
});
