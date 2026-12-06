// Same-origin music search API (works on both Vercel Serverless Functions and Express server.js)
// Solves browser CORS / Apple 403 rate-limit / mobile in-app browser issues via 3-tier fallback + cache

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const searchCache = new Map();

const sanitizeHttps = (raw) => {
    const str = String(raw || '').trim();
    if (!str || str.length > 2048) return '';
    try {
        const u = new URL(str);
        return u.protocol === 'https:' ? u.href : '';
    } catch {
        return '';
    }
};

const fetchWithTimeout = async (url, timeoutMs = 6000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            headers: {
                'Accept': 'application/json, text/javascript;q=0.9, */*;q=0.8',
                'User-Agent': 'BandScheduleDashboard/2.0 (+https://vercel.app)'
            }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        return JSON.parse(text);
    } finally {
        clearTimeout(timer);
    }
};

const searchItunes = async (term, limit, extraParams = '') => {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&lang=ko_kr&limit=${limit}${extraParams}`;
    const json = await fetchWithTimeout(url, 6000);
    const rows = Array.isArray(json?.results) ? json.results : [];
    return rows.map((item, idx) => ({
        trackId: String(item.trackId || `it-${Date.now()}-${idx}`),
        title: String(item.trackName || '').slice(0, 100),
        artist: String(item.artistName || '').slice(0, 100),
        album: String(item.collectionName || '').slice(0, 100),
        artworkUrl: sanitizeHttps(item.artworkUrl100 ? item.artworkUrl100.replace('100x100', '300x300') : ''),
        previewUrl: sanitizeHttps(item.previewUrl || ''),
        trackViewUrl: sanitizeHttps(item.trackViewUrl || '')
    })).filter(r => r.title && r.artist);
};

const searchDeezer = async (term, limit) => {
    const url = `https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=${limit}`;
    const json = await fetchWithTimeout(url, 6000);
    const rows = Array.isArray(json?.data) ? json.data : [];
    return rows.map((item, idx) => ({
        trackId: String(item.id || `dz-${Date.now()}-${idx}`),
        title: String(item.title || '').slice(0, 100),
        artist: String(item.artist?.name || '').slice(0, 100),
        album: String(item.album?.title || '').slice(0, 100),
        artworkUrl: sanitizeHttps(item.album?.cover_medium || item.album?.cover || ''),
        previewUrl: sanitizeHttps(item.preview || ''),
        trackViewUrl: sanitizeHttps(item.link || '')
    })).filter(r => r.title && r.artist);
};

const getCached = (key) => {
    const hit = searchCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.ts > CACHE_TTL_MS) {
        searchCache.delete(key);
        return null;
    }
    return hit.results;
};

const setCached = (key, results) => {
    if (searchCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = searchCache.keys().next().value;
        if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(key, { ts: Date.now(), results });
};

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method && req.method !== 'GET') {
        res.statusCode = 405;
        return res.end(JSON.stringify({ error: 'Method Not Allowed', results: [] }));
    }

    let rawTerm = '';
    let rawLimit = 10;
    try {
        if (req.query && typeof req.query === 'object') {
            rawTerm = String(req.query.term || '');
            rawLimit = Number(req.query.limit) || 10;
        } else if (req.url) {
            const parsed = new URL(req.url, 'http://localhost');
            rawTerm = parsed.searchParams.get('term') || '';
            rawLimit = Number(parsed.searchParams.get('limit')) || 10;
        }
    } catch {}

    const term = rawTerm.trim().slice(0, 80);
    const limit = Math.min(20, Math.max(1, Math.floor(rawLimit)));

    if (!term) {
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: [], source: 'empty' }));
    }

    const cacheKey = `${term.toLowerCase()}::${limit}`;
    const cached = getCached(cacheKey);
    if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300');
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: cached, source: 'cache' }));
    }

    let results = [];
    let source = 'none';
    let lastError = null;

    // 1) iTunes US (Korean localized)
    try {
        results = await searchItunes(term, limit, '');
        if (results.length > 0) source = 'itunes-us';
    } catch (e) {
        lastError = e;
    }

    // 2) iTunes JP fallback (when US has 0 results or failed)
    if (results.length === 0) {
        try {
            results = await searchItunes(term, limit, '&country=JP');
            if (results.length > 0) source = 'itunes-jp';
        } catch (e) {
            lastError = e;
        }
    }

    // 3) Deezer public search fallback (resilient against Apple 403/429 rate limits)
    if (results.length === 0) {
        try {
            results = await searchDeezer(term, limit);
            if (results.length > 0) source = 'deezer';
        } catch (e) {
            lastError = e;
        }
    }

    if (results.length > 0) {
        setCached(cacheKey, results);
        res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300');
        res.statusCode = 200;
        return res.end(JSON.stringify({ results, source }));
    }

    if (lastError) {
        res.statusCode = 502;
        return res.end(JSON.stringify({ results: [], error: '음악 검색 서버에 일시적으로 연결할 수 없습니다.' }));
    }

    res.statusCode = 200;
    return res.end(JSON.stringify({ results: [], source: 'empty' }));
};
