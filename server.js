const express = require('express');
const path = require('path');
const fs = require('fs');
const songSearchHandler = require('./api/songs/search.js');
const studioSearchHandler = require('./api/studios/search.js');

const app = express();
const PORT = process.env.PORT || 3000;
const DIST_DIR = path.join(__dirname, 'dist');

app.disable('x-powered-by');

// Vite 프로덕션 번들 전용 엄격 CSP (unsafe-eval 및 외부 스크립트 CDN 완전 제거)
const CSP_HEADER = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "font-src 'self' https://cdn.jsdelivr.net data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https://*.itunes.apple.com https://*.apple.com https://*.dzcdn.net",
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
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()');
    next();
});

// 동일 출처 음악 검색 & 네이버 장소 검색 프록시 API
app.get('/api/songs/search', songSearchHandler);
app.get('/api/studios/search', studioSearchHandler);

// 빌드된 정적 애셋(dist/)만 서빙 (서버 코드, SQL, package.json 등 프로젝트 루트 파일 노출 차단)
app.use(express.static(DIST_DIR, {
    dotfiles: 'ignore',
    index: false,
    maxAge: '1d'
}));

// 존재하지 않는 정적 파일 확장자 요청 차단 (404)
app.use((req, res, next) => {
    if (/\.[a-zA-Z0-9]{1,8}$/.test(req.path) && req.path !== '/index.html') {
        return res.status(404).type('text/plain').send('Not Found');
    }
    next();
});

// SPA 라우트 대응
app.get('*', (req, res) => {
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
        return res.status(503).type('text/plain').send('Build required: run npm run build first.');
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexPath);
});

app.listen(PORT, () => {
    console.log(`========================================`);
    console.log(`  SYNC ON 서버가 시작되었습니다!`);
    console.log(`  접속 주소: http://localhost:${PORT}`);
    console.log(`========================================`);
});
