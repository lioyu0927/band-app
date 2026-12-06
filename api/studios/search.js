// Same-origin Studio Local Search API proxy (Vercel Serverless + Express server.js)
// Primary: Kakao Local Keyword Search API (env: KAKAO_REST_API_KEY)
// Fallback: Naver Local Search API (env: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET)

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

const toHttpsUrl = (raw) => {
    const value = String(raw || '').trim();
    if (!value) return '';
    return value.replace(/^http:\/\//i, 'https://');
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

async function searchKakao(query, kakaoKey, signal, coords = null) {
    let url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=8`;
    if (coords) {
        url += `&x=${encodeURIComponent(coords.x)}&y=${encodeURIComponent(coords.y)}&sort=distance`;
    }
    const response = await fetch(url, {
        signal,
        headers: {
            'Authorization': `KakaoAK ${kakaoKey}`,
            'Accept': 'application/json'
        }
    });
    const text = await response.text();
    if (!response.ok) {
        return { ok: false, status: response.status, results: [] };
    }
    const json = JSON.parse(text);
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    const results = docs.map((doc) => {
        const name = String(doc.place_name || '').trim().slice(0, 60);
        const roadAddress = String(doc.road_address_name || '').trim().slice(0, 100);
        const address = String(doc.address_name || '').trim().slice(0, 100);
        const categoryRaw = String(doc.category_name || '').trim();
        const category = (categoryRaw.split('>').pop() || categoryRaw).trim().slice(0, 40);
        const mapUrl = toHttpsUrl(doc.place_url) || `https://map.kakao.com/?q=${encodeURIComponent(name)}`;
        const distNum = Number(doc.distance);
        return {
            id: `kakao-${doc.id || name}`,
            name,
            category,
            address,
            roadAddress,
            phone: String(doc.phone || '').trim().slice(0, 30),
            distance: Number.isFinite(distNum) && distNum > 0 ? Math.round(distNum) : null,
            mapUrl
        };
    }).filter((r) => r.name);
    return { ok: true, status: 200, results, source: 'kakao-local' };
}

async function searchNaver(query, clientId, clientSecret, signal) {
    const url = `https://openapi.naver.com/v1/search/local.json?query=${encodeURIComponent(query)}&display=5&start=1&sort=random`;
    const response = await fetch(url, {
        signal,
        headers: {
            'X-Naver-Client-Id': clientId,
            'X-Naver-Client-Secret': clientSecret,
            'Accept': 'application/json'
        }
    });
    const text = await response.text();
    if (!response.ok) {
        return { ok: false, status: response.status, results: [] };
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
            phone: '',
            mapUrl: `https://map.naver.com/p/search/${encodeURIComponent(searchTarget)}`
        };
    }).filter((r) => r.name);
    return { ok: true, status: 200, results, source: 'naver-local' };
}

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method && req.method !== 'GET') {
        res.statusCode = 405;
        return res.end(JSON.stringify({ error: 'Method Not Allowed', results: [] }));
    }

    let rawQuery = '';
    let rawX = '';
    let rawY = '';
    try {
        if (req.query && typeof req.query === 'object') {
            rawQuery = String(req.query.query || req.query.q || '');
            rawX = String(req.query.x || '');
            rawY = String(req.query.y || '');
        } else if (req.url) {
            const parsed = new URL(req.url, 'http://localhost');
            rawQuery = parsed.searchParams.get('query') || parsed.searchParams.get('q') || '';
            rawX = parsed.searchParams.get('x') || '';
            rawY = parsed.searchParams.get('y') || '';
        }
    } catch {}

    const numX = Number(rawX);
    const numY = Number(rawY);
    const coords = (rawX && rawY && Number.isFinite(numX) && Number.isFinite(numY) && Math.abs(numX) <= 180 && Math.abs(numY) <= 90)
        ? { x: numX, y: numY }
        : null;

    const kakaoKey = (process.env.KAKAO_REST_API_KEY || '').trim();
    const naverClientId = (process.env.NAVER_CLIENT_ID || '').trim();
    const naverClientSecret = (process.env.NAVER_CLIENT_SECRET || '').trim();
    const hasKakao = Boolean(kakaoKey);
    const hasNaver = Boolean(naverClientId && naverClientSecret);
    const configured = hasKakao || hasNaver;

    const query = rawQuery.trim().slice(0, 60);
    if (!query) {
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: [], configured }));
    }

    if (!configured) {
        res.statusCode = 200;
        return res.end(JSON.stringify({
            results: [],
            configured: false,
            error: '지도 검색 API 키(KAKAO_REST_API_KEY)가 아직 설정되지 않았습니다.'
        }));
    }

    const coordTag = coords ? `@${coords.x.toFixed(3)},${coords.y.toFixed(3)}` : '';
    const cacheKey = `${hasKakao ? 'kakao' : 'naver'}:${query.toLowerCase()}${coordTag}`;
    const cached = getCached(cacheKey);
    if (cached) {
        res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300');
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: cached, configured: true, source: 'cache' }));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
        let result = null;
        if (hasKakao) {
            try {
                result = await searchKakao(query, kakaoKey, controller.signal, coords);
            } catch {
                result = { ok: false, status: 502, results: [] };
            }
            if ((!result || !result.ok) && hasNaver) {
                result = await searchNaver(query, naverClientId, naverClientSecret, controller.signal);
            }
        } else {
            result = await searchNaver(query, naverClientId, naverClientSecret, controller.signal);
        }

        if (!result || !result.ok) {
            res.statusCode = 502;
            return res.end(JSON.stringify({
                results: [],
                configured: true,
                error: `장소 검색 API 응답 오류 (HTTP ${result?.status || 502})`
            }));
        }

        if (result.results.length > 0) {
            setCached(cacheKey, result.results);
            res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=300');
        }
        res.statusCode = 200;
        return res.end(JSON.stringify({ results: result.results, configured: true, source: result.source }));
    } catch {
        res.statusCode = 502;
        return res.end(JSON.stringify({
            results: [],
            configured: true,
            error: '장소 검색에 일시적으로 연결할 수 없습니다.'
        }));
    } finally {
        clearTimeout(timer);
    }
};
