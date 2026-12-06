// Same-origin Naver Local Search API proxy (Vercel Serverless + Express server.js)
// Requires Vercel env vars: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET (Naver Developers > 검색 > 지역 API)

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 150;
const searchCache = new Map();

const stripHtml = (raw) => String(raw || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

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
    res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300');

    if (req.method && req.method !== 'GET') {
        res.statusCode = 405;
        return res.end(JSON.stringify({ error: 'Method Not Allowed', results: [] }));
    }

    let rawQuery = '';
    try {
        if (req.query && typeof req.query === 'object') {
            rawQuery = String(req.query.query || req.query.q || '');
        } else if (req.url) {
            const parsed = new URL(req.url, 'http://localhost');
            rawQuery = parsed.searchParams.get('query') || parsed.searchParams.get('q') || '';
        }
    } catch {}

    const query = rawQuery.trim().slice(0, 60);
    if (!query) {
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: [], configured: Boolean(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET) }));
    }

    const clientId = (process.env.NAVER_CLIENT_ID || '').trim();
    const clientSecret = (process.env.NAVER_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
        res.statusCode = 200;
        return res.end(JSON.stringify({
            results: [],
            configured: false,
            error: '네이버 검색 API 키(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)가 아직 설정되지 않았습니다.'
        }));
    }

    const cacheKey = query.toLowerCase();
    const cached = getCached(cacheKey);
    if (cached) {
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: cached, configured: true, source: 'cache' }));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
        const url = `https://openapi.naver.com/v1/search/local.json?query=${encodeURIComponent(query)}&display=5&start=1&sort=random`;
        const response = await fetch(url, {
            signal: controller.signal,
            headers: {
                'X-Naver-Client-Id': clientId,
                'X-Naver-Client-Secret': clientSecret,
                'Accept': 'application/json'
            }
        });
        const text = await response.text();
        if (!response.ok) {
            res.statusCode = 502;
            return res.end(JSON.stringify({
                results: [],
                configured: true,
                error: `네이버 검색 API 응답 오류 (HTTP ${response.status})`
            }));
        }
        const json = JSON.parse(text);
        const items = Array.isArray(json?.items) ? json.items : [];
        const results = items.map((item, idx) => {
            const name = stripHtml(item.title).slice(0, 60);
            const roadAddress = stripHtml(item.roadAddress).slice(0, 100);
            const address = stripHtml(item.address).slice(0, 100);
            const displayAddr = roadAddress || address;
            const searchTarget = displayAddr ? `${name} ${displayAddr.split(' ').slice(0, 2).join(' ')}` : name;
            return {
                id: `naver-${idx}-${item.mapx || ''}-${item.mapy || ''}`,
                name,
                category: stripHtml(item.category).slice(0, 40),
                address,
                roadAddress,
                mapUrl: `https://map.naver.com/p/search/${encodeURIComponent(searchTarget)}`
            };
        }).filter(r => r.name);

        setCached(cacheKey, results);
        res.statusCode = 200;
        return res.end(JSON.stringify({ results, configured: true, source: 'naver-local' }));
    } catch {
        res.statusCode = 502;
        return res.end(JSON.stringify({
            results: [],
            configured: true,
            error: '네이버 장소 검색에 일시적으로 연결할 수 없습니다.'
        }));
    } finally {
        clearTimeout(timer);
    }
};
