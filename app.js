const { useState, useEffect, useRef, useMemo, useCallback } = React;

// --- 0. Supabase Client (미설정 시 자동으로 localStorage 모드로 동작) ---
const supabaseClient = (() => {
    try {
        const cfg = window.SUPABASE_CONFIG;
        const url = cfg && typeof cfg.url === 'string' ? cfg.url.trim() : '';
        const anonKey = cfg && typeof cfg.anonKey === 'string' ? cfg.anonKey.trim() : '';
        if (window.supabase && /^https?:\/\//i.test(url) && anonKey) {
            return window.supabase.createClient(url, anonKey);
        }
    } catch (e) {
        console.warn('Supabase 초기화 건너뜀 (로컬 모드 사용):', e);
    }
    return null;
})();

const normalizeCoordSlots = (rawSlots) => {
    if (!rawSlots || typeof rawSlots !== 'object' || Array.isArray(rawSlots)) return {};
    const keys = Object.keys(rawSlots);
    if (keys.length === 0 || keys.some(k => /^\d{4}-\d{2}-\d{2}$/.test(k))) return rawSlots;
    const migrated = {};
    Object.entries(rawSlots).forEach(([k, members], i) => {
        const offset = (parseInt(k.split('-')[0], 10) || i) % 7 + 1;
        const dk = getDateOffsetStr(offset);
        const merged = new Set([...(migrated[dk] || []), ...(Array.isArray(members) ? members : [])]);
        migrated[dk] = Array.from(merged);
    });
    return migrated;
};

// --- 0.5. Security Utilities (URL/Color Sanitization, Salted SHA-256, Rate Limiter) ---
const security = (() => {
    const ADMIN_SALT = 'band-admin-v1::9f4c2e7a';
    const ADMIN_PASSCODE_HASH = 'e0c31d0b20785d1771947ab147f7750d52cf9314894aae5abe51cb3dfd8a46e3';
    const rateBuckets = {};

    const clampText = (raw, maxLen = 200) => {
        const str = String(raw ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
        return str.length > maxLen ? str.slice(0, maxLen) : str;
    };

    const sanitizeHttpsUrl = (raw) => {
        const str = String(raw ?? '').trim();
        if (!str || str.length > 2048) return '';
        try {
            const parsed = new URL(str);
            if (parsed.protocol !== 'https:') return '';
            return parsed.href;
        } catch (e) {
            return '';
        }
    };

    const sanitizeHexColor = (raw, fallback = '#6366f1') => {
        const str = String(raw ?? '').trim();
        return /^#[0-9a-fA-F]{6}$/.test(str) ? str : fallback;
    };

    const timingSafeEqual = (a, b) => {
        if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
        let diff = 0;
        for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
        return diff === 0;
    };

    const sha256Hex = async (text) => {
        const str = String(text ?? '');
        if (window.crypto && window.crypto.subtle) {
            const bytes = new TextEncoder().encode(str);
            const buf = await window.crypto.subtle.digest('SHA-256', bytes);
            return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
        }
        // Fallback non-secure context hash (only if WebCrypto unavailable)
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < str.length; i++) {
            const ch = str.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 2654435761);
            h2 = Math.imul(h2 ^ ch, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
    };

    const createSalt = () => {
        if (window.crypto && window.crypto.getRandomValues) {
            const arr = new Uint8Array(12);
            window.crypto.getRandomValues(arr);
            return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
        }
        return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
    };

    const allowRate = (key, maxCount, windowMs) => {
        const now = Date.now();
        const prev = (rateBuckets[key] || []).filter(ts => now - ts < windowMs);
        if (prev.length >= maxCount) {
            rateBuckets[key] = prev;
            return false;
        }
        rateBuckets[key] = [...prev, now];
        return true;
    };

    const verifyAdminPasscode = async (input) => {
        if (!input || typeof input !== 'string') return false;
        const hash = await sha256Hex(ADMIN_SALT + input);
        return timingSafeEqual(hash, ADMIN_PASSCODE_HASH);
    };

    const hashGuestPassword = async (password, salt) => {
        return sha256Hex(`guest-v1::${salt}::${password}`);
    };

    return {
        clampText,
        sanitizeHttpsUrl,
        sanitizeHexColor,
        timingSafeEqual,
        sha256Hex,
        createSalt,
        allowRate,
        verifyAdminPasscode,
        hashGuestPassword
    };
})();

const dbMappers = {
    toServer: (row) => ({
        id: String(row.id || ''),
        code: String(row.code || '').toUpperCase(),
        name: security.clampText(row.name, 40),
        createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
    }),
    fromServer: (s) => ({
        id: String(s.id),
        code: String(s.code || '').toUpperCase(),
        name: security.clampText(s.name, 40)
    }),
    toReservation: (row) => ({
        id: row.id,
        date: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : getDateOffsetStr(0),
        time: security.clampText(row.time || '', 30),
        title: security.clampText(row.title, 80),
        name: security.clampText(row.name, 30),
        color: security.sanitizeHexColor(row.color, '#6366f1')
    }),
    fromReservation: (r, serverId = 'default') => ({
        id: String(r.id),
        server_id: String(serverId),
        date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : getDateOffsetStr(0),
        time: security.clampText(r.time || '', 30),
        day: 0,
        start_idx: 0,
        end_idx: 0,
        title: security.clampText(r.title, 80),
        name: security.clampText(r.name, 30),
        color: security.sanitizeHexColor(r.color, '#6366f1')
    }),
    toSong: (row) => ({
        id: row.id,
        title: security.clampText(row.title, 100),
        artist: security.clampText(row.artist, 100),
        album: security.clampText(row.album || '', 100),
        artworkUrl: security.sanitizeHttpsUrl(row.artwork_url || ''),
        previewUrl: security.sanitizeHttpsUrl(row.preview_url || ''),
        trackViewUrl: security.sanitizeHttpsUrl(row.track_view_url || ''),
        recommendedBy: security.clampText(row.recommended_by || '익명', 30),
        memo: security.clampText(row.memo || '', 200),
        likes: Math.max(0, Number(row.likes) || 0),
        createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
    }),
    fromSong: (s, serverId = 'default') => ({
        id: String(s.id),
        server_id: String(serverId),
        title: security.clampText(s.title, 100),
        artist: security.clampText(s.artist, 100),
        album: security.clampText(s.album || '', 100),
        artwork_url: security.sanitizeHttpsUrl(s.artworkUrl || ''),
        preview_url: security.sanitizeHttpsUrl(s.previewUrl || ''),
        track_view_url: security.sanitizeHttpsUrl(s.trackViewUrl || ''),
        recommended_by: security.clampText(s.recommendedBy || '익명', 30),
        memo: security.clampText(s.memo || '', 200),
        likes: Math.max(0, Number(s.likes) || 0)
    }),
    toNotice: (row) => ({
        id: row.id,
        title: security.clampText(row.title, 100),
        content: security.clampText(row.content, 3000),
        comments: Array.isArray(row.comments) ? row.comments.map(c => ({
            name: security.clampText(c?.name || '익명', 30),
            text: security.clampText(c?.text || '', 500),
            time: Number(c?.time) || Date.now()
        })) : []
    }),
    fromNotice: (n, serverId = 'default') => ({
        id: String(n.id),
        server_id: String(serverId),
        title: security.clampText(n.title, 100),
        content: security.clampText(n.content, 3000),
        comments: Array.isArray(n.comments) ? n.comments : []
    }),
    toCoordination: (row) => ({
        id: row.id,
        name: security.clampText(row.name, 40),
        members: Array.isArray(row.members) ? row.members.map(m => ({
            name: security.clampText(m?.name || '', 24),
            color: security.sanitizeHexColor(m?.color, '#6366f1')
        })) : [],
        slots: normalizeCoordSlots(row.slots)
    }),
    fromCoordination: (c, serverId = 'default') => ({
        id: String(c.id),
        server_id: String(serverId),
        name: security.clampText(c.name, 40),
        members: c.members || [],
        slots: c.slots || {}
    }),
    toMessagesMap: (rows) => {
        const map = {};
        (rows || []).forEach(row => {
            if (!map[row.room_id]) map[row.room_id] = [];
            map[row.room_id].push({
                id: row.id,
                sender: security.clampText(row.sender, 30),
                text: security.clampText(row.text, 500),
                time: Number(row.time) || Date.now()
            });
        });
        return map;
    }
};

const isDbSetupError = (err) => Boolean(err && (
    err.code === '42501' ||
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205'
));

// --- 1. Constants & Styles ---
const THEME_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#06b6d4', '#f97316', '#84cc16'];
const CALENDAR_DAYS = ['일', '월', '화', '수', '목', '금', '토'];

const formatDateKey = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const getDateOffsetStr = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return formatDateKey(d);
};

const STYLES = {
    card: "apple-glass rounded-[1.75rem] overflow-hidden transition-all duration-300",
    input: "w-full bg-white/[0.06] border border-white/[0.12] rounded-xl px-4 py-3 text-sm font-normal text-[#F5F5F7] focus:border-[#30D158]/80 focus:bg-white/[0.08] outline-none transition-all placeholder:text-[#7A7A80] min-h-[44px]",
    buttonPrimary: "bg-[#F5F5F7] text-black rounded-full text-sm font-medium shadow-lg shadow-black/25 hover:bg-white transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]",
    buttonSecondary: "bg-white/[0.08] text-[#F5F5F7] border border-white/[0.12] rounded-full text-sm font-medium hover:bg-white/[0.14] transition-all active:scale-[0.98] min-h-[44px]",
    sectionTitle: "apple-section-title",
    label: "block text-xs font-medium text-[#A1A1A6] tracking-tight mb-1.5 ml-0.5"
};

const SAMPLE_RESERVATIONS = [
    { id: 'sample-res-1', date: getDateOffsetStr(1), time: '19:00 ~ 21:00', title: '[예시] 밴드 정기 합주', name: '김뮤직', color: '#6366f1' }
];

const SAMPLE_SONGS = [
    {
        id: 'sample-song-1',
        title: '한 페이지가 될 수 있게',
        artist: 'DAY6',
        album: 'The Book of Us : Gravity',
        artworkUrl: '',
        previewUrl: '',
        trackViewUrl: '',
        recommendedBy: '김기타',
        memo: '다같이 신나게 시작하기 좋은 오프닝 곡!',
        likes: 4,
        createdAt: Date.now() - 300000
    },
    {
        id: 'sample-song-2',
        title: '주저하는 연인들을 위해',
        artist: '잔나비',
        album: '전설',
        artworkUrl: '',
        previewUrl: '',
        trackViewUrl: '',
        recommendedBy: '박드럼',
        memo: '건반이랑 보컬 호흡 맞추기 좋을 것 같아요.',
        likes: 2,
        createdAt: Date.now() - 200000
    },
    {
        id: 'sample-song-3',
        title: 'NO PAIN',
        artist: '실리카겔',
        album: 'NO PAIN',
        artworkUrl: '',
        previewUrl: '',
        trackViewUrl: '',
        recommendedBy: '이베이스',
        memo: '기타 리프가 멋져서 꼭 한 번 합주해보고 싶어요!',
        likes: 1,
        createdAt: Date.now() - 100000
    }
];

const SAMPLE_COORDINATIONS = [
    {
        id: 'sample-coord-1',
        name: '예시: 밴드 1기',
        members: [
            { name: '김기타', color: '#6366f1' },
            { name: '박드럼', color: '#10b981' },
            { name: '이베이스', color: '#f59e0b' }
        ],
        slots: {
            [getDateOffsetStr(2)]: ['김기타', '박드럼'],
            [getDateOffsetStr(3)]: ['김기타', '박드럼', '이베이스'],
            [getDateOffsetStr(5)]: ['김기타', '이베이스']
        }
    }
];

// --- 2. Utilities ---
const helpers = {
    getRandomColor: () => THEME_COLORS[Math.floor(Math.random() * THEME_COLORS.length)],
    getColorForKey: (key) => {
        const str = String(key ?? '');
        let hash = 0;
        for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
        return THEME_COLORS[Math.abs(hash) % THEME_COLORS.length];
    },
    generateId: () => `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    formatDateKey,
    getDateOffsetStr,
    isDateKey: (str) => /^\d{4}-\d{2}-\d{2}$/.test(String(str || '')),
    formatKoreanDate: (dateKey) => {
        if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '';
        const [y, m, d] = dateKey.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        return `${y}년 ${m}월 ${d}일 (${CALENDAR_DAYS[dt.getDay()]})`;
    },
    getMonthCells: (year, month) => {
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = [];
        for (let i = 0; i < firstDay; i++) cells.push(null);
        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            cells.push({ day, dateKey });
        }
        return cells;
    },
    getRecommendedDates: (coordinations) => {
        const dateStats = {};
        (coordinations || []).forEach(group => {
            const slots = group.slots || {};
            Object.entries(slots).forEach(([key, members]) => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(members) || members.length === 0) return;
                if (!dateStats[key]) dateStats[key] = { count: 0, teams: [] };
                dateStats[key].count += members.length;
                dateStats[key].teams.push({ teamName: group.name, members });
            });
        });
        let maxCount = 0;
        Object.values(dateStats).forEach(s => { if (s.count > maxCount) maxCount = s.count; });
        const topDates = maxCount > 0
            ? Object.keys(dateStats).filter(k => dateStats[k].count === maxCount).sort()
            : [];
        return { maxCount, dateStats, topDates };
    },
    formatAudioTime: (sec) => {
        if (!Number.isFinite(sec) || sec < 0) return '0:00';
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${m}:${String(s).padStart(2, '0')}`;
    },
    searchSongsItunes: async (term, limit = 10) => {
        const q = (term || '').trim();
        if (!q) return [];
        const fetchStore = async (extraParams = '') => {
            const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&lang=ko_kr&limit=${limit}${extraParams}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error('음악 검색 응답 오류');
            const json = await res.json();
            return Array.isArray(json.results) ? json.results : [];
        };
        let rows = await fetchStore();
        if (rows.length === 0) {
            rows = await fetchStore('&country=JP');
        }
        return rows.map(item => ({
            trackId: String(item.trackId || helpers.generateId()),
            title: item.trackName || '',
            artist: item.artistName || '',
            album: item.collectionName || '',
            artworkUrl: item.artworkUrl100 ? item.artworkUrl100.replace('100x100', '300x300') : '',
            previewUrl: item.previewUrl || '',
            trackViewUrl: item.trackViewUrl || ''
        }));
    },
    parseRouteFromPath: (pathname, chatRooms) => {
        const clean = (pathname || '/').replace(/\/+$/, '') || '/';
        if (clean === '/timeline') return { view: 'timeline', activeChatId: null };
        if (clean === '/coordinate') return { view: 'coordinate', activeChatId: null };
        if (clean === '/notices') return { view: 'notices', activeChatId: null };
        if (clean === '/songs' || clean === '/marketplace') return { view: 'songs', activeChatId: null };
        if (clean === '/chat') return { view: 'chat_list', activeChatId: null };
        if (clean.startsWith('/chat/')) {
            const rawId = clean.slice('/chat/'.length);
            const matched = chatRooms.find(r => String(r.id) === rawId);
            if (matched) return { view: 'chat_room', activeChatId: matched.id };
            return { view: 'chat_list', activeChatId: null };
        }
        return { view: 'home', activeChatId: null };
    },
    buildPathFromRoute: (view, activeChatId) => {
        if (view === 'timeline') return '/timeline';
        if (view === 'coordinate') return '/coordinate';
        if (view === 'notices') return '/notices';
        if (view === 'songs' || view === 'marketplace') return '/songs';
        if (view === 'chat_list') return '/chat';
        if (view === 'chat_room' && activeChatId != null) return `/chat/${activeChatId}`;
        return '/';
    }
};

const TRAFFIC_STORAGE_KEY = 'band_traffic_logs';

const trafficTracker = (() => {
    let dbDisabled = false;
    const readLocal = () => {
        try {
            const raw = localStorage.getItem(TRAFFIC_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    };
    const writeLocal = (list) => {
        try {
            localStorage.setItem(TRAFFIC_STORAGE_KEY, JSON.stringify(list.slice(0, 400)));
        } catch (e) {}
    };
    return {
        getLocalLogs: readLocal,
        clearLocalLogs: () => {
            writeLocal([]);
            window.dispatchEvent(new CustomEvent('band-traffic-event', { detail: { cleared: true } }));
        },
        track: (eventType, { serverId = '', path = '', actor = 'guest', detail = '' } = {}) => {
            const entry = {
                id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                server_id: String(serverId || ''),
                event_type: String(eventType || 'event'),
                path: String(path || window.location.pathname || '/'),
                actor: String(actor || 'guest'),
                detail: String(detail || ''),
                created_at: new Date().toISOString()
            };
            const next = [entry, ...readLocal()].slice(0, 400);
            writeLocal(next);
            window.dispatchEvent(new CustomEvent('band-traffic-event', { detail: entry }));
            if (supabaseClient && !dbDisabled) {
                supabaseClient.from('traffic_logs').insert([entry]).then(({ error }) => {
                    if (error && isDbSetupError(error)) dbDisabled = true;
                }).catch(() => {});
            }
            return entry;
        }
    };
})();

// --- 3. Custom Hooks ---
const useStorage = (key, initialValue) => {
    const [state, setState] = useState(() => {
        try {
            const saved = localStorage.getItem(key);
            if (saved === null) return initialValue;
            const parsed = JSON.parse(saved);
            if (Array.isArray(initialValue) && !Array.isArray(parsed)) return initialValue;
            if (initialValue && typeof initialValue === 'object' && !Array.isArray(initialValue) && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
                return initialValue;
            }
            return parsed;
        } catch (e) { return initialValue; }
    });
    useEffect(() => {
        try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {}
    }, [key, state]);
    return [state, setState];
};

// --- 4. Atomic UI Components ---
const Icon = React.memo(({ name, className = "w-5 h-5" }) => {
    const containerRef = useRef(null);
    useEffect(() => {
        const el = containerRef.current;
        if (!el || !window.lucide) return;
        const i = document.createElement('i');
        i.setAttribute('data-lucide', name);
        i.className = className;
        el.replaceChildren(i);
        window.lucide.createIcons({ root: el });
    }, [name, className]);
    return <span ref={containerRef} className="inline-flex items-center justify-center shrink-0 pointer-events-none" aria-hidden="true"></span>;
});

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, errorMessage: '' };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, errorMessage: error?.message || '알 수 없는 오류' };
    }
    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex items-center justify-center bg-[#09090b] p-6">
                    <div className="bg-zinc-900 rounded-3xl border border-zinc-800 shadow-xl p-10 max-w-md w-full text-center space-y-4">
                        <h2 className="text-xl font-medium text-zinc-100">화면을 불러오는 중 문제가 발생했습니다</h2>
                        <p className="text-xs font-medium text-zinc-400 break-words">{this.state.errorMessage}</p>
                        <button
                            onClick={() => window.location.reload()}
                            className={`w-full py-3.5 ${STYLES.buttonPrimary}`}
                        >
                            페이지 새로고침
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

const SectionHeader = React.memo(({ title, icon, subtitle }) => (
    <div className="mb-6 md:mb-8">
        <div className="flex items-center space-x-3 mb-1.5">
            <div className="p-2.5 bg-white/[0.07] border border-white/[0.1] rounded-2xl text-[#F5F5F7] shrink-0">
                <Icon name={icon} className="w-5 h-5" />
            </div>
            <h2 className={STYLES.sectionTitle}>{title}</h2>
        </div>
        {subtitle && <p className="text-sm text-[#A1A1A6] font-normal sm:ml-[3.25rem] leading-relaxed">{subtitle}</p>}
    </div>
));

const ModalLayout = ({ title, description, onClose, children, footer }) => {
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        const previousFocus = document.activeElement;
        const container = dialogRef.current;

        const getFocusable = () => {
            if (!container) return [];
            return Array.from(container.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            ));
        };

        const focusTimer = setTimeout(() => {
            if (!container) return;
            if (!container.contains(document.activeElement)) {
                const focusables = getFocusable();
                if (focusables.length > 0) focusables[0].focus();
            }
        }, 10);

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onCloseRef.current();
                return;
            }
            if (e.key === 'Tab') {
                const focusables = getFocusable();
                if (focusables.length === 0) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            clearTimeout(focusTimer);
            window.removeEventListener('keydown', handleKeyDown);
            if (previousFocus && typeof previousFocus.focus === 'function') {
                previousFocus.focus();
            }
        };
    }, []);

    return (
        <div
            onClick={onClose}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
        >
            <div
                ref={dialogRef}
                onClick={e => e.stopPropagation()}
                className="apple-modal-panel rounded-t-[1.75rem] rounded-b-none sm:rounded-[1.75rem] w-full sm:max-w-lg overflow-hidden transform animate-sheet-modal flex flex-col max-h-[90dvh]"
            >
                <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
                    <div className="w-10 h-1 rounded-full bg-white/25"></div>
                </div>
                <div className="px-6 py-5 sm:px-7 sm:py-6 border-b border-white/[0.08] flex justify-between items-start gap-3">
                    <div className="min-w-0">
                        <h3 id="modal-title" className="text-lg sm:text-xl font-medium text-[#F5F5F7] tracking-tight">{title}</h3>
                        {description && <p className="text-xs sm:text-sm text-[#A1A1A6] mt-1 font-normal leading-relaxed">{description}</p>}
                    </div>
                    <button onClick={onClose} className="touch-target p-2 hover:bg-white/10 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0 flex items-center justify-center" aria-label="창 닫기" title="창 닫기 (ESC)">
                        <Icon name="x" className="w-5 h-5" />
                    </button>
                </div>
                <div className="p-6 sm:p-7 space-y-5 overflow-y-auto custom-scrollbar">{children}</div>
                {footer && <div className="px-6 py-4 sm:px-7 sm:py-5 safe-bottom bg-black/25 border-t border-white/[0.08] flex space-x-3">{footer}</div>}
            </div>
        </div>
    );
};

// --- 5. Modal Components ---
const GroupModal = ({ onSave, onClose }) => {
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!name.trim()) { setError('팀 이름을 입력해 주세요.'); return; }
        onSave(name.trim());
    };
    return (
        <ModalLayout title="새로운 팀 추가" description="조율할 밴드나 팀 이름을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>팀 만들기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="group-name-input">팀 이름</label>
                <input
                    id="group-name-input"
                    type="text"
                    className={STYLES.input}
                    placeholder="예: 데이식스 커버팀"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    autoFocus
                />
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const MemberModal = ({ onSave, onClose }) => {
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!name.trim()) { setError('멤버 이름을 입력해 주세요.'); return; }
        onSave(name.trim());
    };
    return (
        <ModalLayout title="멤버 초대" description="일정을 함께 맞출 팀원 이름을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>멤버 추가</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="member-name-input">멤버 이름</label>
                <input
                    id="member-name-input"
                    type="text"
                    className={STYLES.input}
                    placeholder="예: 홍길동 (보컬)"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    autoFocus
                />
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const NoticeModal = ({ onSave, onClose }) => {
    const [form, setForm] = useState({ title: '', content: '' });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!form.title.trim() || !form.content.trim()) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title: form.title.trim(), content: form.content.trim() });
    };
    return (
        <ModalLayout title="새 소식 작성" description="공지사항이나 게시글을 작성하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="notice-title-input">제목</label>
                    <input id="notice-title-input" type="text" className={STYLES.input} placeholder="공지 제목을 입력하세요" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="notice-content-input">내용</label>
                    <textarea id="notice-content-input" className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({...form, content: e.target.value}); if (error) setError(''); }}></textarea>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const EditNoticeModal = ({ notice, onSave, onClose }) => {
    const [form, setForm] = useState({ title: notice.title, content: notice.content });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!form.title.trim() || !form.content.trim()) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title: form.title.trim(), content: form.content.trim() });
    };
    return (
        <ModalLayout title="소식 수정하기" description="게시글 내용을 수정하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>수정 완료</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-title">제목</label>
                    <input id="edit-notice-title" type="text" className={STYLES.input} placeholder="제목" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-content">내용</label>
                    <textarea id="edit-notice-content" className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({...form, content: e.target.value}); if (error) setError(''); }}></textarea>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const CommentModal = ({ onSave, onClose }) => {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!text.trim()) { setError('댓글 내용을 입력해 주세요.'); return; }
        onSave(text.trim());
    };
    return (
        <ModalLayout title="댓글 작성" description="의견을 남겨주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>댓글 달기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="comment-input">댓글 내용</label>
                <textarea id="comment-input" className={`${STYLES.input} h-24 resize-none`} placeholder="댓글 내용..." value={text} onChange={e => { setText(e.target.value); if (error) setError(''); }} autoFocus></textarea>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const ReservationModal = ({ tempData, onSave, onClose }) => {
    const [data, setData] = useState(tempData);
    const [error, setError] = useState('');

    const handleSubmit = () => {
        if (!helpers.isDateKey(data.date) || !data.title.trim() || !data.name.trim()) {
            setError('날짜, 합주 제목, 예약자 이름을 모두 입력해 주세요.');
            return;
        }
        onSave({ ...data, time: (data.time || '').trim(), title: data.title.trim(), name: data.name.trim() });
    };

    return (
        <ModalLayout title="합주 일정 등록" description="캘린더에 기록할 합주 일정을 입력해 주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>일정 저장하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className={STYLES.label} htmlFor="res-date-input">날짜</label>
                        <input id="res-date-input" type="date" className={STYLES.input} value={data.date || ''} onChange={e => { setData({...data, date: e.target.value}); if (error) setError(''); }} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="res-time-input">시간 (선택)</label>
                        <input id="res-time-input" type="text" className={STYLES.input} placeholder="예: 19:00 ~ 21:00" value={data.time || ''} onChange={e => setData({...data, time: e.target.value})} />
                    </div>
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-title-input">합주 제목 / 팀 이름</label>
                    <input id="res-title-input" type="text" className={STYLES.input} placeholder="예: [정기] 밴드 합주" value={data.title} onChange={e => { setData({...data, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-name-input">예약자 이름</label>
                    <input id="res-name-input" type="text" className={STYLES.input} placeholder="예: 김뮤직" value={data.name} onChange={e => { setData({...data, name: e.target.value}); if (error) setError(''); }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }} />
                </div>
                {error && <p role="alert" className="text-xs font-normal text-red-400 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const SongAddModal = ({ onClose, onSave, currentUserName }) => {
    const [mode, setMode] = useState('search'); // 'search' | 'manual'
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [selectedTrack, setSelectedTrack] = useState(null);
    const [manualForm, setManualForm] = useState({ title: '', artist: '' });
    const [recommendedBy, setRecommendedBy] = useState(currentUserName || '');
    const [memo, setMemo] = useState('');
    const [error, setError] = useState('');
    const [previewingId, setPreviewingId] = useState(null);
    const previewAudioRef = useRef(null);
    const searchReqRef = useRef(0);

    useEffect(() => {
        return () => {
            searchReqRef.current++;
            if (previewAudioRef.current) {
                previewAudioRef.current.pause();
                previewAudioRef.current = null;
            }
        };
    }, []);

    const stopPreview = () => {
        if (previewAudioRef.current) {
            previewAudioRef.current.pause();
            previewAudioRef.current = null;
        }
        setPreviewingId(null);
    };

    const toggleResultPreview = (item) => {
        if (!item.previewUrl) return;
        if (previewingId === item.trackId) {
            stopPreview();
            return;
        }
        stopPreview();
        const audio = new Audio(item.previewUrl);
        audio.volume = 0.75;
        audio.onended = () => { if (previewAudioRef.current === audio) setPreviewingId(null); };
        audio.onerror = () => { if (previewAudioRef.current === audio) setPreviewingId(null); };
        previewAudioRef.current = audio;
        setPreviewingId(item.trackId);
        audio.play().catch(() => { if (previewAudioRef.current === audio) setPreviewingId(null); });
    };

    const runSearch = async (termOverride) => {
        const q = (termOverride !== undefined ? termOverride : query).trim();
        if (!q) return;
        const reqId = ++searchReqRef.current;
        setIsSearching(true);
        setSearchError('');
        stopPreview();
        try {
            const list = await helpers.searchSongsItunes(q, 8);
            if (reqId !== searchReqRef.current) return;
            setResults(list);
            if (list.length === 0) setSearchError('검색 결과가 없습니다. 다른 키워드나 "직접 입력"을 이용해 보세요.');
        } catch (e) {
            if (reqId !== searchReqRef.current) return;
            setSearchError('음악 검색 중 오류가 발생했습니다. 네트워크를 확인하거나 직접 입력해 주세요.');
        } finally {
            if (reqId === searchReqRef.current) setIsSearching(false);
        }
    };

    const handleSubmit = () => {
        stopPreview();
        const by = recommendedBy.trim() || '익명 뮤지션';
        if (mode === 'search') {
            if (!selectedTrack) {
                setError('검색 결과에서 추천할 곡을 먼저 선택해 주세요.');
                return;
            }
            onSave({
                title: selectedTrack.title,
                artist: selectedTrack.artist,
                album: selectedTrack.album,
                artworkUrl: selectedTrack.artworkUrl,
                previewUrl: selectedTrack.previewUrl,
                trackViewUrl: selectedTrack.trackViewUrl,
                recommendedBy: by,
                memo: memo.trim()
            });
            return;
        }
        if (!manualForm.title.trim() || !manualForm.artist.trim()) {
            setError('곡 제목과 아티스트를 모두 입력해 주세요.');
            return;
        }
        onSave({
            title: manualForm.title.trim(),
            artist: manualForm.artist.trim(),
            album: '',
            artworkUrl: '',
            previewUrl: '',
            trackViewUrl: '',
            recommendedBy: by,
            memo: memo.trim()
        });
    };

    return (
        <ModalLayout title="하고 싶은 곡 추천하기" description="음악을 검색해 바로 등록하고 함께 들어보세요." onClose={() => { stopPreview(); onClose(); }} footer={
            <>
                <button onClick={() => { stopPreview(); onClose(); }} className="flex-1 py-3 text-sm font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-3 ${STYLES.buttonPrimary}`}>곡 등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="flex p-1 rounded-full bg-white/[0.06] border border-white/[0.08]">
                    <button
                        type="button"
                        onClick={() => { setMode('search'); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'search' ? 'bg-[#F5F5F7] text-black' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'}`}
                    >
                        음악 검색으로 등록
                    </button>
                    <button
                        type="button"
                        onClick={() => { setMode('manual'); stopPreview(); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'manual' ? 'bg-[#F5F5F7] text-black' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'}`}
                    >
                        직접 입력
                    </button>
                </div>

                {mode === 'search' ? (
                    <div className="space-y-3">
                        <div className="flex space-x-2">
                            <input
                                type="text"
                                className={STYLES.input}
                                placeholder="곡명 또는 아티스트 검색 (예: 데이식스)"
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); runSearch(); } }}
                                autoFocus
                            />
                            <button
                                type="button"
                                onClick={() => runSearch()}
                                disabled={isSearching}
                                className={`${STYLES.buttonPrimary} px-5 shrink-0`}
                            >
                                {isSearching ? '검색중' : '검색'}
                            </button>
                        </div>

                        {results.length === 0 && !isSearching && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-[#7A7A80]">추천 검색:</span>
                                {['데이식스', '잔나비', '실리카겔', '검정치마'].map(kw => (
                                    <button
                                        key={kw}
                                        type="button"
                                        onClick={() => { setQuery(kw); runSearch(kw); }}
                                        className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                                    >
                                        {kw}
                                    </button>
                                ))}
                            </div>
                        )}

                        {searchError && <p className="text-xs text-[#FF453A]">{searchError}</p>}

                        {selectedTrack && (
                            <div className="p-3 rounded-2xl bg-[#30D158]/12 border border-[#30D158]/35 flex items-center justify-between gap-3">
                                <div className="flex items-center space-x-3 min-w-0">
                                    {selectedTrack.artworkUrl ? (
                                        <img src={selectedTrack.artworkUrl} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                                    ) : (
                                        <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon name="music" className="w-5 h-5" /></div>
                                    )}
                                    <div className="min-w-0">
                                        <div className="text-xs text-[#30D158] font-medium">선택된 곡</div>
                                        <div className="text-sm font-medium text-[#F5F5F7] truncate">{selectedTrack.title}</div>
                                        <div className="text-xs text-[#A1A1A6] truncate">{selectedTrack.artist}</div>
                                    </div>
                                </div>
                                <button type="button" onClick={() => setSelectedTrack(null)} className="p-1.5 text-[#A1A1A6] hover:text-[#F5F5F7]" aria-label="선택 해제">
                                    <Icon name="x" className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {results.length > 0 && (
                            <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                                {results.map(item => {
                                    const isChosen = selectedTrack && selectedTrack.trackId === item.trackId;
                                    const isPreviewing = previewingId === item.trackId;
                                    return (
                                        <div
                                            key={item.trackId}
                                            onClick={() => { setSelectedTrack(item); if (error) setError(''); }}
                                            className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${isChosen ? 'bg-white/[0.12] border-[#30D158]/60' : 'bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.08]'}`}
                                        >
                                            <div className="flex items-center space-x-3 min-w-0">
                                                {item.artworkUrl ? (
                                                    <img src={item.artworkUrl} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                                                ) : (
                                                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon name="music" className="w-4 h-4" /></div>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="text-sm font-medium text-[#F5F5F7] truncate">{item.title}</div>
                                                    <div className="text-xs text-[#A1A1A6] truncate">{item.artist}</div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-1.5 shrink-0">
                                                {item.previewUrl && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); toggleResultPreview(item); }}
                                                        aria-label={isPreviewing ? '미리듣기 중지' : '미리듣기'}
                                                        title={isPreviewing ? '미리듣기 중지' : '30초 미리듣기'}
                                                        className={`p-2 rounded-full border transition-colors ${isPreviewing ? 'bg-[#30D158] text-black border-[#30D158]' : 'bg-white/[0.07] text-[#F5F5F7] border-white/[0.1] hover:bg-white/[0.16]'}`}
                                                    >
                                                        <Icon name={isPreviewing ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${isChosen ? 'bg-[#30D158] text-black' : 'bg-white/[0.08] text-[#F5F5F7]'}`}>
                                                    {isChosen ? '선택됨' : '선택'}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div>
                            <label className={STYLES.label} htmlFor="manual-song-title">곡 제목</label>
                            <input id="manual-song-title" type="text" className={STYLES.input} placeholder="예: 한 페이지가 될 수 있게" value={manualForm.title} onChange={e => { setManualForm({...manualForm, title: e.target.value}); if (error) setError(''); }} autoFocus />
                        </div>
                        <div>
                            <label className={STYLES.label} htmlFor="manual-song-artist">아티스트</label>
                            <input id="manual-song-artist" type="text" className={STYLES.input} placeholder="예: DAY6" value={manualForm.artist} onChange={e => { setManualForm({...manualForm, artist: e.target.value}); if (error) setError(''); }} />
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.08]">
                    <div>
                        <label className={STYLES.label} htmlFor="song-recommender">추천한 사람</label>
                        <input id="song-recommender" type="text" className={STYLES.input} placeholder="예: 김기타" value={recommendedBy} onChange={e => setRecommendedBy(e.target.value)} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="song-memo">추천 한마디 (선택)</label>
                        <input id="song-memo" type="text" className={STYLES.input} placeholder="예: 다음 합주 오프닝으로 추천!" value={memo} onChange={e => setMemo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }} />
                    </div>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-0.5">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const HelpModal = ({ onClose }) => {
    const guides = [
        {
            icon: 'calendar-days',
            title: '1. 합주실 예약 캘린더',
            desc: '월간 캘린더에서 원하는 날짜를 눌러 합주 일정을 적어둘 수 있습니다. 일정 조율에서 가장 많은 체크를 받은 날짜는 초록색 [★ 추천]으로 강조 표시됩니다.'
        },
        {
            icon: 'layout-grid',
            title: '2. 캘린더 날짜별 일정 조율',
            desc: '팀을 만들고 멤버를 초대한 뒤, 내 이름을 눌러 캘린더에서 가능한 날짜를 체크하세요. 가장 많이 겹치는 날짜가 자동으로 추천 날짜로 연동됩니다.'
        },
        {
            icon: 'music',
            title: '3. 곡 선정 도우미',
            desc: '하고 싶은 곡을 음악 검색으로 올려두고, 블록을 눌러 추천자 확인 및 자동 재생으로 들어보세요. 좋아요를 많이 받은 곡이 자동으로 위로 정렬됩니다.'
        },
        {
            icon: 'message-circle',
            title: '4. 소식통 & 메시지',
            desc: '아지트 소식통에서 공지를 작성·수정하고 댓글을 펼쳐볼 수 있으며, 상단 [메시지] 메뉴에서 커뮤니티 채널에 참여해 대화를 나눌 수 있습니다.'
        }
    ];
    return (
        <ModalLayout title="10초 사용 가이드" description="처음 오신 분들을 위한 핵심 기능 안내입니다." onClose={onClose} footer={
            <button onClick={onClose} className={`w-full py-4 ${STYLES.buttonPrimary}`}>확인했어요</button>
        }>
            <div className="space-y-4">
                {guides.map((g, i) => (
                    <div key={i} className="flex items-start space-x-4 p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800">
                        <div className="p-2.5 bg-zinc-800 text-zinc-200 rounded-xl shrink-0">
                            <Icon name={g.icon} className="w-5 h-5" />
                        </div>
                        <div>
                            <h4 className="font-medium text-zinc-100 text-sm mb-1">{g.title}</h4>
                            <p className="text-xs text-zinc-400 font-normal leading-relaxed">{g.desc}</p>
                        </div>
                    </div>
                ))}
            </div>
        </ModalLayout>
    );
};

// --- 6. UI Components ---
const NAV_ITEMS = [
    { id: 'home', label: '시작 홈', icon: 'home', desc: '전체 메뉴 한눈에 보기' },
    { id: 'timeline', label: '합주실 예약', icon: 'calendar-days', desc: '실시간 예약표 확인·등록' },
    { id: 'coordinate', label: '합주 일정 조율', icon: 'layout-grid', desc: '팀원 가능 시간 히트맵' },
    { id: 'songs', label: '곡 선정 도우미', icon: 'music', desc: '하고 싶은 곡 검색·재생·좋아요 투표' },
    { id: 'notices', label: '아지트 소식통', icon: 'megaphone', desc: '합주실 공지 및 댓글' },
    { id: 'chat_list', label: '메시지', icon: 'message-circle', desc: '커뮤니티 채널 채팅' }
];

const GuestLoginCard = React.memo(({ currentUser, onLogin, onLogout, onAdminAccess }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');

    if (currentUser) {
        return (
            <div className="mb-8 apple-glass rounded-3xl px-5 py-4 sm:px-6 sm:py-5 border-[#30D158]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in">
                <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] flex items-center justify-center font-medium text-base shrink-0" aria-hidden="true">
                        {(currentUser.name || '?').slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                            <span className="text-sm sm:text-base font-medium text-[#F5F5F7] truncate">{currentUser.name}님으로 접속 중</span>
                            <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 px-2.5 py-0.5 rounded-full shrink-0">게스트</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                            예약자 이름, 댓글, 채팅, 곡 추천에 내 이름이 자동으로 입력됩니다.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    className={`${STYLES.buttonSecondary} px-4 py-2 text-xs shrink-0 self-end sm:self-center`}
                >
                    로그아웃 · 사용자 변경
                </button>
            </div>
        );
    }

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmedName = security.clampText(name.trim(), 24);
        if (!trimmedName && password && onAdminAccess) {
            if (!security.allowRate('admin_attempt', 8, 60000)) {
                setError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
                return;
            }
            const isAdmin = await security.verifyAdminPasscode(password);
            if (isAdmin) {
                setError('');
                setPassword('');
                onAdminAccess();
                return;
            }
        }
        if (!trimmedName) {
            setError('사용할 이름(닉네임)을 입력해 주세요.');
            return;
        }
        if (password.length < 4) {
            setError('비밀번호는 4자리 이상 입력해 주세요.');
            return;
        }
        const result = await onLogin(trimmedName, password);
        if (result && result.error) {
            setError(result.error);
            return;
        }
        setError('');
        setName('');
        setPassword('');
    };

    return (
        <section aria-labelledby="guest-login-heading" className="mb-8 apple-glass rounded-[1.75rem] p-5 sm:p-7 animate-fade-in">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="lg:max-w-sm space-y-2.5">
                    <div className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#30D158] bg-[#30D158]/12 border border-[#30D158]/25 px-3 py-1 rounded-full">
                        <Icon name="user-check" className="w-3.5 h-3.5" />
                        <span>간편 게스트 로그인</span>
                    </div>
                    <h2 id="guest-login-heading" className="text-lg sm:text-xl font-medium text-[#F5F5F7] tracking-tight">
                        이름과 비밀번호만으로 바로 시작
                    </h2>
                    <p id="guest-login-help" className="text-sm text-[#A1A1A6] font-normal leading-relaxed">
                        별도 회원가입 없이 <strong className="text-[#F5F5F7] font-medium">사용할 이름</strong>과 <strong className="text-[#F5F5F7] font-medium">비밀번호(4자 이상)</strong>를 입력하면 바로 입장됩니다. 로그인 없이 아래 메뉴로 먼저 둘러볼 수도 있습니다.
                    </p>
                </div>

                <form onSubmit={handleSubmit} noValidate className="flex-1 lg:max-w-md space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="guest-name-input" className={STYLES.label}>이름 (닉네임)</label>
                            <input
                                id="guest-name-input"
                                type="text"
                                autoComplete="username"
                                aria-required="true"
                                aria-invalid={Boolean(error)}
                                aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                className={STYLES.input}
                                placeholder="예: 김기타"
                                maxLength={24}
                                value={name}
                                onChange={e => { setName(e.target.value); if (error) setError(''); }}
                            />
                        </div>
                        <div>
                            <label htmlFor="guest-password-input" className={STYLES.label}>비밀번호 (4자 이상)</label>
                            <div className="relative">
                                <input
                                    id="guest-password-input"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    aria-required="true"
                                    aria-invalid={Boolean(error)}
                                    aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                    className={`${STYLES.input} pr-11`}
                                    placeholder="••••"
                                    maxLength={64}
                                    value={password}
                                    onChange={e => {
                                        const val = e.target.value;
                                        setPassword(val);
                                        if (error) setError('');
                                        if (!name.trim() && val.length === 6 && onAdminAccess) {
                                            security.verifyAdminPasscode(val).then((ok) => {
                                                if (ok) {
                                                    setPassword('');
                                                    onAdminAccess();
                                                }
                                            });
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(prev => !prev)}
                                    aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    aria-pressed={showPassword}
                                    title={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    className="touch-target absolute right-1 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7] rounded-lg transition-colors flex items-center justify-center"
                                >
                                    <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {error && (
                        <p id="guest-login-error" role="alert" aria-live="assertive" className="text-xs font-medium text-[#FF453A] ml-0.5">
                            {error}
                        </p>
                    )}

                    <button type="submit" className={`w-full py-3 ${STYLES.buttonPrimary}`}>
                        게스트로 시작하기
                    </button>
                </form>
            </div>
        </section>
    );
});

const ServerLobbyView = React.memo(({ servers, dbStatus, isRefreshing, onRefresh, onEnterServer, onCreateServer }) => {
    const [serverName, setServerName] = useState('');
    const [createError, setCreateError] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    const handleCreateSubmit = async (e) => {
        if (e) e.preventDefault();
        const name = security.clampText(serverName.trim(), 40);
        if (!name) {
            setCreateError('서버 제목을 입력해 주세요.');
            return;
        }
        setIsCreating(true);
        setCreateError('');
        try {
            const res = await onCreateServer(name);
            if (res && res.error) {
                setCreateError(res.error);
            } else {
                setServerName('');
            }
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col">
            <main id="main-content" tabIndex="-1" className="flex-grow outline-none flex flex-col justify-center max-w-5xl w-full mx-auto px-5 sm:px-8 py-10 sm:py-16 animate-fade-in">
                <div className="mb-8 flex flex-col items-start gap-2.5">
                    <div className="flex items-center space-x-3">
                        <div className="w-11 h-11 bg-[#F5F5F7] rounded-2xl flex items-center justify-center shadow-lg shadow-black/30 shrink-0">
                            <Icon name="mic-2" className="text-black w-5 h-5" />
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-semibold text-[#F5F5F7] tracking-tight">밴드 서버 선택</h1>
                    </div>
                    <p className="text-sm text-[#A1A1A6] font-normal leading-relaxed max-w-2xl">
                        목록에서 우리 밴드 서버를 선택해 입장하거나 새 서버를 만드세요. 서버마다 예약·일정·곡·채팅이 독립적으로 관리됩니다.
                    </p>
                </div>

                <section aria-labelledby="create-server-heading" className="apple-glass rounded-[1.75rem] p-5 sm:p-6 mb-8">
                    <h2 id="create-server-heading" className={STYLES.label}>새 서버 만들기</h2>
                    <form onSubmit={handleCreateSubmit} noValidate className="flex flex-col sm:flex-row gap-3">
                        <div className="flex-1">
                            <input
                                id="create-server-name"
                                type="text"
                                aria-label="새 서버 제목"
                                maxLength={40}
                                className={STYLES.input}
                                placeholder="서버 제목을 입력하세요 (예: 홍대 직장인 밴드)"
                                value={serverName}
                                onChange={e => { setServerName(e.target.value); if (createError) setCreateError(''); }}
                                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleCreateSubmit(); } }}
                            />
                        </div>
                        <button type="submit" disabled={isCreating} className={`${STYLES.buttonPrimary} px-6 py-3 shrink-0 flex items-center justify-center space-x-1.5`}>
                            <Icon name="plus-circle" className="w-4 h-4" />
                            <span>{isCreating ? '생성 중...' : '서버 만들기'}</span>
                        </button>
                    </form>
                    {createError && <p role="alert" className="text-xs text-[#FF453A] mt-2 ml-0.5">{createError}</p>}
                </section>

                <section aria-labelledby="server-list-heading" className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex items-center space-x-2.5">
                            <h2 id="server-list-heading" className="text-sm font-medium text-[#A1A1A6]">서버 목록 ({servers.length})</h2>
                            {dbStatus === 'connected' && (
                                <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-[#30D158] bg-[#30D158]/12 border border-[#30D158]/30 px-2.5 py-0.5 rounded-full">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" aria-hidden="true"></span>
                                    <span>실시간 동기화</span>
                                </span>
                            )}
                        </div>
                        <div className="flex items-center space-x-2">
                            {supabaseClient && (
                                <button
                                    type="button"
                                    onClick={onRefresh}
                                    disabled={isRefreshing}
                                    className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors disabled:opacity-50"
                                >
                                    <Icon name="refresh-cw" className="w-3 h-3" />
                                    <span>{isRefreshing ? '불러오는 중' : '새로고침'}</span>
                                </button>
                            )}
                            {servers.length > 0 && <span className="text-xs text-[#7A7A80]">클릭해서 입장</span>}
                        </div>
                    </div>

                    {dbStatus === 'loading' && servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <p className="text-sm text-[#A1A1A6] font-normal">서버 목록을 불러오는 중입니다...</p>
                        </div>
                    ) : servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-[#A1A1A6]">
                                <Icon name="users" className="w-6 h-6" />
                            </div>
                            <p className="text-sm text-[#A1A1A6] font-normal">아직 만들어진 서버가 없습니다. 위에서 첫 밴드 서버를 만들어 보세요.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {servers.map(srv => (
                                <div
                                    key={srv.id}
                                    role="button"
                                    tabIndex="0"
                                    onClick={() => onEnterServer(srv)}
                                    onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEnterServer(srv); } }}
                                    className="group apple-bento-card rounded-[1.5rem] p-5 flex items-center justify-between gap-3 cursor-pointer text-left"
                                >
                                    <div className="flex items-center space-x-3.5 min-w-0">
                                        <div className="w-11 h-11 rounded-2xl bg-[#30D158]/15 border border-[#30D158]/30 text-[#30D158] flex items-center justify-center font-medium text-base shrink-0">
                                            {(srv.name || '?').slice(0, 1)}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-base font-medium text-[#F5F5F7] truncate">{srv.name}</div>
                                            <div className="text-xs text-[#7A7A80] mt-0.5">클릭하여 입장</div>
                                        </div>
                                    </div>
                                    <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-0.5 transition-all shrink-0" />
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </main>
            <footer className="border-t border-white/[0.07] py-8 safe-bottom text-center text-[#7A7A80]">
                <p className="text-xs font-medium tracking-tight">모든 뮤지션을 위하여.</p>
            </footer>
        </div>
    );
});

const HomeView = React.memo(({ server, onExitServer, onNavigate, onOpenHelp, counts, recommendation, currentUser, onLogin, onLogout, onAdminAccess }) => {
    const topRecLabel = recommendation && recommendation.topDates.length > 0
        ? `추천 ${helpers.formatKoreanDate(recommendation.topDates[0])}`
        : `예약 ${counts.reservations}건`;

    const featuredBlocks = [
        {
            id: 'timeline',
            title: '합주실 예약 캘린더',
            desc: '월간 캘린더에서 합주 일정을 기록하고, 일정 조율에서 가장 많은 체크를 받은 추천 날짜를 바로 확인합니다.',
            icon: 'calendar-days',
            badge: topRecLabel,
            highlight: Boolean(recommendation && recommendation.topDates.length > 0)
        },
        {
            id: 'coordinate',
            title: '합주 일정 조율',
            desc: '팀원들과 캘린더에서 가능한 날짜를 체크해 가장 많은 인원이 모이는 최적의 합주일을 찾습니다.',
            icon: 'layout-grid',
            badge: `팀 ${counts.coordinations}개`,
            highlight: false
        }
    ];

    const secondaryBlocks = [
        {
            id: 'songs',
            title: '곡 선정 도우미',
            desc: '하고 싶은 곡을 검색해 올리고, 눌러서 바로 들으며 좋아요로 투표하세요.',
            icon: 'music',
            badge: `추천곡 ${counts.songs}곡`
        },
        {
            id: 'notices',
            title: '아지트 소식통',
            desc: '합주실 공지사항과 장비 주의사항을 확인하고 댓글을 남깁니다.',
            icon: 'megaphone',
            badge: `소식 ${counts.notices}개`
        },
        {
            id: 'chat_list',
            title: '메시지',
            desc: '커뮤니티 채널에 참여해 뮤지션들과 실시간으로 소통하세요.',
            icon: 'message-circle',
            badge: `참여 ${counts.joinedRooms}개`
        },
        {
            id: 'help',
            title: '사용 가이드',
            desc: '핵심 기능을 10초 만에 빠르게 살펴봅니다.',
            icon: 'help-circle',
            badge: '도움말'
        }
    ];

    return (
        <section className="min-h-screen flex flex-col justify-center max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-16 animate-fade-in">
            <h1 className="sr-only">{server ? `${server.name} 합주실 대시보드` : '합주실 대시보드'}</h1>

            {server && (
                <div className="mb-4 apple-glass rounded-2xl px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>
                        <span className="text-sm font-medium text-[#F5F5F7] truncate">{server.name}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onExitServer}
                        className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0"
                    >
                        <Icon name="log-out" className="w-3.5 h-3.5" />
                        <span>서버 목록</span>
                    </button>
                </div>
            )}

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} onAdminAccess={onAdminAccess} />

            <div aria-label="주요 메뉴" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
                {featuredBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-6 sm:p-8 flex flex-col justify-between min-h-[190px] sm:min-h-[215px] lg:col-span-6"
                    >
                        <div className="flex items-start justify-between gap-3 mb-6">
                            <div className="p-3.5 bg-white/[0.08] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.1] transition-colors">
                                <Icon name={block.icon} className="w-6 h-6" />
                            </div>
                            <span className={`text-xs font-medium px-3 py-1 rounded-full tabular-nums ${block.highlight ? 'bg-[#30D158]/18 text-[#30D158] border border-[#30D158]/35' : 'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.1]'}`}>
                                {block.highlight ? `★ ${block.badge}` : block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <h2 className="text-xl sm:text-2xl font-semibold text-[#F5F5F7] tracking-tight">
                                    {block.title}
                                </h2>
                                <Icon name="arrow-right" className="w-5 h-5 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-sm text-[#A1A1A6] font-normal leading-relaxed">
                                {block.desc}
                            </p>
                        </div>
                    </button>
                ))}

                {secondaryBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => block.id === 'help' ? onOpenHelp() : onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between min-h-[168px] lg:col-span-3"
                    >
                        <div className="flex items-start justify-between gap-2 mb-5">
                            <div className="p-3 bg-white/[0.07] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.09] transition-colors">
                                <Icon name={block.icon} className="w-5 h-5" />
                            </div>
                            <span className="text-xs font-medium text-[#A1A1A6] bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 rounded-full tabular-nums">
                                {block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <h2 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tracking-tight">
                                    {block.title}
                                </h2>
                                <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal leading-relaxed">
                                {block.desc}
                            </p>
                        </div>
                    </button>
                ))}
            </div>
        </section>
    );
});

const Sidebar = React.memo(({ server, onExitServer, currentView, onNavigate, onOpenHelp, isMobileOpen, onCloseMobile, currentUser, onLogout }) => {
    useEffect(() => {
        if (!isMobileOpen) return;
        const handleEsc = (e) => { if (e.key === 'Escape') onCloseMobile(); };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [isMobileOpen, onCloseMobile]);

    const handleSelect = (id) => {
        onNavigate(id);
        onCloseMobile();
    };

    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');
    const primaryNav = NAV_ITEMS.slice(0, 3);
    const communityNav = NAV_ITEMS.slice(3);

    return (
        <>
            {isMobileOpen && (
                <div
                    onClick={onCloseMobile}
                    className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden animate-fade-in"
                    aria-hidden="true"
                />
            )}
            <aside
                aria-label="세로 메뉴바"
                className={`fixed inset-y-0 left-0 z-50 w-[256px] apple-sidebar flex flex-col justify-between p-4 sm:p-5 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shrink-0 ${isMobileOpen ? 'translate-x-0 shadow-2xl shadow-black/70' : '-translate-x-full'}`}
            >
                <div className="space-y-6 overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between px-1.5 pt-1">
                        <div
                            onClick={() => handleSelect('home')}
                            tabIndex="0"
                            role="button"
                            aria-label="시작 페이지로 이동"
                            title="시작 페이지로 이동"
                            onKeyDown={e => e.key === 'Enter' && handleSelect('home')}
                            className="flex items-center space-x-3 cursor-pointer group min-w-0"
                        >
                            <div className="w-9 h-9 bg-[#F5F5F7] rounded-xl flex items-center justify-center shadow-md shadow-black/30 transition-transform group-hover:scale-105 shrink-0">
                                <Icon name="mic-2" className="text-black w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-sm font-medium text-[#F5F5F7] leading-tight tracking-tight truncate">{server?.name || '합주실 대시보드'}</div>
                                <span className="text-[11px] font-medium text-[#A1A1A6]">합주실 대시보드</span>
                            </div>
                        </div>
                        <button
                            onClick={onCloseMobile}
                            className="lg:hidden touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                            aria-label="메뉴 닫기"
                        >
                            <Icon name="x" className="w-5 h-5" />
                        </button>
                    </div>

                    {server && (
                        <button
                            type="button"
                            onClick={() => { onCloseMobile(); onExitServer(); }}
                            className="w-full px-3.5 py-2.5 rounded-xl apple-surface-2 hover:bg-white/[0.1] flex items-center justify-between gap-2 text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                        >
                            <span className="flex items-center space-x-2 min-w-0">
                                <span className="w-2 h-2 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>
                                <span className="truncate text-[#F5F5F7]">{server.name}</span>
                            </span>
                            <span className="inline-flex items-center space-x-1 text-[11px] shrink-0">
                                <Icon name="log-out" className="w-3.5 h-3.5" />
                                <span>변경</span>
                            </span>
                        </button>
                    )}

                    <nav className="space-y-5" aria-label="메인 메뉴">
                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">합주실</div>
                            <div className="space-y-1">
                                {primaryNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-white/[0.13] text-[#F5F5F7] font-medium shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06]'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#30D158]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">커뮤니티</div>
                            <div className="space-y-1">
                                {communityNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-white/[0.13] text-[#F5F5F7] font-medium shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06]'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#30D158]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </nav>
                </div>

                <div className="pt-4 border-t border-white/[0.08] space-y-2.5 safe-bottom">
                    {currentUser ? (
                        <div className="p-3 rounded-2xl apple-surface-2 flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] flex items-center justify-center text-xs font-medium shrink-0" aria-hidden="true">
                                    {(currentUser.name || '?').slice(0, 1)}
                                </div>
                                <div className="min-w-0">
                                    <div className="text-xs font-medium text-[#F5F5F7] truncate">{currentUser.name}</div>
                                    <div className="text-[11px] text-[#A1A1A6]">게스트 접속 중</div>
                                </div>
                            </div>
                            <button
                                onClick={() => { onLogout(); onCloseMobile(); }}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors shrink-0"
                                title="로그아웃"
                            >
                                로그아웃
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => handleSelect('home')}
                            className={`w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs ${STYLES.buttonPrimary}`}
                        >
                            <Icon name="user-check" className="w-4 h-4" />
                            <span>게스트 로그인</span>
                        </button>
                    )}
                    <button
                        onClick={() => { onOpenHelp(); onCloseMobile(); }}
                        className={`w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs ${STYLES.buttonSecondary}`}
                    >
                        <Icon name="help-circle" className="w-4 h-4" />
                        <span>10초 사용 가이드</span>
                    </button>
                </div>
            </aside>
        </>
    );
});

const MobileTopBar = React.memo(({ currentView, onOpenMenu, onNavigate, onOpenHelp }) => {
    const currentItem = NAV_ITEMS.find(i => i.id === currentView || (i.id === 'chat_list' && currentView === 'chat_room'));
    return (
        <header className="lg:hidden sticky top-0 z-30 apple-topbar px-4 pb-3 flex items-center justify-between gap-2" role="banner">
            <button
                onClick={onOpenMenu}
                aria-label="메뉴 열기"
                className="touch-target flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-all"
            >
                <Icon name="menu" className="w-4 h-4" />
                <span>메뉴</span>
            </button>
            <button
                onClick={() => onNavigate('home')}
                className="flex items-center space-x-2 text-sm font-medium text-[#F5F5F7] truncate px-2 py-1"
                title="시작 페이지로 이동"
            >
                <span>{currentItem ? currentItem.label : '합주실 대시보드'}</span>
            </button>
            <button
                onClick={onOpenHelp}
                aria-label="사용법 도움말 열기"
                className="touch-target p-2 rounded-full bg-white/[0.08] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-all flex items-center justify-center"
                title="사용법"
            >
                <Icon name="help-circle" className="w-4 h-4" />
            </button>
        </header>
    );
});

const OnboardingBanner = React.memo(({ onOpenHelp, onDismiss }) => (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6">
        <div className="apple-glass rounded-3xl p-5 md:px-6 md:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-start md:items-center space-x-3.5">
                <div className="p-2.5 bg-[#30D158]/15 border border-[#30D158]/30 text-[#30D158] rounded-2xl shrink-0">
                    <Icon name="info" className="w-5 h-5" />
                </div>
                <div>
                    <div className="text-sm font-medium text-[#F5F5F7]">합주실 대시보드가 처음이신가요?</div>
                    <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                        캘린더에서 <strong className="text-[#F5F5F7] font-medium">날짜를 눌러 합주 일정을 기록</strong>하고, 일정 조율에서 최다 체크를 받은 <strong className="text-[#30D158] font-medium">★ 추천 날짜</strong>를 확인해 보세요.
                    </p>
                </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                <button onClick={onOpenHelp} className={`${STYLES.buttonPrimary} px-4 py-2 text-xs`}>
                    자세히 보기
                </button>
                <button onClick={onDismiss} className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs`} aria-label="안내 배너 닫기">
                    닫기
                </button>
            </div>
        </div>
    </div>
));

const TimetableSection = React.memo(({ reservations, recommendation, onAddReservationForDate, onDeleteReservation }) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [selectedDate, setSelectedDate] = useState(todayKey);

    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    const reservationsByDate = useMemo(() => {
        const map = {};
        (reservations || []).forEach(res => {
            if (!res.date) return;
            if (!map[res.date]) map[res.date] = [];
            map[res.date].push(res);
        });
        return map;
    }, [reservations]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    const jumpToDate = (dateKey) => {
        if (!helpers.isDateKey(dateKey)) return;
        const [y, m] = dateKey.split('-').map(Number);
        setViewDate({ year: y, month: m - 1 });
        setSelectedDate(dateKey);
    };

    const selectedList = reservationsByDate[selectedDate] || [];
    const selectedRecInfo = recommendation?.dateStats?.[selectedDate];
    const isSelectedTopRec = Boolean(recommendation?.topDates?.includes(selectedDate));

    return (
        <div className="space-y-4">
            {recommendation && recommendation.topDates.length > 0 && (
                <div className="apple-glass border-[#30D158]/35 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
                    <div className="flex items-start sm:items-center space-x-2.5">
                        <Icon name="sparkles" className="w-4 h-4 text-[#30D158] shrink-0 mt-0.5 sm:mt-0" />
                        <div className="text-xs sm:text-sm font-medium text-[#F5F5F7]">
                            <span className="text-[#30D158] font-medium">일정 조율 추천 날짜</span> <span className="text-[#A1A1A6] tabular-nums">(최다 {recommendation.maxCount}명 가능)</span>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {recommendation.topDates.map(dk => (
                            <button
                                key={dk}
                                type="button"
                                onClick={() => jumpToDate(dk)}
                                className="touch-target px-3.5 py-1.5 rounded-full bg-[#30D158]/16 hover:bg-[#30D158]/28 border border-[#30D158]/40 text-[#F5F5F7] text-xs font-medium tabular-nums transition-all"
                            >
                                ★ {helpers.formatKoreanDate(dk)}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className={STYLES.card}>
                <div className="p-4 sm:p-6 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                        <button onClick={() => moveMonth(-1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="이전 달">
                            <Icon name="chevron-left" className="w-4 h-4" />
                        </button>
                        <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] min-w-[120px] text-center tabular-nums tracking-tight">
                            {viewDate.year}년 {viewDate.month + 1}월
                        </h3>
                        <button onClick={() => moveMonth(1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="다음 달">
                            <Icon name="chevron-right" className="w-4 h-4" />
                        </button>
                        <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-colors">
                            오늘
                        </button>
                    </div>
                    <button
                        onClick={() => onAddReservationForDate(selectedDate)}
                        className={`${STYLES.buttonPrimary} px-4 py-2 text-xs flex items-center space-x-1.5`}
                    >
                        <Icon name="plus-circle" className="w-4 h-4" />
                        <span>합주 일정 추가</span>
                    </button>
                </div>

                <div className="p-3 sm:p-5">
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
                        {CALENDAR_DAYS.map((d, i) => (
                            <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-[#FF453A]/85' : 'text-[#A1A1A6]'}`}>
                                {d}
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                        {cells.map((cell, idx) => {
                            if (!cell) return <div key={`empty-${idx}`} className="min-h-[72px] sm:min-h-[96px] rounded-2xl bg-white/[0.015]"></div>;
                            const dayRes = reservationsByDate[cell.dateKey] || [];
                            const isToday = cell.dateKey === todayKey;
                            const isSelected = cell.dateKey === selectedDate;
                            const isTopRec = Boolean(recommendation?.topDates?.includes(cell.dateKey));
                            const recCount = recommendation?.dateStats?.[cell.dateKey]?.count || 0;

                            return (
                                <button
                                    key={cell.dateKey}
                                    type="button"
                                    onClick={() => setSelectedDate(cell.dateKey)}
                                    onDoubleClick={() => onAddReservationForDate(cell.dateKey)}
                                    aria-label={`${helpers.formatKoreanDate(cell.dateKey)}, 일정 ${dayRes.length}건${isTopRec ? `, 추천 날짜 ${recCount}명 가능` : ''}`}
                                    aria-pressed={isSelected}
                                    className={`min-h-[72px] sm:min-h-[96px] p-1 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all touch-manipulation relative overflow-hidden ${
                                        isTopRec
                                            ? (isSelected ? 'bg-[#30D158]/20 border-[#30D158] ring-2 ring-[#30D158]/40 shadow-lg shadow-[#30D158]/15' : 'bg-[#30D158]/10 border-[#30D158]/55 hover:bg-[#30D158]/18')
                                            : (isSelected ? 'bg-white/[0.12] border-white/50 shadow-md' : 'bg-white/[0.03] border-white/[0.07] hover:border-white/[0.18] hover:bg-white/[0.06]')
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-0.5 sm:gap-1 w-full min-w-0">
                                        <span className={`text-[11px] sm:text-xs font-medium tabular-nums w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                            isToday ? 'bg-[#F5F5F7] text-black font-medium' : isTopRec ? 'text-[#30D158]' : 'text-[#F5F5F7]'
                                        }`}>
                                            {cell.day}
                                        </span>
                                        {isTopRec && (
                                            <span className="text-[9px] sm:text-[11px] font-medium bg-[#30D158] text-black px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0" aria-label="추천 날짜">
                                                <span className="sm:hidden">★</span>
                                                <span className="hidden sm:inline">추천</span>
                                            </span>
                                        )}
                                    </div>
                                    <div className="space-y-1 mt-1 w-full overflow-hidden">
                                        {dayRes.slice(0, 2).map(r => (
                                            <div key={r.id} style={{ backgroundColor: r.color }} className="text-[10px] sm:text-[11px] font-medium text-white px-1 sm:px-1.5 py-0.5 rounded-md truncate tabular-nums">
                                                {r.time && <span className="hidden sm:inline">{r.time.split('~')[0].trim()} </span>}{r.title}
                                            </div>
                                        ))}
                                        {dayRes.length > 2 && (
                                            <div className="text-[11px] font-medium text-[#A1A1A6] pl-1 tabular-nums">+{dayRes.length - 2}건</div>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className={`${STYLES.card} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-base sm:text-lg font-medium text-[#F5F5F7] tabular-nums tracking-tight">{helpers.formatKoreanDate(selectedDate)}</h4>
                            {isSelectedTopRec && selectedRecInfo && (
                                <span className="text-xs font-medium bg-[#30D158] text-black px-2.5 py-0.5 rounded-full tabular-nums">
                                    ★ 추천 ({selectedRecInfo.count}명 가능)
                                </span>
                            )}
                        </div>
                        {selectedRecInfo && (
                            <p className="text-xs sm:text-sm text-[#30D158]/90 font-medium mt-1">
                                일정 조율 가능 멤버: {selectedRecInfo.teams.map(t => `${t.teamName}(${t.members.join(', ')})`).join(' · ')}
                            </p>
                        )}
                    </div>
                    <button
                        onClick={() => onAddReservationForDate(selectedDate)}
                        className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}
                    >
                        + 이 날짜에 일정 적기
                    </button>
                </div>

                {selectedList.length === 0 ? (
                    <div className="py-8 text-center rounded-2xl bg-white/[0.025] border border-dashed border-white/[0.1]">
                        <p className="text-sm font-medium text-[#A1A1A6]">이 날짜에 등록된 합주 일정이 없습니다.</p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {selectedList.map(res => (
                            <div key={res.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-4 rounded-2xl apple-surface-2">
                                <div className="flex items-center space-x-3.5 min-w-0">
                                    <div className="w-2.5 h-10 rounded-full shrink-0" style={{ backgroundColor: res.color }}></div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-[#F5F5F7] truncate">{res.title}</div>
                                        <div className="text-xs font-normal text-[#A1A1A6] mt-0.5 tabular-nums">
                                            {res.time ? `${res.time} · ` : ''}예약자 {res.name}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => onDeleteReservation(res.id)}
                                    className="touch-target flex items-center space-x-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors shrink-0"
                                >
                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                    <span>삭제</span>
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
});

const SongSelectorView = React.memo(({ songs, likedSongIds, onAddSong, onDeleteSong, onToggleLike, onUpdateSongMeta, currentUserName, onPlayerOpenChange }) => {
    const [isAdding, setIsAdding] = useState(false);
    const [activeSongId, setActiveSongId] = useState(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isLoadingAudio, setIsLoadingAudio] = useState(false);
    const [audioError, setAudioError] = useState('');
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [volume, setVolume] = useState(0.8);
    const [isMuted, setIsMuted] = useState(false);
    const audioRef = useRef(null);
    const playRequestIdRef = useRef(0);

    const sortedSongs = useMemo(() => {
        return [...songs].sort((a, b) => {
            const diff = (Number(b.likes) || 0) - (Number(a.likes) || 0);
            if (diff !== 0) return diff;
            return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
        });
    }, [songs]);

    const activeSong = useMemo(() => sortedSongs.find(s => s.id === activeSongId) || null, [sortedSongs, activeSongId]);

    useEffect(() => {
        if (onPlayerOpenChange) onPlayerOpenChange(Boolean(activeSong));
        return () => { if (onPlayerOpenChange) onPlayerOpenChange(false); };
    }, [activeSong, onPlayerOpenChange]);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.volume = isMuted ? 0 : volume;
    }, [volume, isMuted]);

    useEffect(() => {
        if (!activeSong && audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
        }
    }, [activeSong]);

    useEffect(() => {
        return () => {
            playRequestIdRef.current++;
            if (audioRef.current) {
                audioRef.current.pause();
            }
        };
    }, []);

    const playSongObject = useCallback(async (song) => {
        if (!song) return;
        const reqId = ++playRequestIdRef.current;
        setActiveSongId(song.id);
        setAudioError('');
        setCurrentTime(0);
        setDuration(0);

        let previewUrl = song.previewUrl;
        if (!previewUrl) {
            setIsLoadingAudio(true);
            try {
                const found = await helpers.searchSongsItunes(`${song.artist} ${song.title}`, 3);
                if (reqId !== playRequestIdRef.current) return;
                const match = found.find(f => f.previewUrl);
                if (match) {
                    previewUrl = match.previewUrl;
                    onUpdateSongMeta(song.id, {
                        previewUrl: match.previewUrl,
                        artworkUrl: song.artworkUrl || match.artworkUrl,
                        album: song.album || match.album,
                        trackViewUrl: song.trackViewUrl || match.trackViewUrl
                    });
                }
            } catch (e) {
                if (reqId !== playRequestIdRef.current) return;
            } finally {
                if (reqId === playRequestIdRef.current) setIsLoadingAudio(false);
            }
        }

        if (reqId !== playRequestIdRef.current) return;
        const audio = audioRef.current;
        if (!audio) return;

        if (!previewUrl) {
            audio.pause();
            audio.removeAttribute('src');
            setIsPlaying(false);
            setAudioError('이 곡은 미리듣기 음원이 제공되지 않습니다.');
            return;
        }

        if (audio.src !== previewUrl) {
            audio.src = previewUrl;
            audio.load();
        } else if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
        }
        audio.currentTime = 0;
        audio.volume = isMuted ? 0 : volume;
        try {
            await audio.play();
            if (reqId === playRequestIdRef.current) setIsPlaying(true);
        } catch (err) {
            if (reqId === playRequestIdRef.current) {
                setIsPlaying(false);
                if (err && err.name === 'NotAllowedError') {
                    setAudioError('브라우저 자동 재생이 제한되었습니다. 아래 재생 버튼을 눌러 주세요.');
                } else {
                    setAudioError('음원을 재생할 수 없습니다. 아래 재생 버튼을 다시 눌러 주세요.');
                }
            }
        }
    }, [isMuted, volume, onUpdateSongMeta]);

    const handleCardClick = (song) => {
        if (activeSongId === song.id && audioRef.current && audioRef.current.src) {
            if (isPlaying) {
                audioRef.current.pause();
                setIsPlaying(false);
            } else {
                audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
            }
            return;
        }
        playSongObject(song);
    };

    const togglePlayPause = () => {
        const audio = audioRef.current;
        if (!audio || !activeSong) return;
        if (!audio.src) {
            playSongObject(activeSong);
            return;
        }
        if (isPlaying) {
            audio.pause();
            setIsPlaying(false);
        } else {
            audio.play().then(() => { setIsPlaying(true); setAudioError(''); }).catch(() => {});
        }
    };

    const seekBy = (delta) => {
        const audio = audioRef.current;
        if (!audio || !duration) return;
        const next = Math.max(0, Math.min(duration, audio.currentTime + delta));
        audio.currentTime = next;
        setCurrentTime(next);
    };

    const handleSeekInput = (e) => {
        const val = Number(e.target.value);
        if (audioRef.current && audioRef.current.readyState > 0) {
            audioRef.current.currentTime = val;
            setCurrentTime(val);
        }
    };

    const playAdjacent = (step) => {
        if (sortedSongs.length === 0) return;
        const idx = sortedSongs.findIndex(s => s.id === activeSongId);
        const nextIdx = idx === -1 ? 0 : (idx + step + sortedSongs.length) % sortedSongs.length;
        playSongObject(sortedSongs[nextIdx]);
    };

    const closePlayer = () => {
        playRequestIdRef.current++;
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
        }
        setIsPlaying(false);
        setIsLoadingAudio(false);
        setActiveSongId(null);
        setAudioError('');
    };

    const openAddModal = () => {
        if (audioRef.current && isPlaying) {
            audioRef.current.pause();
            setIsPlaying(false);
        }
        setIsAdding(true);
    };

    const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    return (
        <section className={`max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12 animate-fade-in ${activeSong ? 'pb-12' : 'pb-16'}`}>
            <audio
                ref={audioRef}
                onTimeUpdate={() => audioRef.current && setCurrentTime(audioRef.current.currentTime)}
                onLoadedMetadata={() => audioRef.current && setDuration(audioRef.current.duration || 0)}
                onEnded={() => setIsPlaying(false)}
                onPause={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                onError={() => {
                    setIsPlaying(false);
                    setIsLoadingAudio(false);
                    setAudioError('음원을 불러오지 못했습니다. 다시 눌러 시도해 주세요.');
                }}
            />

            <div className="flex flex-wrap gap-4 justify-between items-end mb-8 md:mb-10">
                <SectionHeader
                    title="곡 선정 도우미"
                    icon="music"
                    subtitle="하고 싶은 곡을 자유롭게 올려보세요. 블록을 누르면 추천자가 표시되며 자동으로 재생되고, 좋아요 많은 순으로 정렬됩니다."
                />
                <button onClick={openAddModal} className={`${STYLES.buttonPrimary} px-6 py-3 flex items-center space-x-2 mb-2`}>
                    <Icon name="plus-circle" className="w-5 h-5" />
                    <span>곡 추천 올리기</span>
                </button>
            </div>

            {sortedSongs.length === 0 ? (
                <div className={`${STYLES.card} p-14 text-center`}>
                    <p className="text-[#A1A1A6] font-normal mb-5">아직 추천된 곡이 없습니다. 합주하고 싶은 첫 곡을 올려보세요!</p>
                    <button onClick={openAddModal} className={`${STYLES.buttonPrimary} px-6 py-3`}>첫 곡 추천하기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                    {sortedSongs.map((song, idx) => {
                        const isSelected = activeSongId === song.id;
                        const isLiked = likedSongIds.includes(song.id);
                        const rank = idx + 1;
                        return (
                            <div
                                key={song.id}
                                role="button"
                                tabIndex="0"
                                onClick={() => handleCardClick(song)}
                                onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick(song); } }}
                                aria-label={`${song.title} - ${song.artist}, 좋아요 ${song.likes || 0}개. 클릭하면 추천자 확인 및 자동 재생`}
                                className={`group apple-bento-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between cursor-pointer text-left ${isSelected ? 'border-[#30D158]/70 ring-1 ring-[#30D158]/40 bg-white/[0.08]' : ''}`}
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-4">
                                        <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full tabular-nums ${rank === 1 && (song.likes || 0) > 0 ? 'bg-[#30D158] text-black' : 'bg-white/[0.08] text-[#A1A1A6]'}`}>
                                            {rank === 1 && (song.likes || 0) > 0 ? '★ 인기 1위' : `${rank}위`}
                                        </span>
                                        <div className="flex items-center space-x-1">
                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); onToggleLike(song.id); }}
                                                aria-pressed={isLiked}
                                                aria-label={isLiked ? '좋아요 취소' : '좋아요'}
                                                className={`touch-target flex items-center space-x-1.5 px-3 py-1.5 rounded-full border text-xs font-medium tabular-nums transition-all ${isLiked ? 'bg-[#30D158]/18 border-[#30D158]/50 text-[#30D158]' : 'bg-white/[0.06] border-white/[0.1] text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.12]'}`}
                                            >
                                                <Icon name="heart" className="w-3.5 h-3.5" />
                                                <span>{song.likes || 0}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (activeSongId === song.id) closePlayer();
                                                    onDeleteSong(song.id);
                                                }}
                                                aria-label="추천곡 삭제"
                                                title="곡 삭제"
                                                className="touch-target p-2 rounded-full text-[#7A7A80] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors flex items-center justify-center"
                                            >
                                                <Icon name="trash-2" className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="flex items-center space-x-3.5 mb-4">
                                        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-white/[0.07] border border-white/[0.1] shrink-0 flex items-center justify-center">
                                            {song.artworkUrl ? (
                                                <img src={song.artworkUrl} alt="" className="w-full h-full object-cover" />
                                            ) : (
                                                <Icon name="music" className="w-6 h-6 text-[#A1A1A6]" />
                                            )}
                                            <div className={`absolute inset-0 flex items-center justify-center transition-opacity ${isSelected ? 'bg-black/45 opacity-100' : 'bg-black/35 opacity-0 group-hover:opacity-100'}`}>
                                                <div className="w-8 h-8 rounded-full bg-[#F5F5F7] text-black flex items-center justify-center shadow">
                                                    <Icon name={isSelected && isPlaying ? 'pause' : 'play'} className="w-4 h-4" />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="text-base sm:text-lg font-semibold text-[#F5F5F7] truncate tracking-tight">{song.title}</h3>
                                            <p className="text-sm text-[#A1A1A6] font-normal truncate mt-0.5">{song.artist}</p>
                                            {song.album && <p className="text-xs text-[#7A7A80] font-normal truncate mt-0.5">{song.album}</p>}
                                        </div>
                                    </div>
                                </div>

                                {isSelected ? (
                                    <div className="mt-2 pt-3 border-t border-white/[0.1] space-y-1.5 animate-fade-in">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#30D158]">
                                                <Icon name="user" className="w-3.5 h-3.5" />
                                                <span>{song.recommendedBy}님이 올린 곡</span>
                                            </span>
                                            <span className="text-xs text-[#A1A1A6]">
                                                {isLoadingAudio ? '불러오는 중...' : audioError ? '미리듣기 불가' : isPlaying ? '재생 중' : '일시정지'}
                                            </span>
                                        </div>
                                        {song.memo && (
                                            <p className="text-xs text-[#A1A1A6] font-normal leading-relaxed">“{song.memo}”</p>
                                        )}
                                    </div>
                                ) : (
                                    <div className="mt-2 pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs text-[#7A7A80]">
                                        <span>눌러서 추천자 보기 · 자동 재생</span>
                                        <Icon name="play" className="w-3.5 h-3.5 text-[#A1A1A6]" />
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {activeSong && (
                <div className="fixed bottom-3 left-3 right-3 lg:left-[272px] lg:right-6 z-40 safe-bottom pointer-events-none">
                    <div className="max-w-4xl mx-auto apple-modal-panel rounded-[1.5rem] p-4 sm:px-6 sm:py-4 pointer-events-auto animate-fade-in">
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center space-x-3 min-w-0">
                                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-white/[0.08] border border-white/[0.1] shrink-0 flex items-center justify-center">
                                        {activeSong.artworkUrl ? (
                                            <img src={activeSong.artworkUrl} alt="" className="w-full h-full object-cover" />
                                        ) : (
                                            <Icon name="music" className="w-5 h-5 text-[#A1A1A6]" />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center space-x-2">
                                            <span className="text-sm font-medium text-[#F5F5F7] truncate">{activeSong.title}</span>
                                            <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 px-2 py-0.5 rounded-full shrink-0">
                                                {activeSong.recommendedBy}님 추천
                                            </span>
                                        </div>
                                        <div className="text-xs text-[#A1A1A6] truncate mt-0.5">
                                            {activeSong.artist}{activeSong.memo ? ` · ${activeSong.memo}` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center space-x-1 shrink-0">
                                    {security.sanitizeHttpsUrl(activeSong.trackViewUrl) && (
                                        <a
                                            href={security.sanitizeHttpsUrl(activeSong.trackViewUrl)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Apple Music에서 전체 곡 보기"
                                            aria-label="Apple Music에서 전체 곡 보기"
                                            className="touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                                        >
                                            <Icon name="external-link" className="w-4 h-4" />
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={closePlayer}
                                        aria-label="플레이어 닫기"
                                        title="플레이어 닫기"
                                        className="touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                                    >
                                        <Icon name="x" className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {audioError ? (
                                <p role="alert" className="text-xs text-[#FF453A]">{audioError}</p>
                            ) : (
                                <div className="flex items-center space-x-3">
                                    <span className="text-xs text-[#A1A1A6] tabular-nums w-9 text-right shrink-0">
                                        {helpers.formatAudioTime(currentTime)}
                                    </span>
                                    <input
                                        type="range"
                                        min="0"
                                        max={duration || 30}
                                        step="0.1"
                                        value={Math.min(currentTime, duration || 30)}
                                        onChange={handleSeekInput}
                                        disabled={!duration || isLoadingAudio}
                                        aria-label="재생 위치 조절"
                                        style={{
                                            background: `linear-gradient(to right, #30D158 ${progressPct}%, rgba(255,255,255,0.16) ${progressPct}%)`
                                        }}
                                        className="apple-range flex-1 disabled:opacity-50"
                                    />
                                    <span className="text-xs text-[#A1A1A6] tabular-nums w-9 shrink-0">
                                        {helpers.formatAudioTime(duration || 30)}
                                    </span>
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center space-x-1 sm:space-x-2">
                                    <button type="button" onClick={() => playAdjacent(-1)} aria-label="이전 곡" title="이전 곡" className="touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center">
                                        <Icon name="skip-back" className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => seekBy(-5)} aria-label="5초 뒤로" title="5초 뒤로" className="touch-target px-2.5 py-1.5 rounded-full text-xs text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center space-x-1">
                                        <Icon name="rotate-ccw" className="w-3.5 h-3.5" />
                                        <span className="tabular-nums">-5초</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={togglePlayPause}
                                        disabled={isLoadingAudio}
                                        aria-label={isPlaying ? '일시정지' : '재생'}
                                        className="w-11 h-11 rounded-full bg-[#F5F5F7] hover:bg-white text-black flex items-center justify-center shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                                    >
                                        <Icon name={isPlaying ? 'pause' : 'play'} className="w-5 h-5" />
                                    </button>
                                    <button type="button" onClick={() => seekBy(5)} aria-label="5초 앞으로" title="5초 앞으로" className="touch-target px-2.5 py-1.5 rounded-full text-xs text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center space-x-1">
                                        <span className="tabular-nums">+5초</span>
                                        <Icon name="rotate-cw" className="w-3.5 h-3.5" />
                                    </button>
                                    <button type="button" onClick={() => playAdjacent(1)} aria-label="다음 곡" title="다음 곡" className="touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center">
                                        <Icon name="skip-forward" className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="hidden sm:flex items-center space-x-2">
                                    <button
                                        type="button"
                                        onClick={() => setIsMuted(prev => !prev)}
                                        aria-label={isMuted ? '음소거 해제' : '음소거'}
                                        className="p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors"
                                    >
                                        <Icon name={isMuted || volume === 0 ? 'volume-x' : 'volume-2'} className="w-4 h-4" />
                                    </button>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.05"
                                        value={isMuted ? 0 : volume}
                                        onChange={e => { setIsMuted(false); setVolume(Number(e.target.value)); }}
                                        aria-label="볼륨 조절"
                                        className="apple-range w-24"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {isAdding && (
                <SongAddModal
                    currentUserName={currentUserName}
                    onClose={() => setIsAdding(false)}
                    onSave={(d) => { onAddSong(d); setIsAdding(false); }}
                />
            )}
        </section>
    );
});

const ChatPreview = React.memo(({ joinedRooms, messages, onEnterRoom, onSeeAll }) => (
    <div className={`${STYLES.card} h-full flex flex-col`}>
        <div className="p-6 border-b border-zinc-800 flex justify-between items-center bg-zinc-950/40">
            <h3 className="font-medium text-zinc-100 tracking-tight">참여 중인 팀 채널</h3>
            <button onClick={onSeeAll} className="text-xs font-medium text-zinc-300 hover:text-white hover:underline">전체 채널 보기</button>
        </div>
        <div className="flex-grow overflow-y-auto custom-scrollbar p-4 space-y-2">
            {joinedRooms.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                    <Icon name="message-square" className="w-10 h-10 mb-2 text-zinc-600" />
                    <span className="text-xs font-medium text-zinc-400 mb-3">참여 중인 채널이 없습니다</span>
                    <button onClick={onSeeAll} className="text-xs font-medium text-zinc-100 bg-zinc-800 px-4 py-2 rounded-xl hover:bg-zinc-700">채널 찾아보기</button>
                </div>
            ) : joinedRooms.map(room => {
                const roomMsgs = messages[room.id] || [];
                const lastMsg = roomMsgs[roomMsgs.length - 1];
                return (
                    <div
                        key={room.id}
                        onClick={() => onEnterRoom(room.id)}
                        tabIndex="0"
                        role="button"
                        aria-label={`${room.name} 채널 입장`}
                        onKeyDown={e => e.key === 'Enter' && onEnterRoom(room.id)}
                        className="p-4 rounded-2xl hover:bg-zinc-800/70 cursor-pointer transition-colors border border-transparent hover:border-zinc-700 flex items-center space-x-3"
                    >
                        <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center text-zinc-200 font-medium shrink-0">#</div>
                        <div className="min-w-0">
                            <div className="text-sm font-medium text-zinc-100 truncate">{room.name}</div>
                            <div className="text-xs text-zinc-400 font-medium truncate">
                                {lastMsg ? lastMsg.text : '클릭해 대화를 시작하세요'}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    </div>
));

const ChatMainView = React.memo(({ rooms, joinedIds, onJoin, onEnter }) => (
    <section className="max-w-4xl mx-auto px-4 md:px-8 py-12 animate-fade-in">
        <SectionHeader title="커뮤니티 채널" icon="message-circle" subtitle="다른 뮤지션들과 소통하고 정보를 나누세요. 채널 참여 후 바로 대화할 수 있습니다." />
        <div className="grid gap-6">
            {rooms.map(room => (
                <div key={room.id} className={`${STYLES.card} p-6 md:p-8 flex flex-wrap gap-4 justify-between items-center`}>
                    <div className="flex items-center space-x-5">
                        <div className="w-14 h-14 bg-zinc-800 rounded-2xl flex items-center justify-center text-zinc-200 text-xl font-medium shrink-0">#</div>
                        <div>
                            <h4 className="font-medium text-xl text-zinc-100">{room.name}</h4>
                            <p className="text-sm text-zinc-400 font-normal">{room.description}</p>
                        </div>
                    </div>
                    {joinedIds.includes(room.id) ? (
                        <button onClick={() => onEnter(room.id)} className={`${STYLES.buttonPrimary} px-8 py-3`}>입장하기</button>
                    ) : (
                        <button onClick={() => onJoin(room.id)} className={`${STYLES.buttonSecondary} px-8 py-3`}>채널 참여</button>
                    )}
                </div>
            ))}
        </div>
    </section>
));

const ChatRoomView = React.memo(({ room, messages, onSendMessage, onBack, currentUserName }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    const handleSend = () => {
        if (!text.trim() || !room) return;
        onSendMessage(room.id, text.trim());
        setText('');
    };

    return (
        <section className="max-w-3xl mx-3 sm:mx-auto h-[calc(100dvh-145px)] sm:h-[82vh] flex flex-col apple-glass rounded-3xl sm:rounded-[2rem] overflow-hidden my-3 sm:my-6 animate-fade-in">
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/[0.08] bg-black/25 text-[#F5F5F7] flex items-center justify-between">
                <div className="flex items-center space-x-3 min-w-0">
                    <button onClick={onBack} className="touch-target flex items-center space-x-1 px-3 py-1.5 hover:bg-white/10 rounded-full transition-colors text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] shrink-0" aria-label="채널 목록으로 돌아가기" title="채널 목록으로 돌아가기">
                        <Icon name="chevron-left" className="w-4 h-4" />
                        <span>목록</span>
                    </button>
                    <div className="min-w-0">
                        <h3 className="font-medium text-base sm:text-lg truncate tracking-tight">#{room?.name}</h3>
                        <p className="text-xs font-normal text-[#A1A1A6] truncate">{room?.description}</p>
                    </div>
                </div>
            </div>
            <div ref={scrollRef} className="flex-grow overflow-y-auto p-4 sm:p-6 space-y-3.5 custom-scrollbar bg-black/15">
                {messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm font-normal text-[#7A7A80]">
                        첫 메시지를 남겨 대화를 시작해 보세요.
                    </div>
                ) : messages.map((m, i) => {
                    const isMineMsg = currentUserName ? m.sender === currentUserName : m.sender === '나';
                    const timeStr = m.time ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                    return (
                        <div key={m.id || i} className={`flex flex-col ${isMineMsg ? 'items-end' : 'items-start'}`}>
                            {!isMineMsg && <div className="text-xs font-medium text-[#A1A1A6] mb-1 ml-2">{m.sender}</div>}
                            <div className={`flex items-end gap-2 max-w-[85%] sm:max-w-[75%] ${isMineMsg ? 'flex-row-reverse' : 'flex-row'}`}>
                                <div className={`px-4 py-2.5 rounded-[1.25rem] shadow-sm ${isMineMsg ? 'bg-[#F5F5F7] text-black rounded-br-sm' : 'bg-white/[0.1] text-[#F5F5F7] rounded-bl-sm border border-white/[0.08]'}`}>
                                    <div className="text-sm font-normal leading-relaxed break-words">{m.text}</div>
                                </div>
                                {timeStr && <span className="text-[11px] text-[#7A7A80] tabular-nums shrink-0 pb-0.5">{timeStr}</span>}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="p-3.5 sm:p-5 safe-bottom bg-black/25 border-t border-white/[0.08] flex items-center space-x-2.5">
                <input
                    type="text"
                    aria-label="채팅 메시지 입력"
                    maxLength={500}
                    className={`${STYLES.input} rounded-full px-5`}
                    placeholder="메시지 입력..."
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSend(); } }}
                />
                <button onClick={handleSend} title="메시지 전송" aria-label="메시지 전송" className="touch-target bg-[#F5F5F7] text-black px-4 sm:px-5 py-2.5 rounded-full shadow-lg hover:bg-white transition-all active:scale-95 flex items-center justify-center space-x-1.5 font-medium text-sm shrink-0">
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});

const CoordinationSection = React.memo(({ coordinations, newestGroupId, onAddGroup, onAddMember, onSetSlot, onGoToReservation }) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [activeGroupId, setActiveGroupId] = useState(() => coordinations[0]?.id || null);
    const [activeMemberName, setActiveMemberName] = useState(null);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [inspectedDate, setInspectedDate] = useState(null);
    const activeGroup = coordinations.find(g => g.id === activeGroupId) || null;
    const currentMember = activeGroup?.members?.find(m => m.name === activeMemberName);
    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    useEffect(() => {
        if (newestGroupId && coordinations.some(g => g.id === newestGroupId)) {
            setActiveGroupId(newestGroupId);
            setActiveMemberName(null);
            setInspectedDate(null);
        }
    }, [newestGroupId]);

    useEffect(() => {
        if (!activeGroupId && coordinations.length > 0) {
            setActiveGroupId(coordinations[0].id);
        } else if (activeGroupId && !coordinations.some(g => g.id === activeGroupId)) {
            setActiveGroupId(coordinations[0]?.id || null);
            setActiveMemberName(null);
        }
    }, [coordinations, activeGroupId]);

    const groupMaxCount = useMemo(() => {
        if (!activeGroup) return 0;
        let max = 0;
        Object.entries(activeGroup.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members) && members.length > max) {
                max = members.length;
            }
        });
        return max;
    }, [activeGroup]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    return (
        <section className="animate-fade-in">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-8">
                <SectionHeader title="합주 일정 조율" icon="layout-grid" subtitle="캘린더에서 가능한 날짜를 체크하세요. 가장 많은 체크를 받은 날짜는 합주실 예약 캘린더에 추천으로 강조됩니다." />
                <button onClick={onAddGroup} className={`${STYLES.buttonSecondary} px-6 py-3 mb-2`}>+ 새로운 팀 추가</button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 lg:gap-10">
                <div className="lg:col-span-1 space-y-4">
                    {coordinations.length === 0 ? (
                        <div className="p-6 rounded-[2rem] bg-zinc-900/70 border border-dashed border-zinc-800 text-center">
                            <p className="text-xs font-normal text-zinc-400 mb-3">등록된 팀이 없습니다</p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonPrimary} px-4 py-2.5 text-xs`}>+ 첫 팀 만들기</button>
                        </div>
                    ) : coordinations.map(g => (
                        <div
                            key={g.id}
                            onClick={() => { setActiveGroupId(g.id); setActiveMemberName(null); setInspectedDate(null); }}
                            tabIndex="0"
                            role="button"
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveGroupId(g.id); setActiveMemberName(null); setInspectedDate(null); } }}
                            className={`p-5 sm:p-6 rounded-[2rem] cursor-pointer border-2 transition-all ${activeGroupId === g.id ? 'border-zinc-200 bg-zinc-900 shadow-xl scale-[1.02]' : 'border-zinc-800/80 bg-zinc-900/60 hover:border-zinc-700'}`}
                        >
                            <div className="font-medium text-zinc-100 truncate text-lg">{g.name}</div>
                            <div className="text-xs text-zinc-400 font-medium mt-1">{g.members?.length || 0}명 참여</div>
                        </div>
                    ))}
                    {activeGroup && (
                        <div className="animate-fade-in bg-zinc-900/80 backdrop-blur-md p-5 sm:p-7 rounded-[2rem] border border-zinc-800 shadow-sm mt-4">
                            <div className="flex justify-between items-center mb-4">
                                <h4 className={STYLES.label}>모드 선택 및 멤버</h4>
                                <button onClick={() => onAddMember(activeGroupId)} className="text-xs font-medium text-zinc-200 hover:underline">+ 멤버 초대</button>
                            </div>
                            <div className="space-y-2.5">
                                <button
                                    onClick={() => setActiveMemberName(null)}
                                    className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === null ? 'bg-zinc-100 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                >
                                    <Icon name="eye" className="w-4 h-4 mr-3 shrink-0" />
                                    <span className="text-sm font-medium">전체 현황 보기</span>
                                </button>
                                <div className="h-px bg-zinc-800 my-2"></div>
                                {(!activeGroup.members || activeGroup.members.length === 0) ? (
                                    <p className="text-xs text-zinc-500 font-normal text-center py-3">
                                        [+ 멤버 초대]를 눌러 내 이름을 먼저 추가해 보세요.
                                    </p>
                                ) : activeGroup.members.map(m => (
                                    <button
                                        key={m.name}
                                        onClick={() => setActiveMemberName(m.name)}
                                        className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === m.name ? 'bg-zinc-200 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                    >
                                        <div className="w-3 h-3 rounded-full mr-3 border-2 border-zinc-900 shrink-0" style={{ backgroundColor: m.color }}></div>
                                        <span className="text-sm font-medium truncate">{m.name} 날짜 체크</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                <div className="lg:col-span-3">
                    {activeGroup ? (
                        <div className={`${STYLES.card} p-5 sm:p-8 relative select-none`}>
                            <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
                                <div className="flex items-center space-x-2">
                                    <button onClick={() => moveMonth(-1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="이전 달">
                                        <Icon name="chevron-left" className="w-4 h-4" />
                                    </button>
                                    <h3 className="text-base sm:text-lg font-medium text-zinc-100 min-w-[115px] text-center">
                                        {viewDate.year}년 {viewDate.month + 1}월
                                    </h3>
                                    <button onClick={() => moveMonth(1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="다음 달">
                                        <Icon name="chevron-right" className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => { const n = new Date(); setViewDate({ year: n.getFullYear(), month: n.getMonth() }); }} className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 text-xs font-medium transition-colors">
                                        오늘
                                    </button>
                                </div>
                                {activeMemberName ? (
                                    <span className="text-xs font-medium text-zinc-100 bg-zinc-800 border border-zinc-700 px-3.5 py-1.5 rounded-full">
                                        {activeMemberName}님 가능한 날짜를 클릭해 체크하세요
                                    </span>
                                ) : (
                                    <span className="text-xs font-medium text-zinc-400 bg-zinc-800/80 px-3.5 py-1.5 rounded-full">
                                        왼쪽에서 내 이름을 눌러 가능한 날짜를 체크하세요
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 mb-2">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-red-400/80' : 'text-zinc-400'}`}>{d}</div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                                {cells.map((cell, idx) => {
                                    if (!cell) return <div key={`c-empty-${idx}`} className="min-h-[68px] sm:min-h-[84px] rounded-2xl bg-zinc-950/20"></div>;
                                    const membersAtDate = activeGroup.slots?.[cell.dateKey] || [];
                                    const count = membersAtDate.length;
                                    const total = activeGroup.members?.length || 1;
                                    const isSelectedByCurrent = Boolean(activeMemberName && membersAtDate.includes(activeMemberName));
                                    const isTopVoted = !activeMemberName && groupMaxCount > 0 && count === groupMaxCount;
                                    const isToday = cell.dateKey === todayKey;
                                    const heatBg = count > 0 ? `rgba(16, 185, 129, ${Math.min(0.65, 0.16 + (count / total) * 0.45)})` : undefined;

                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            aria-pressed={activeMemberName ? isSelectedByCurrent : undefined}
                                            aria-label={
                                                activeMemberName
                                                    ? `${helpers.formatKoreanDate(cell.dateKey)}, ${activeMemberName} ${isSelectedByCurrent ? '체크됨' : '미체크'}. 클릭해 전환`
                                                    : `${helpers.formatKoreanDate(cell.dateKey)}, ${count}명 가능${count > 0 ? `: ${membersAtDate.join(', ')}` : ''}`
                                            }
                                            onClick={() => {
                                                setInspectedDate(cell.dateKey);
                                                if (activeMemberName) {
                                                    onSetSlot(activeGroupId, cell.dateKey, activeMemberName, isSelectedByCurrent ? 'remove' : 'add');
                                                }
                                            }}
                                            style={
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? { backgroundColor: currentMember?.color } : undefined)
                                                    : (heatBg ? { backgroundColor: heatBg } : undefined)
                                            }
                                            className={`min-h-[68px] sm:min-h-[84px] p-1.5 sm:p-2 rounded-2xl border-2 text-left flex flex-col justify-between transition-all touch-manipulation overflow-hidden ${
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? 'border-white/90 text-white shadow-lg scale-[1.02]' : 'bg-zinc-950/50 border-zinc-800/80 hover:border-zinc-600 text-zinc-200')
                                                    : (isTopVoted ? 'border-emerald-300 shadow-lg shadow-emerald-500/20 text-white' : count > 0 ? 'border-emerald-500/40 text-zinc-100 hover:border-emerald-400' : 'bg-zinc-950/45 border-zinc-800/80 text-zinc-300 hover:border-zinc-700')
                                            }`}
                                            title={count > 0 ? `${count}명 가능: ${membersAtDate.join(', ')}` : '가능 인원 없음'}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 sm:gap-1 w-full min-w-0">
                                                <span className={`text-[11px] sm:text-xs font-medium tabular-nums w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                                    isToday && !isSelectedByCurrent ? 'bg-[#F5F5F7] text-black font-medium' : ''
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isTopVoted && (
                                                    <span className="text-[9px] sm:text-[11px] font-medium bg-[#30D158] text-black px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0" aria-label="최다 가능 날짜">
                                                        <span className="sm:hidden">★</span>
                                                        <span className="hidden sm:inline">최다</span>
                                                    </span>
                                                )}
                                                {activeMemberName && isSelectedByCurrent && (
                                                    <Icon name="check" className="w-4 h-4 text-white shrink-0" />
                                                )}
                                            </div>
                                            <div className="w-full">
                                                {!activeMemberName && count > 0 && (
                                                    <div className="text-xs font-medium text-[#30D158] tabular-nums">{count}명 가능</div>
                                                )}
                                                {activeMemberName && !isSelectedByCurrent && count > 0 && (
                                                    <div className="text-[11px] font-medium text-[#A1A1A6] tabular-nums">{count}명 체크</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="mt-6 pt-5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                                <div className="text-xs font-medium text-zinc-400">
                                    {inspectedDate ? (
                                        <span>
                                            <strong className="text-zinc-100">{helpers.formatKoreanDate(inspectedDate)}</strong>:{' '}
                                            {(activeGroup.slots?.[inspectedDate] || []).length > 0
                                                ? `${(activeGroup.slots[inspectedDate]).join(', ')} (${activeGroup.slots[inspectedDate].length}명 가능)`
                                                : '아직 체크한 멤버가 없습니다.'}
                                        </span>
                                    ) : (
                                        <span>날짜를 클릭하면 가능한 멤버 목록을 확인할 수 있습니다.</span>
                                    )}
                                </div>
                                {onGoToReservation && (
                                    <button onClick={onGoToReservation} className="text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline">
                                        추천 날짜 예약하러 가기 →
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="min-h-[340px] lg:h-[500px] flex flex-col items-center justify-center text-center bg-zinc-900/70 backdrop-blur-md rounded-3xl sm:rounded-[3rem] border-2 border-dashed border-zinc-800 p-6 sm:p-8">
                            <div className="p-4 bg-zinc-800 text-zinc-200 rounded-2xl mb-4">
                                <Icon name="layout-grid" className="w-8 h-8" />
                            </div>
                            <h3 className="text-lg font-medium text-zinc-100 mb-2">합주 일정을 맞출 팀을 선택하거나 새로 만드세요</h3>
                            <p className="text-sm text-zinc-400 font-normal mb-6 max-w-md leading-relaxed">
                                ① 팀 만들기 → ② 멤버 초대 → ③ 내 이름을 선택한 뒤 캘린더에서 가능한 날짜를 체크하면 가장 많이 겹치는 날짜가 자동으로 추천됩니다.
                            </p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonPrimary} px-6 py-3.5`}>
                                + 첫 팀 만들기
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
});

const NoticeSection = React.memo(({ notices, onAddNotice, onAddComment, onDeleteNotice, onEditNotice }) => {
    const [editingNotice, setEditingNotice] = useState(null);
    const [openCommentIds, setOpenCommentIds] = useState({});

    const toggleComments = (id) => {
        setOpenCommentIds(prev => ({ ...prev, [id]: !prev[id] }));
    };

    return (
        <section className="animate-fade-in pb-20">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-8">
                <SectionHeader title="아지트 소식통" icon="megaphone" subtitle="합주실 공지사항 및 커뮤니티 게시판입니다." />
                <button onClick={onAddNotice} className={`${STYLES.buttonSecondary} px-8 py-3 mb-2`}>+ 글쓰기</button>
            </div>
            {notices.length === 0 ? (
                <div className={`${STYLES.card} p-14 text-center`}>
                    <p className="text-[#A1A1A6] font-normal mb-5">아직 등록된 소식이 없습니다. 첫 공지나 게시글을 남겨보세요!</p>
                    <button onClick={onAddNotice} className={`${STYLES.buttonPrimary} px-6 py-3`}>첫 소식 작성하기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {notices.map(n => {
                        const commentCount = n.comments?.length || 0;
                        const isOpen = Boolean(openCommentIds[n.id]);
                        return (
                            <div key={n.id} className={`${STYLES.card} p-6 md:p-10 flex flex-col justify-between`}>
                                <div>
                                    <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
                                        <h4 className="text-lg sm:text-xl md:text-2xl font-medium text-zinc-100">{n.title}</h4>
                                        <div className="flex items-center space-x-1 shrink-0">
                                            <button onClick={() => setEditingNotice(n)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-all" aria-label="소식 수정" title="글 수정">
                                                <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                <span>수정</span>
                                            </button>
                                            <button onClick={() => onDeleteNotice(n.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all" aria-label="소식 삭제" title="글 삭제">
                                                <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                <span>삭제</span>
                                            </button>
                                        </div>
                                    </div>
                                    <p className="text-zinc-400 font-normal leading-relaxed mb-8 whitespace-pre-line">{n.content}</p>
                                </div>
                                <div>
                                    <div className="flex items-center justify-between pt-5 border-t border-zinc-800">
                                        <button
                                            onClick={() => toggleComments(n.id)}
                                            className="flex items-center space-x-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
                                        >
                                            <span>댓글 {commentCount}개</span>
                                            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} className="w-3.5 h-3.5" />
                                        </button>
                                        <button className="text-xs font-medium text-zinc-200 hover:text-white hover:underline" onClick={() => { setOpenCommentIds(prev => ({ ...prev, [n.id]: true })); onAddComment(n.id); }}>
                                            + 댓글 작성
                                        </button>
                                    </div>
                                    {isOpen && (
                                        <div className="mt-4 pt-4 border-t border-zinc-800/70 space-y-2.5 animate-fade-in">
                                            {commentCount === 0 ? (
                                                <p className="text-xs text-zinc-500 font-medium">아직 댓글이 없습니다. 첫 댓글을 남겨보세요.</p>
                                            ) : n.comments.map((c, idx) => (
                                                <div key={c.time ? `${c.time}-${idx}` : idx} className="bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3 text-xs">
                                                    <span className="font-medium text-zinc-200 mr-2">{c.name}</span>
                                                    <span className="font-normal text-zinc-400">{c.text}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
            {editingNotice && (
                <EditNoticeModal
                    notice={editingNotice}
                    onSave={(data) => { onEditNotice(editingNotice.id, data); setEditingNotice(null); }}
                    onClose={() => setEditingNotice(null)}
                />
            )}
        </section>
    );
});

// --- 6.5. Admin Visualizations & Management Console ---
const ADMIN_TABLES = [
    { id: 'servers', label: '서버', color: '#30D158', localSuffix: null },
    { id: 'reservations', label: '합주 예약', color: '#6366F1', localSuffix: 'reservations' },
    { id: 'coordinations', label: '일정 조율', color: '#10B981', localSuffix: 'coordinations' },
    { id: 'songs', label: '추천곡', color: '#EC4899', localSuffix: 'songs' },
    { id: 'notices', label: '소식통', color: '#F59E0B', localSuffix: 'notices' },
    { id: 'messages', label: '채팅', color: '#06B6D4', localSuffix: 'messages' },
    { id: 'traffic_logs', label: '트래픽 로그', color: '#A855F7', localSuffix: null }
];

const EVENT_TYPE_META = {
    page_view: { label: '페이지 조회', color: '#38BDF8' },
    server_enter: { label: '서버 입장', color: '#30D158' },
    server_create: { label: '서버 생성', color: '#10B981' },
    server_delete: { label: '서버 삭제', color: '#FF453A' },
    guest_login: { label: '게스트 로그인', color: '#818CF8' },
    reservation_add: { label: '예약 등록', color: '#6366F1' },
    reservation_delete: { label: '예약 삭제', color: '#F87171' },
    coord_update: { label: '일정 체크', color: '#34D399' },
    song_add: { label: '곡 추천', color: '#EC4899' },
    song_like: { label: '곡 좋아요', color: '#F472B6' },
    song_delete: { label: '곡 삭제', color: '#FB7185' },
    notice_add: { label: '소식 등록', color: '#F59E0B' },
    comment_add: { label: '댓글 등록', color: '#FBBF24' },
    chat_send: { label: '채팅 전송', color: '#06B6D4' },
    admin_ping: { label: '어드민 핑', color: '#A855F7' }
};

const LiveTrafficChart = React.memo(({ series, isLive, onToggleLive, onTestPing }) => {
    const [hoverIdx, setHoverIdx] = useState(null);
    const width = 680;
    const height = 210;
    const pad = { top: 20, right: 44, bottom: 28, left: 36 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxEvents = Math.max(4, ...series.map(p => p.events || 0));
    const maxLatency = Math.max(50, ...series.map(p => p.latency || 0));
    const count = Math.max(2, series.length);

    const getX = (i) => pad.left + (i / (count - 1)) * plotW;
    const getEventY = (v) => pad.top + plotH - ((v || 0) / maxEvents) * plotH;
    const getLatY = (v) => pad.top + plotH - ((v || 0) / maxLatency) * plotH;

    const eventPoints = series.map((p, i) => ({ x: getX(i), y: getEventY(p.events), ...p }));
    const latPoints = series.map((p, i) => ({ x: getX(i), y: getLatY(p.latency), ...p }));

    const buildSmoothPath = (pts) => {
        if (pts.length === 0) return '';
        if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
        let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const cx = ((p0.x + p1.x) / 2).toFixed(1);
            d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
        }
        return d;
    };

    const eventLinePath = buildSmoothPath(eventPoints);
    const eventAreaPath = eventPoints.length > 0
        ? `${eventLinePath} L ${eventPoints[eventPoints.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${eventPoints[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
        : '';
    const latLinePath = buildSmoothPath(latPoints);

    const latest = series[series.length - 1] || { events: 0, latency: 0, label: '-' };
    const avgLatency = series.length > 0 ? Math.round(series.reduce((sum, p) => sum + (p.latency || 0), 0) / series.length) : 0;
    const totalWindowEvents = series.reduce((sum, p) => sum + (p.events || 0), 0);
    const activePoint = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                    <div className="flex items-center space-x-2.5">
                        <span className={`inline-flex items-center space-x-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${isLive ? 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/35' : 'bg-white/[0.06] text-[#A1A1A6] border-white/[0.1]'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-[#30D158] animate-pulse' : 'bg-[#7A7A80]'}`}></span>
                            <span>{isLive ? 'LIVE · 2초 자동갱신' : '일시정지됨'}</span>
                        </span>
                        <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] tracking-tight">실시간 트래픽 & DB 응답속도</h3>
                    </div>
                    <p className="text-xs text-[#A1A1A6] mt-1">
                        초록 영역: 실시간 이벤트 수 · 파란 선: DB 응답 지연(ms)
                    </p>
                </div>
                <div className="flex items-center space-x-2">
                    <button
                        type="button"
                        onClick={onTestPing}
                        className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#F5F5F7] transition-colors inline-flex items-center space-x-1.5"
                    >
                        <Icon name="zap" className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>테스트 핑</span>
                    </button>
                    <button
                        type="button"
                        onClick={onToggleLive}
                        className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors inline-flex items-center space-x-1.5"
                    >
                        <Icon name={isLive ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                        <span>{isLive ? '정지' : '재개'}</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">최근 40초 이벤트</div>
                    <div className="text-lg font-semibold text-[#30D158] tabular-nums mt-0.5">{totalWindowEvents}건</div>
                </div>
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">현재 응답속도</div>
                    <div className="text-lg font-semibold text-sky-400 tabular-nums mt-0.5">{latest.latency}ms</div>
                </div>
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">평균 응답속도</div>
                    <div className="text-lg font-semibold text-[#F5F5F7] tabular-nums mt-0.5">{avgLatency}ms</div>
                </div>
            </div>

            <div className="relative w-full overflow-hidden">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block select-none" role="img" aria-label="실시간 트래픽 및 응답속도 그래프">
                    <defs>
                        <linearGradient id="adminTrafficAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#30D158" stopOpacity="0.42" />
                            <stop offset="100%" stopColor="#30D158" stopOpacity="0.02" />
                        </linearGradient>
                    </defs>

                    {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                        const y = pad.top + plotH * (1 - ratio);
                        const evVal = Math.round(maxEvents * ratio);
                        const latVal = Math.round(maxLatency * ratio);
                        return (
                            <g key={idx}>
                                <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
                                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#7A7A80" fontSize="10">{evVal}</text>
                                <text x={width - pad.right + 6} y={y + 4} textAnchor="start" fill="#38BDF8" fillOpacity="0.75" fontSize="10">{latVal}ms</text>
                            </g>
                        );
                    })}

                    {eventAreaPath && <path d={eventAreaPath} fill="url(#adminTrafficAreaGrad)" />}
                    {eventLinePath && <path d={eventLinePath} fill="none" stroke="#30D158" strokeWidth="2.5" strokeLinecap="round" />}
                    {latLinePath && <path d={latLinePath} fill="none" stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" />}

                    {series.map((p, i) => {
                        const x = getX(i);
                        const showLabel = i === 0 || i === series.length - 1 || i % 4 === 0;
                        const isHover = hoverIdx === i;
                        return (
                            <g key={p.ts || i}>
                                {showLabel && (
                                    <text x={x} y={height - 6} textAnchor="middle" fill="#7A7A80" fontSize="10">{p.label}</text>
                                )}
                                {isHover && (
                                    <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                                )}
                                <circle cx={x} cy={getEventY(p.events)} r={isHover ? 5 : 2.5} fill="#30D158" stroke="#060708" strokeWidth="1.5" />
                                <circle cx={x} cy={getLatY(p.latency)} r={isHover ? 4.5 : 2} fill="#38BDF8" stroke="#060708" strokeWidth="1.5" />
                                <rect
                                    x={x - plotW / (count * 2)}
                                    y={pad.top}
                                    width={plotW / count}
                                    height={plotH}
                                    fill="transparent"
                                    className="cursor-crosshair"
                                    onMouseEnter={() => setHoverIdx(i)}
                                    onMouseLeave={() => setHoverIdx(null)}
                                />
                            </g>
                        );
                    })}
                </svg>

                {activePoint && (
                    <div className="mt-2 px-3.5 py-2 rounded-xl bg-black/50 border border-white/[0.12] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#A1A1A6]">시각 <strong className="text-[#F5F5F7]">{activePoint.label}</strong></span>
                        <span className="text-[#30D158]">이벤트 <strong>{activePoint.events}건</strong></span>
                        <span className="text-sky-400">DB 응답 <strong>{activePoint.latency}ms</strong></span>
                    </div>
                )}
            </div>
        </div>
    );
});

const HourlyTrafficBarChart = React.memo(({ trafficLogs }) => {
    const [hoverHour, setHoverHour] = useState(null);
    const currentHour = new Date().getHours();

    const buckets = useMemo(() => {
        const now = Date.now();
        const result = [];
        for (let offset = 11; offset >= 0; offset--) {
            const dt = new Date(now - offset * 3600000);
            const y = dt.getFullYear();
            const m = dt.getMonth();
            const d = dt.getDate();
            const h = dt.getHours();
            result.push({ key: `${y}-${m}-${d}-${h}`, hour: h, label: `${String(h).padStart(2, '0')}시`, count: 0 });
        }
        const map = Object.fromEntries(result.map(b => [b.key, b]));
        (trafficLogs || []).forEach(log => {
            const ts = log.created_at ? new Date(log.created_at).getTime() : 0;
            if (!ts) return;
            const dt = new Date(ts);
            const k = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}-${dt.getHours()}`;
            if (map[k]) map[k].count += 1;
        });
        return result;
    }, [trafficLogs]);

    const maxVal = Math.max(3, ...buckets.map(b => b.count));

    return (
        <div className={`${STYLES.card} p-5 sm:p-6 flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                    <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">최근 12시간 트래픽 추이</h3>
                    <p className="text-xs text-[#A1A1A6] mt-0.5">시간대별 누적 이벤트 분포</p>
                </div>
                {hoverHour !== null && buckets[hoverHour] && (
                    <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 border border-[#30D158]/30 px-2.5 py-1 rounded-full tabular-nums">
                        {buckets[hoverHour].label} · {buckets[hoverHour].count}건
                    </span>
                )}
            </div>
            <div className="h-44 flex items-end justify-between gap-1.5 sm:gap-2 pt-4">
                {buckets.map((b, idx) => {
                    const pct = Math.max(6, Math.round((b.count / maxVal) * 100));
                    const isNow = b.hour === currentHour && idx === buckets.length - 1;
                    const isHovered = hoverHour === idx;
                    return (
                        <div
                            key={b.key}
                            className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer"
                            onMouseEnter={() => setHoverHour(idx)}
                            onMouseLeave={() => setHoverHour(null)}
                            title={`${b.label}: ${b.count}건`}
                        >
                            <div className={`text-[10px] tabular-nums mb-1 transition-opacity ${b.count > 0 || isHovered ? 'text-[#F5F5F7] opacity-100' : 'opacity-0'}`}>
                                {b.count}
                            </div>
                            <div className="w-full flex-1 flex items-end">
                                <div
                                    style={{ height: `${b.count === 0 ? 6 : pct}%` }}
                                    className={`w-full rounded-t-lg transition-all duration-300 ${
                                        isNow
                                            ? 'bg-gradient-to-t from-[#30D158]/70 to-[#30D158] shadow-lg shadow-[#30D158]/25'
                                            : b.count > 0
                                                ? 'bg-gradient-to-t from-indigo-500/60 to-emerald-400/90 group-hover:brightness-125'
                                                : 'bg-white/[0.08] group-hover:bg-white/[0.16]'
                                    }`}
                                ></div>
                            </div>
                            <div className={`text-[10px] tabular-nums mt-2 ${isNow ? 'text-[#30D158] font-medium' : 'text-[#7A7A80]'}`}>
                                {b.hour}h
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

const DbDistributionDonutChart = React.memo(({ tableData }) => {
    const [hoveredId, setHoveredId] = useState(null);
    const items = useMemo(() => ADMIN_TABLES.map(t => ({
        ...t,
        count: (tableData[t.id] || []).length
    })), [tableData]);

    const total = items.reduce((sum, it) => sum + it.count, 0);
    const radius = 56;
    const circumference = 2 * Math.PI * radius;

    let cumulative = 0;
    const segments = items.filter(it => it.count > 0).map(it => {
        const fraction = total > 0 ? it.count / total : 0;
        const dash = fraction * circumference;
        const offset = -cumulative * circumference;
        cumulative += fraction;
        return { ...it, dash, offset, pct: Math.round(fraction * 100) };
    });

    const focused = items.find(i => i.id === hoveredId) || null;

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="mb-4">
                <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">DB 테이블별 데이터 비중</h3>
                <p className="text-xs text-[#A1A1A6] mt-0.5">전체 테이블 레코드 분포</p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                    <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label="DB 테이블 데이터 분포 도넛 차트">
                        <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="16" />
                        {segments.map(seg => (
                            <circle
                                key={seg.id}
                                cx="70"
                                cy="70"
                                r={radius}
                                fill="none"
                                stroke={seg.color}
                                strokeWidth={hoveredId === seg.id ? 20 : 16}
                                strokeDasharray={`${seg.dash} ${circumference}`}
                                strokeDashoffset={seg.offset}
                                className="transition-all duration-300 cursor-pointer"
                                onMouseEnter={() => setHoveredId(seg.id)}
                                onMouseLeave={() => setHoveredId(null)}
                            />
                        ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-[11px] text-[#A1A1A6]">{focused ? focused.label : '총 레코드'}</span>
                        <span className="text-xl font-semibold text-[#F5F5F7] tabular-nums">{focused ? focused.count : total}</span>
                    </div>
                </div>
                <div className="flex-1 w-full grid grid-cols-2 gap-2">
                    {items.map(it => {
                        const pct = total > 0 ? Math.round((it.count / total) * 100) : 0;
                        return (
                            <div
                                key={it.id}
                                onMouseEnter={() => setHoveredId(it.id)}
                                onMouseLeave={() => setHoveredId(null)}
                                className={`px-3 py-2 rounded-xl border transition-colors cursor-default ${hoveredId === it.id ? 'bg-white/[0.1] border-white/[0.2]' : 'bg-white/[0.03] border-white/[0.07]'}`}
                            >
                                <div className="flex items-center justify-between gap-1.5">
                                    <span className="flex items-center space-x-1.5 min-w-0">
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }}></span>
                                        <span className="text-xs text-[#D1D1D6] truncate">{it.label}</span>
                                    </span>
                                    <span className="text-xs font-medium text-[#F5F5F7] tabular-nums shrink-0">{it.count}</span>
                                </div>
                                <div className="text-[10px] text-[#7A7A80] tabular-nums mt-0.5 text-right">{pct}%</div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
});

const ServerActivityChart = React.memo(({ servers, tableData }) => {
    const rows = useMemo(() => {
        const list = (servers || []).map(srv => {
            const countOf = (tbl) => (tableData[tbl] || []).filter(r => String(r.server_id || '') === String(srv.id)).length;
            const res = countOf('reservations');
            const coord = countOf('coordinations');
            const songs = countOf('songs');
            const notices = countOf('notices');
            const msgs = countOf('messages');
            const total = res + coord + songs + notices + msgs;
            return { id: srv.id, name: srv.name, res, coord, songs, notices, msgs, total };
        });
        return list.sort((a, b) => b.total - a.total);
    }, [servers, tableData]);

    const maxTotal = Math.max(1, ...rows.map(r => r.total));

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                    <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">서버별 활성도 비교</h3>
                    <p className="text-xs text-[#A1A1A6] mt-0.5">각 밴드 서버의 누적 데이터 구성</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#A1A1A6]">
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#6366F1]"></span><span>예약</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#10B981]"></span><span>조율</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#EC4899]"></span><span>곡</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#F59E0B]"></span><span>소식</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#06B6D4]"></span><span>채팅</span></span>
                </div>
            </div>
            {rows.length === 0 ? (
                <p className="text-xs text-[#7A7A80] py-8 text-center">등록된 밴드 서버가 없습니다.</p>
            ) : (
                <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    {rows.map(r => {
                        const segs = [
                            { key: 'res', val: r.res, color: '#6366F1' },
                            { key: 'coord', val: r.coord, color: '#10B981' },
                            { key: 'songs', val: r.songs, color: '#EC4899' },
                            { key: 'notices', val: r.notices, color: '#F59E0B' },
                            { key: 'msgs', val: r.msgs, color: '#06B6D4' }
                        ];
                        return (
                            <div key={r.id} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-[#F5F5F7] truncate">{r.name}</span>
                                    <span className="text-[#A1A1A6] tabular-nums shrink-0 ml-2">{r.total}건</span>
                                </div>
                                <div className="w-full h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                                    {r.total === 0 ? (
                                        <div className="w-1 bg-white/15"></div>
                                    ) : segs.filter(s => s.val > 0).map(s => (
                                        <div
                                            key={s.key}
                                            style={{ width: `${(s.val / maxTotal) * 100}%`, backgroundColor: s.color }}
                                            className="h-full transition-all duration-300"
                                            title={`${s.key}: ${s.val}`}
                                        ></div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
});

const RouteBreakdownBars = React.memo(({ trafficLogs }) => {
    const items = useMemo(() => {
        const counts = {};
        (trafficLogs || []).forEach(log => {
            const k = log.event_type || 'page_view';
            counts[k] = (counts[k] || 0) + 1;
        });
        const total = Math.max(1, (trafficLogs || []).length);
        return Object.entries(counts)
            .map(([type, count]) => ({
                type,
                count,
                pct: Math.round((count / total) * 100),
                label: EVENT_TYPE_META[type]?.label || type,
                color: EVENT_TYPE_META[type]?.color || '#30D158'
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
    }, [trafficLogs]);

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="mb-4">
                <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">이벤트 유형별 트래픽 비중</h3>
                <p className="text-xs text-[#A1A1A6] mt-0.5">가장 활발히 사용되는 기능 상위 6개</p>
            </div>
            {items.length === 0 ? (
                <p className="text-xs text-[#7A7A80] py-8 text-center">수집된 트래픽 이벤트가 아직 없습니다.</p>
            ) : (
                <div className="space-y-3">
                    {items.map(it => (
                        <div key={it.type} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-[#F5F5F7] font-medium">{it.label}</span>
                                <span className="text-[#A1A1A6] tabular-nums">{it.count}건 ({it.pct}%)</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                                <div
                                    style={{ width: `${Math.max(4, it.pct)}%`, backgroundColor: it.color }}
                                    className="h-full rounded-full transition-all duration-300"
                                ></div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
});

const AdminDashboardView = ({ servers, onlineCount, onClose, onEnterServer, onCreateServer, onRenameServer, onPurgeServer, onRefreshGlobalServers, addToast }) => {
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'servers' | 'database' | 'system'
    const [selectedTable, setSelectedTable] = useState('servers');
    const [serverFilter, setServerFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [inspectedRow, setInspectedRow] = useState(null);
    const [newServerName, setNewServerName] = useState('');
    const [editingServerId, setEditingServerId] = useState(null);
    const [editingServerName, setEditingServerName] = useState('');
    const [isLoadingSnapshot, setIsLoadingSnapshot] = useState(false);
    const [isLive, setIsLive] = useState(true);

    const [tableData, setTableData] = useState({
        servers: [],
        reservations: [],
        coordinations: [],
        songs: [],
        notices: [],
        messages: [],
        traffic_logs: []
    });
    const [tableHealth, setTableHealth] = useState({});
    const [liveSeries, setLiveSeries] = useState(() => {
        const now = Date.now();
        return Array.from({ length: 18 }, (_, i) => {
            const dt = new Date(now - (17 - i) * 2000);
            return {
                ts: dt.getTime(),
                label: dt.toLocaleTimeString('ko-KR', { minute: '2-digit', second: '2-digit', hour12: false }),
                events: 0,
                latency: 0
            };
        });
    });

    const pendingEventsRef = useRef(0);
    const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
    const serversRef = useRef(servers);
    serversRef.current = servers;

    useEffect(() => {
        document.title = '관리자 콘솔 · 시스템 모니터링';
    }, []);

    // 어드민 30분 무활동 시 자동 로그아웃
    useEffect(() => {
        let timer = null;
        const resetTimer = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                addToast('장시간 활동이 없어 관리자 콘솔이 자동으로 닫혔습니다.');
                onClose();
            }, 30 * 60 * 1000);
        };
        const events = ['mousemove', 'keydown', 'click', 'touchstart'];
        events.forEach(ev => window.addEventListener(ev, resetTimer, { passive: true }));
        resetTimer();
        return () => {
            if (timer) clearTimeout(timer);
            events.forEach(ev => window.removeEventListener(ev, resetTimer));
        };
    }, [onClose, addToast]);

    useEffect(() => {
        if (!confirmDeleteKey) return;
        const t = setTimeout(() => setConfirmDeleteKey(null), 4000);
        return () => clearTimeout(t);
    }, [confirmDeleteKey]);

    // 로컬 스토리지 전체 서버 데이터 수집 (DB 미설정 테이블 폴백용)
    const collectLocalTableData = useCallback((srvList) => {
        const list = srvList || [];
        const reservations = [];
        const coordinations = [];
        const songs = [];
        const notices = [];
        const messages = [];

        const safeRead = (key, fallback) => {
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch (e) {
                return fallback;
            }
        };

        list.forEach(srv => {
            const p = `band_s_${srv.id}_`;
            (safeRead(`${p}reservations`, []) || []).forEach(r => reservations.push({ ...r, server_id: srv.id }));
            (safeRead(`${p}coordinations`, []) || []).forEach(c => coordinations.push({ ...c, server_id: srv.id }));
            (safeRead(`${p}songs`, []) || []).forEach(s => songs.push({ ...s, server_id: srv.id }));
            (safeRead(`${p}notices`, []) || []).forEach(n => notices.push({ ...n, server_id: srv.id }));
            const msgMap = safeRead(`${p}messages`, {});
            if (msgMap && typeof msgMap === 'object') {
                Object.entries(msgMap).forEach(([roomId, arr]) => {
                    (Array.isArray(arr) ? arr : []).forEach(m => messages.push({ ...m, room_id: Number(roomId), server_id: srv.id }));
                });
            }
        });

        return {
            servers: list,
            reservations,
            coordinations,
            songs,
            notices,
            messages,
            traffic_logs: trafficTracker.getLocalLogs()
        };
    }, []);

    const fetchAllTables = useCallback(async (silent = false) => {
        if (!silent) setIsLoadingSnapshot(true);
        const localSnap = collectLocalTableData(serversRef.current);

        if (!supabaseClient) {
            const localHealth = {};
            ADMIN_TABLES.forEach(t => {
                localHealth[t.id] = { status: 'local', count: (localSnap[t.id] || []).length, latency: 1 };
            });
            setTableData(localSnap);
            setTableHealth(localHealth);
            if (!silent) setIsLoadingSnapshot(false);
            return 1;
        }

        const nextData = { ...localSnap };
        const nextHealth = {};
        const startAll = performance.now();

        await Promise.all(ADMIN_TABLES.map(async (tbl) => {
            const t0 = performance.now();
            try {
                const orderCol = tbl.id === 'messages' ? 'time' : 'created_at';
                const { data, error } = await supabaseClient
                    .from(tbl.id)
                    .select('*')
                    .order(orderCol, { ascending: false })
                    .limit(300);
                const ms = Math.max(1, Math.round(performance.now() - t0));
                if (error) {
                    nextHealth[tbl.id] = {
                        status: isDbSetupError(error) ? 'setup_needed' : 'error',
                        count: (localSnap[tbl.id] || []).length,
                        latency: ms,
                        message: error.message
                    };
                } else {
                    const rows = Array.isArray(data) ? data : [];
                    nextData[tbl.id] = tbl.id === 'traffic_logs'
                        ? [...rows, ...localSnap.traffic_logs.filter(l => !rows.some(r => r.id === l.id))].slice(0, 400)
                        : rows;
                    nextHealth[tbl.id] = { status: 'connected', count: nextData[tbl.id].length, latency: ms };
                }
            } catch (e) {
                nextHealth[tbl.id] = { status: 'error', count: (localSnap[tbl.id] || []).length, latency: 0, message: e?.message || '연결 오류' };
            }
        }));

        const totalLatency = Math.max(1, Math.round(performance.now() - startAll));
        setTableData(nextData);
        setTableHealth(nextHealth);
        if (!silent) setIsLoadingSnapshot(false);
        return totalLatency;
    }, [collectLocalTableData]);

    useEffect(() => {
        fetchAllTables(false);
    }, [fetchAllTables, servers]);

    // 브라우저 내 트래픽 이벤트 실시간 수신
    useEffect(() => {
        const onTraffic = (e) => {
            if (e?.detail?.cleared) {
                setTableData(prev => ({ ...prev, traffic_logs: [] }));
                return;
            }
            pendingEventsRef.current += 1;
            if (e?.detail && e.detail.id) {
                setTableData(prev => ({
                    ...prev,
                    traffic_logs: [e.detail, ...(prev.traffic_logs || []).filter(item => item.id !== e.detail.id)].slice(0, 400)
                }));
            }
        };
        window.addEventListener('band-traffic-event', onTraffic);
        return () => window.removeEventListener('band-traffic-event', onTraffic);
    }, []);

    // Supabase Realtime 실시간 트래픽 로그 구독
    useEffect(() => {
        if (!supabaseClient) return;
        const channel = supabaseClient
            .channel('admin-realtime-traffic')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'traffic_logs' }, (payload) => {
                if (!payload.new) return;
                pendingEventsRef.current += 1;
                setTableData(prev => ({
                    ...prev,
                    traffic_logs: [payload.new, ...(prev.traffic_logs || []).filter(i => i.id !== payload.new.id)].slice(0, 400)
                }));
            })
            .subscribe();
        return () => { supabaseClient.removeChannel(channel); };
    }, []);

    // 2초 간격 실시간 그래프 업데이트 & DB 응답속도 측정
    useEffect(() => {
        if (!isLive) return;
        let active = true;
        const tick = async () => {
            const t0 = performance.now();
            let latency = 1;
            if (supabaseClient) {
                try {
                    await supabaseClient.from('servers').select('id').limit(1);
                    latency = Math.max(1, Math.round(performance.now() - t0));
                } catch (e) {
                    latency = Math.max(1, Math.round(performance.now() - t0));
                }
            } else {
                try { localStorage.getItem('band_servers'); } catch (e) {}
                latency = Math.max(1, Math.round(performance.now() - t0));
            }
            if (!active) return;
            const evCount = pendingEventsRef.current;
            pendingEventsRef.current = 0;
            const now = new Date();
            setLiveSeries(prev => [
                ...prev.slice(-19),
                {
                    ts: now.getTime(),
                    label: now.toLocaleTimeString('ko-KR', { minute: '2-digit', second: '2-digit', hour12: false }),
                    events: evCount,
                    latency
                }
            ]);
        };
        tick();
        const timer = setInterval(tick, 2000);
        return () => { active = false; clearInterval(timer); };
    }, [isLive]);

    const serverNameMap = useMemo(() => {
        const map = {};
        (tableData.servers || []).forEach(s => { map[s.id] = s.name; });
        (servers || []).forEach(s => { if (!map[s.id]) map[s.id] = s.name; });
        return map;
    }, [tableData.servers, servers]);

    const totalDbRecords = useMemo(() => {
        return ADMIN_TABLES.reduce((sum, t) => sum + (tableData[t.id] || []).length, 0);
    }, [tableData]);

    const todayTrafficCount = useMemo(() => {
        const todayKey = helpers.getDateOffsetStr(0);
        return (tableData.traffic_logs || []).filter(l => {
            if (!l.created_at) return false;
            return helpers.formatDateKey(new Date(l.created_at)) === todayKey;
        }).length;
    }, [tableData.traffic_logs]);

    const currentLatency = liveSeries[liveSeries.length - 1]?.latency || 0;

    const filteredRows = useMemo(() => {
        const rows = tableData[selectedTable] || [];
        const q = searchQuery.trim().toLowerCase();
        return rows.filter(row => {
            if (serverFilter !== 'all' && selectedTable !== 'servers') {
                if (String(row.server_id || '') !== String(serverFilter)) return false;
            }
            if (!q) return true;
            return JSON.stringify(row).toLowerCase().includes(q);
        });
    }, [tableData, selectedTable, serverFilter, searchQuery]);

    const storageStats = useMemo(() => {
        let totalBytes = 0;
        const keys = [];
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                const v = localStorage.getItem(k) || '';
                const bytes = (k.length + v.length) * 2;
                totalBytes += bytes;
                keys.push({ key: k, bytes });
            }
        } catch (e) {}
        keys.sort((a, b) => b.bytes - a.bytes);
        const quotaBytes = 5 * 1024 * 1024;
        return {
            totalKB: (totalBytes / 1024).toFixed(1),
            pct: Math.min(100, Number(((totalBytes / quotaBytes) * 100).toFixed(2))),
            topKeys: keys.slice(0, 8),
            keyCount: keys.length
        };
    }, [tableData, activeTab]);

    const handleDeleteRow = async (tbl, row) => {
        if (!row || !row.id) return;
        if (tbl === 'servers') {
            await onPurgeServer(row.id, row.name);
            fetchAllTables(true);
            return;
        }
        // Supabase 삭제
        if (supabaseClient && tableHealth[tbl]?.status === 'connected') {
            try {
                await supabaseClient.from(tbl).delete().eq('id', String(row.id));
            } catch (e) {}
        }
        // localStorage 삭제
        if (tbl === 'traffic_logs') {
            const nextLogs = trafficTracker.getLocalLogs().filter(l => l.id !== row.id);
            try { localStorage.setItem(TRAFFIC_STORAGE_KEY, JSON.stringify(nextLogs)); } catch (e) {}
        } else if (row.server_id) {
            const key = `band_s_${row.server_id}_${tbl}`;
            try {
                const raw = localStorage.getItem(key);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                        localStorage.setItem(key, JSON.stringify(parsed.filter(item => String(item.id) !== String(row.id))));
                    } else if (tbl === 'messages' && parsed && typeof parsed === 'object') {
                        const updated = {};
                        Object.entries(parsed).forEach(([rid, list]) => {
                            updated[rid] = (Array.isArray(list) ? list : []).filter(m => String(m.id) !== String(row.id));
                        });
                        localStorage.setItem(key, JSON.stringify(updated));
                    }
                }
            } catch (e) {}
        }
        setTableData(prev => ({
            ...prev,
            [tbl]: (prev[tbl] || []).filter(item => String(item.id) !== String(row.id))
        }));
        addToast(`'${tbl}' 테이블에서 레코드를 삭제했습니다.`);
    };

    const handleExportJson = () => {
        try {
            const payload = {
                exportedAt: new Date().toISOString(),
                summary: {
                    servers: (tableData.servers || []).length,
                    totalRecords: totalDbRecords
                },
                tables: tableData
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `band-admin-backup-${helpers.getDateOffsetStr(0)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            addToast('전체 DB JSON 백업 파일이 다운로드되었습니다.');
        } catch (e) {
            addToast('백업 내보내기에 실패했습니다.');
        }
    };

    const handleClearTrafficLogs = async () => {
        trafficTracker.clearLocalLogs();
        if (supabaseClient && tableHealth.traffic_logs?.status === 'connected') {
            try {
                await supabaseClient.from('traffic_logs').delete().neq('id', '');
            } catch (e) {}
        }
        setTableData(prev => ({ ...prev, traffic_logs: [] }));
        addToast('트래픽 로그가 초기화되었습니다.');
    };

    const handleAdminCreateServer = async (e) => {
        e.preventDefault();
        const trimmed = newServerName.trim();
        if (!trimmed) return;
        const res = await onCreateServer(trimmed, { stayInAdmin: true });
        if (res && res.error) {
            addToast(res.error);
            return;
        }
        setNewServerName('');
        fetchAllTables(true);
    };

    const handleTestPing = () => {
        trafficTracker.track('admin_ping', { path: '/admin', actor: 'admin', detail: '관리자 수동 핑 테스트' });
        addToast('실시간 트래픽 테스트 이벤트를 발생시켰습니다.');
    };

    const tabs = [
        { id: 'overview', label: '실시간 모니터링', icon: 'activity' },
        { id: 'servers', label: '서버 관리', icon: 'server' },
        { id: 'database', label: 'DB 탐색기', icon: 'database' },
        { id: 'system', label: '시스템 · 진단', icon: 'hard-drive' }
    ];

    return (
        <div className="min-h-screen flex flex-col animate-fade-in">
            <header className="sticky top-0 z-30 apple-topbar px-4 sm:px-8 pb-3.5">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#30D158]/15 border border-[#30D158]/40 text-[#30D158] flex items-center justify-center shrink-0">
                            <Icon name="shield" className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center space-x-2">
                                <h1 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tracking-tight truncate">관리자 콘솔</h1>
                                <span className="inline-flex items-center space-x-1 text-[11px] font-medium text-[#30D158] bg-[#30D158]/15 border border-[#30D158]/30 px-2 py-0.5 rounded-full shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] animate-pulse"></span>
                                    <span>ADMIN</span>
                                </span>
                            </div>
                            <p className="text-xs text-[#A1A1A6] truncate">실시간 트래픽 · 서버 · DB 통합 관리</p>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => { onRefreshGlobalServers(); fetchAllTables(false); }}
                            disabled={isLoadingSnapshot}
                            className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs flex items-center space-x-1.5`}
                        >
                            <Icon name="refresh-cw" className="w-3.5 h-3.5" />
                            <span>{isLoadingSnapshot ? '동기화 중' : '전체 새로고침'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportJson}
                            className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs hidden sm:inline-flex items-center space-x-1.5`}
                        >
                            <Icon name="download" className="w-3.5 h-3.5" />
                            <span>JSON 백업</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className={`${STYLES.buttonPrimary} px-4 py-2 text-xs inline-flex items-center space-x-1.5`}
                        >
                            <Icon name="log-out" className="w-3.5 h-3.5" />
                            <span>어드민 나가기</span>
                        </button>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex="-1" className="flex-grow max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 outline-none">
                <nav aria-label="어드민 메뉴" className="flex flex-wrap gap-2 p-1.5 rounded-2xl apple-glass w-fit">
                    {tabs.map(t => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveTab(t.id)}
                            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium flex items-center space-x-2 transition-all ${
                                activeTab === t.id
                                    ? 'bg-[#F5F5F7] text-black shadow-md'
                                    : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06]'
                            }`}
                        >
                            <Icon name={t.icon} className="w-4 h-4" />
                            <span>{t.label}</span>
                        </button>
                    ))}
                </nav>

                {activeTab === 'overview' && (
                    <div className="space-y-6 animate-fade-in">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                            <div className="apple-glass rounded-2xl p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#A1A1A6] mb-2">
                                    <span>전체 밴드 서버</span>
                                    <Icon name="server" className="w-4 h-4 text-[#30D158]" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#F5F5F7] tabular-nums">{(tableData.servers || []).length}</div>
                                <div className="text-[11px] text-[#7A7A80] mt-1">독립 운영 중인 서버</div>
                            </div>
                            <div className="apple-glass rounded-2xl p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#A1A1A6] mb-2">
                                    <span>총 DB 레코드</span>
                                    <Icon name="database" className="w-4 h-4 text-indigo-400" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#F5F5F7] tabular-nums">{totalDbRecords}</div>
                                <div className="text-[11px] text-[#7A7A80] mt-1">7개 테이블 합계</div>
                            </div>
                            <div className="apple-glass rounded-2xl p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#A1A1A6] mb-2">
                                    <span>오늘 / 누적 트래픽</span>
                                    <Icon name="activity" className="w-4 h-4 text-pink-400" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#F5F5F7] tabular-nums">
                                    {todayTrafficCount} <span className="text-sm font-normal text-[#7A7A80]">/ {(tableData.traffic_logs || []).length}</span>
                                </div>
                                <div className="text-[11px] text-[#7A7A80] mt-1">실시간 집계 이벤트</div>
                            </div>
                            <div className="apple-glass rounded-2xl p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#A1A1A6] mb-2">
                                    <span>실시간 접속 · 응답</span>
                                    <Icon name="radio" className="w-4 h-4 text-sky-400" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#30D158] tabular-nums">
                                    {onlineCount}명 <span className="text-sm font-normal text-sky-400">· {currentLatency}ms</span>
                                </div>
                                <div className="text-[11px] text-[#7A7A80] mt-1">현재 활성 세션 기준</div>
                            </div>
                        </div>

                        <LiveTrafficChart
                            series={liveSeries}
                            isLive={isLive}
                            onToggleLive={() => setIsLive(prev => !prev)}
                            onTestPing={handleTestPing}
                        />

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <HourlyTrafficBarChart trafficLogs={tableData.traffic_logs} />
                            <DbDistributionDonutChart tableData={tableData} />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <ServerActivityChart servers={tableData.servers} tableData={tableData} />
                            <RouteBreakdownBars trafficLogs={tableData.traffic_logs} />
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6`}>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                                <div>
                                    <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">실시간 이벤트 스트림</h3>
                                    <p className="text-xs text-[#A1A1A6] mt-0.5">최근 발생한 사용자 접속 및 DB 활동 로그 (최신 20건)</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleClearTrafficLogs}
                                    className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-[#FF453A]/15 text-xs text-[#A1A1A6] hover:text-[#FF453A] transition-colors"
                                >
                                    로그 비우기
                                </button>
                            </div>
                            {(tableData.traffic_logs || []).length === 0 ? (
                                <p className="text-xs text-[#7A7A80] py-8 text-center">아직 기록된 활동 로그가 없습니다.</p>
                            ) : (
                                <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                                    {(tableData.traffic_logs || []).slice(0, 20).map((log, idx) => {
                                        const meta = EVENT_TYPE_META[log.event_type] || { label: log.event_type, color: '#A1A1A6' };
                                        const timeStr = log.created_at
                                            ? new Date(log.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
                                            : '';
                                        const srvLabel = log.server_id ? (serverNameMap[log.server_id] || log.server_id) : '로비';
                                        return (
                                            <div key={log.id || idx} className="px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                                                <div className="flex items-center space-x-2.5 min-w-0">
                                                    <span className="text-[11px] font-mono text-[#7A7A80] tabular-nums shrink-0">{timeStr}</span>
                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0" style={{ backgroundColor: `${meta.color}22`, color: meta.color }}>
                                                        {meta.label}
                                                    </span>
                                                    <span className="text-[#A1A1A6] shrink-0">[{srvLabel}]</span>
                                                    <span className="text-[#F5F5F7] truncate">{log.detail || log.path}</span>
                                                </div>
                                                <span className="text-[11px] text-[#7A7A80] shrink-0">{log.actor || 'guest'}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'servers' && (
                    <div className="space-y-5 animate-fade-in">
                        <div className={`${STYLES.card} p-5 sm:p-6`}>
                            <h3 className="text-base font-medium text-[#F5F5F7] mb-3">어드민에서 새 서버 즉시 생성</h3>
                            <form onSubmit={handleAdminCreateServer} className="flex flex-col sm:flex-row gap-3">
                                <input
                                    type="text"
                                    className={`${STYLES.input} flex-1`}
                                    placeholder="새 서버 제목 입력"
                                    value={newServerName}
                                    onChange={e => setNewServerName(e.target.value)}
                                />
                                <button type="submit" className={`${STYLES.buttonPrimary} px-6 py-3 shrink-0`}>서버 생성</button>
                            </form>
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6`}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-base font-medium text-[#F5F5F7]">전체 서버 관리 ({(tableData.servers || []).length}개)</h3>
                                <span className="text-xs text-[#7A7A80]">이름 수정 · 바로 입장 · 데이터 일괄 삭제</span>
                            </div>
                            {(tableData.servers || []).length === 0 ? (
                                <p className="text-sm text-[#7A7A80] py-10 text-center">생성된 서버가 없습니다.</p>
                            ) : (
                                <div className="space-y-3">
                                    {(tableData.servers || []).map(srv => {
                                        const countOf = (tbl) => (tableData[tbl] || []).filter(r => String(r.server_id || '') === String(srv.id)).length;
                                        const isEditing = editingServerId === srv.id;
                                        return (
                                            <div key={srv.id} className="p-4 rounded-2xl apple-surface-2 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                <div className="min-w-0 flex-1">
                                                    {isEditing ? (
                                                        <div className="flex items-center gap-2">
                                                            <input
                                                                type="text"
                                                                className={`${STYLES.input} py-2`}
                                                                value={editingServerName}
                                                                onChange={e => setEditingServerName(e.target.value)}
                                                                onKeyDown={async (e) => {
                                                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                                                        e.preventDefault();
                                                                        if (editingServerName.trim()) {
                                                                            await onRenameServer(srv.id, editingServerName.trim());
                                                                            setEditingServerId(null);
                                                                            fetchAllTables(true);
                                                                        }
                                                                    }
                                                                }}
                                                                autoFocus
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    if (!editingServerName.trim()) return;
                                                                    await onRenameServer(srv.id, editingServerName.trim());
                                                                    setEditingServerId(null);
                                                                    fetchAllTables(true);
                                                                }}
                                                                className={`${STYLES.buttonPrimary} px-4 py-2 text-xs shrink-0`}
                                                            >
                                                                저장
                                                            </button>
                                                            <button type="button" onClick={() => setEditingServerId(null)} className="px-3 py-2 text-xs text-[#A1A1A6] hover:text-[#F5F5F7]">취소</button>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            <div className="flex items-center space-x-2">
                                                                <span className="w-2 h-2 rounded-full bg-[#30D158]"></span>
                                                                <span className="text-base font-medium text-[#F5F5F7] truncate">{srv.name}</span>
                                                                <span className="text-[11px] font-mono text-[#7A7A80] hidden sm:inline">{srv.id}</span>
                                                            </div>
                                                            <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-[#A1A1A6] tabular-nums">
                                                                <span className="px-2 py-0.5 rounded-full bg-white/[0.05]">예약 {countOf('reservations')}</span>
                                                                <span className="px-2 py-0.5 rounded-full bg-white/[0.05]">조율 {countOf('coordinations')}</span>
                                                                <span className="px-2 py-0.5 rounded-full bg-white/[0.05]">추천곡 {countOf('songs')}</span>
                                                                <span className="px-2 py-0.5 rounded-full bg-white/[0.05]">소식 {countOf('notices')}</span>
                                                                <span className="px-2 py-0.5 rounded-full bg-white/[0.05]">채팅 {countOf('messages')}</span>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                {!isEditing && (
                                                    <div className="flex items-center space-x-2 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => { setEditingServerId(srv.id); setEditingServerName(srv.name); }}
                                                            className="px-3 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-xs text-[#F5F5F7] inline-flex items-center space-x-1"
                                                        >
                                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                            <span>이름 변경</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => { onClose(); onEnterServer(srv); }}
                                                            className="px-3 py-2 rounded-full bg-[#30D158]/15 hover:bg-[#30D158]/25 border border-[#30D158]/35 text-xs text-[#30D158] inline-flex items-center space-x-1"
                                                        >
                                                            <span>입장</span>
                                                            <Icon name="arrow-right" className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                const key = `srv:${srv.id}`;
                                                                if (confirmDeleteKey !== key) {
                                                                    setConfirmDeleteKey(key);
                                                                    return;
                                                                }
                                                                setConfirmDeleteKey(null);
                                                                await onPurgeServer(srv.id, srv.name);
                                                                fetchAllTables(true);
                                                            }}
                                                            className={`px-3 py-2 rounded-full text-xs inline-flex items-center space-x-1 transition-colors ${
                                                                confirmDeleteKey === `srv:${srv.id}`
                                                                    ? 'bg-[#FF453A] text-white font-medium'
                                                                    : 'bg-[#FF453A]/10 hover:bg-[#FF453A]/20 text-[#FF453A]'
                                                            }`}
                                                        >
                                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                            <span>{confirmDeleteKey === `srv:${srv.id}` ? '정말 삭제' : '삭제'}</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'database' && (
                    <div className="space-y-5 animate-fade-in">
                        <div className="flex flex-wrap gap-2">
                            {ADMIN_TABLES.map(tbl => {
                                const active = selectedTable === tbl.id;
                                const cnt = (tableData[tbl.id] || []).length;
                                return (
                                    <button
                                        key={tbl.id}
                                        type="button"
                                        onClick={() => setSelectedTable(tbl.id)}
                                        className={`px-3.5 py-2 rounded-full text-xs font-medium border transition-all tabular-nums flex items-center space-x-1.5 ${
                                            active
                                                ? 'bg-[#F5F5F7] text-black border-[#F5F5F7]'
                                                : 'bg-white/[0.05] text-[#A1A1A6] border-white/[0.1] hover:text-[#F5F5F7] hover:bg-white/[0.1]'
                                        }`}
                                    >
                                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tbl.color }}></span>
                                        <span>{tbl.label}</span>
                                        <span className={active ? 'text-black/70' : 'text-[#7A7A80]'}>({cnt})</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                            <div className="flex flex-col sm:flex-row gap-3 justify-between">
                                <div className="relative flex-1">
                                    <input
                                        type="text"
                                        className={`${STYLES.input} pl-10`}
                                        placeholder={`${selectedTable} 테이블 검색...`}
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                    />
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A7A80]">
                                        <Icon name="search" className="w-4 h-4" />
                                    </span>
                                </div>
                                {selectedTable !== 'servers' && (
                                    <select
                                        aria-label="서버별 필터"
                                        className={`${STYLES.input} sm:w-52`}
                                        value={serverFilter}
                                        onChange={e => setServerFilter(e.target.value)}
                                    >
                                        <option value="all" className="bg-zinc-900">전체 서버</option>
                                        {(tableData.servers || []).map(s => (
                                            <option key={s.id} value={s.id} className="bg-zinc-900">{s.name}</option>
                                        ))}
                                    </select>
                                )}
                                {selectedTable === 'traffic_logs' && (
                                    <button type="button" onClick={handleClearTrafficLogs} className={`${STYLES.buttonSecondary} px-4 py-2 text-xs text-[#FF453A] shrink-0`}>
                                        트래픽 로그 비우기
                                    </button>
                                )}
                            </div>

                            <div className="overflow-x-auto custom-scrollbar">
                                {filteredRows.length === 0 ? (
                                    <p className="text-sm text-[#7A7A80] py-10 text-center">표시할 레코드가 없습니다.</p>
                                ) : (
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr className="border-b border-white/[0.1] text-[#A1A1A6]">
                                                <th className="py-2.5 px-3 font-medium">ID</th>
                                                {selectedTable !== 'servers' && <th className="py-2.5 px-3 font-medium">서버</th>}
                                                <th className="py-2.5 px-3 font-medium">주요 내용</th>
                                                <th className="py-2.5 px-3 font-medium">세부 정보</th>
                                                <th className="py-2.5 px-3 font-medium text-right">관리</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/[0.06]">
                                            {filteredRows.slice(0, 100).map((row, idx) => {
                                                const mainText = row.title || row.name || row.text || row.event_type || '-';
                                                const subText = row.artist
                                                    ? `${row.artist} · 좋아요 ${row.likes || 0}`
                                                    : row.date
                                                        ? `${row.date} ${row.time || ''} · ${row.name || ''}`
                                                        : row.sender
                                                            ? `${row.sender} (방 #${row.room_id || ''})`
                                                            : row.detail || row.content?.slice(0, 45) || (row.members ? `멤버 ${row.members.length}명` : '');
                                                return (
                                                    <tr key={row.id || idx} className="hover:bg-white/[0.04] transition-colors">
                                                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#7A7A80] max-w-[120px] truncate">{String(row.id || '-')}</td>
                                                        {selectedTable !== 'servers' && (
                                                            <td className="py-2.5 px-3 text-[#A1A1A6] max-w-[130px] truncate">
                                                                {row.server_id ? (serverNameMap[row.server_id] || row.server_id) : '-'}
                                                            </td>
                                                        )}
                                                        <td className="py-2.5 px-3 text-[#F5F5F7] font-medium max-w-[220px] truncate">{mainText}</td>
                                                        <td className="py-2.5 px-3 text-[#A1A1A6] max-w-[260px] truncate">{subText}</td>
                                                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => setInspectedRow({ table: selectedTable, row })}
                                                                className="p-1.5 rounded-lg text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 mr-1"
                                                                title="JSON 상세 보기"
                                                                aria-label="JSON 상세 보기"
                                                            >
                                                                <Icon name="eye" className="w-3.5 h-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteRow(selectedTable, row)}
                                                                className="p-1.5 rounded-lg text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10"
                                                                title="레코드 삭제"
                                                                aria-label="레코드 삭제"
                                                            >
                                                                <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'system' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-fade-in">
                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-base font-medium text-[#F5F5F7]">Supabase 테이블 헬스체크</h3>
                                    <p className="text-xs text-[#A1A1A6] mt-0.5">각 테이블의 실시간 DB 연결 및 응답속도</p>
                                </div>
                                <button type="button" onClick={() => fetchAllTables(false)} className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs`}>재검사</button>
                            </div>
                            {Object.values(tableHealth).some(h => h.status === 'setup_needed') && (
                                <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200 leading-relaxed">
                                    일부 테이블/컬럼이 아직 DB에 적용되지 않았습니다. Supabase SQL Editor에서 최신 <code className="px-1 py-0.5 rounded bg-black/30">supabase_schema.sql</code>을 실행한 뒤 [재검사]를 눌러 주세요.
                                </div>
                            )}
                            <div className="space-y-2.5">
                                {ADMIN_TABLES.map(tbl => {
                                    const h = tableHealth[tbl.id] || { status: 'local', count: 0, latency: 0 };
                                    const isOk = h.status === 'connected';
                                    const isLocal = h.status === 'local';
                                    return (
                                        <div key={tbl.id} className="p-3.5 rounded-2xl apple-surface-2 flex items-center justify-between gap-3">
                                            <div className="flex items-center space-x-2.5 min-w-0">
                                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tbl.color }}></span>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-medium text-[#F5F5F7] font-mono">{tbl.id}</div>
                                                    <div className="text-[11px] text-[#7A7A80]">{tbl.label} · {h.count}건</div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-2 shrink-0">
                                                <span className="text-[11px] font-mono text-[#A1A1A6] tabular-nums">{h.latency}ms</span>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                                                    isOk
                                                        ? 'bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30'
                                                        : isLocal
                                                            ? 'bg-white/[0.08] text-[#A1A1A6]'
                                                            : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                                                }`}>
                                                    {isOk ? 'DB 정상' : isLocal ? '로컬 모드' : 'SQL 필요'}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-5`}>
                            <div>
                                <h3 className="text-base font-medium text-[#F5F5F7]">브라우저 스토리지 사용량</h3>
                                <p className="text-xs text-[#A1A1A6] mt-0.5">localStorage 캐시 점유 현황 ({storageStats.keyCount}개 키)</p>
                            </div>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-xs tabular-nums">
                                    <span className="text-[#F5F5F7] font-medium">{storageStats.totalKB} KB 사용 중</span>
                                    <span className="text-[#A1A1A6]">{storageStats.pct}% / 5,120 KB</span>
                                </div>
                                <div className="w-full h-3 rounded-full bg-white/[0.08] overflow-hidden">
                                    <div style={{ width: `${Math.max(2, storageStats.pct)}%` }} className="h-full rounded-full bg-gradient-to-r from-[#30D158] to-sky-400 transition-all"></div>
                                </div>
                            </div>
                            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                                {storageStats.topKeys.map(item => (
                                    <div key={item.key} className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                                        <span className="font-mono text-[#A1A1A6] truncate">{item.key}</span>
                                        <span className="tabular-nums text-[#F5F5F7] shrink-0">{(item.bytes / 1024).toFixed(2)} KB</span>
                                    </div>
                                ))}
                            </div>
                            <div className="pt-2 flex flex-wrap gap-2">
                                <button type="button" onClick={handleTestPing} className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}>
                                    테스트 트래픽 발생
                                </button>
                                <button type="button" onClick={handleExportJson} className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}>
                                    전체 JSON 백업
                                </button>
                                <button type="button" onClick={handleClearTrafficLogs} className="px-4 py-2 rounded-full bg-[#FF453A]/12 hover:bg-[#FF453A]/20 border border-[#FF453A]/30 text-xs font-medium text-[#FF453A]">
                                    트래픽 로그 비우기
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {inspectedRow && (
                <ModalLayout
                    title={`${inspectedRow.table} 레코드 상세`}
                    description={`ID: ${inspectedRow.row?.id || '-'}`}
                    onClose={() => setInspectedRow(null)}
                    footer={
                        <button onClick={() => setInspectedRow(null)} className={`w-full py-3 ${STYLES.buttonPrimary}`}>닫기</button>
                    }
                >
                    <pre className="p-4 rounded-2xl bg-black/50 border border-white/[0.1] text-xs font-mono text-[#D1D1D6] overflow-x-auto custom-scrollbar whitespace-pre-wrap break-all">
                        {JSON.stringify(inspectedRow.row, null, 2)}
                    </pre>
                </ModalLayout>
            )}
        </div>
    );
};

// --- 7. Band Workspace (서버별 완전 독립 공간) ---
const BandWorkspace = ({ server, onExitServer, onAdminAccess, addToast }) => {
    const serverId = server.id;
    const storagePrefix = `band_s_${serverId}_`;

    const chatRooms = useMemo(() => [
        {id: 1, name: '자유수다방', description: '우리 밴드 멤버끼리 자유롭게 소통하세요'},
        {id: 2, name: '중고장터', description: '악기 및 장비 거래'}
    ], []);

    const initialRoute = useMemo(() => helpers.parseRouteFromPath(window.location.pathname, chatRooms), [chatRooms]);
    const [view, setView] = useState(initialRoute.view);
    const [activeChatId, setActiveChatId] = useState(initialRoute.activeChatId);
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [newestCoordGroupId, setNewestCoordGroupId] = useState(null);
    const [isSongPlayerOpen, setIsSongPlayerOpen] = useState(false);

    const [onboardingDismissed, setOnboardingDismissed] = useStorage('band_onboarding_dismissed', false);
    const [guestUsers, setGuestUsers] = useStorage(`${storagePrefix}guest_users`, {});
    const [currentUser, setCurrentUser] = useStorage(`${storagePrefix}current_user`, null);
    const [reservations, setReservations] = useStorage(`${storagePrefix}reservations`, []);
    const [songs, setSongs] = useStorage(`${storagePrefix}songs`, []);
    const [likedSongIds, setLikedSongIds] = useStorage(`${storagePrefix}liked_songs`, []);
    const [notices, setNotices] = useStorage(`${storagePrefix}notices`, []);
    const [coordinations, setCoordinations] = useStorage(`${storagePrefix}coordinations`, []);
    const [joinedRoomIds, setJoinedRoomIds] = useStorage(`${storagePrefix}joined_rooms`, [1]);
    const [messages, setMessages] = useStorage(`${storagePrefix}messages`, {});

    const [isResModalOpen, setIsResModalOpen] = useState(false);
    const [tempRes, setTempRes] = useState(null);
    const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
    const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
    const [activeCoordGroupId, setActiveCoordGroupId] = useState(null);
    const [isNoticeModalOpen, setIsNoticeModalOpen] = useState(false);
    const [isCommentModalOpen, setIsCommentModalOpen] = useState(false);
    const [activeNoticeId, setActiveNoticeId] = useState(null);

    const disabledTablesRef = useRef(new Set());
    const songsRef = useRef(songs);
    songsRef.current = songs;
    const coordinationsRef = useRef(coordinations);
    coordinationsRef.current = coordinations;
    const noticesRef = useRef(notices);
    noticesRef.current = notices;

    const joinedRooms = chatRooms.filter(r => joinedRoomIds.includes(r.id));
    const recommendation = useMemo(() => helpers.getRecommendedDates(coordinations), [coordinations]);

    const handleGuestLogin = useCallback(async (name, password) => {
        const safeName = security.clampText(name, 24);
        const existing = Object.prototype.hasOwnProperty.call(guestUsers, safeName) ? guestUsers[safeName] : null;
        if (existing) {
            let matched = false;
            if (existing.passwordHash && existing.salt) {
                const candidate = await security.hashGuestPassword(password, existing.salt);
                matched = security.timingSafeEqual(candidate, existing.passwordHash);
            } else if (typeof existing.password === 'string') {
                // 기존 평문 저장 계정 자동 마이그레이션
                matched = security.timingSafeEqual(existing.password, password);
                if (matched) {
                    const salt = security.createSalt();
                    const passwordHash = await security.hashGuestPassword(password, salt);
                    setGuestUsers(prev => ({
                        ...prev,
                        [safeName]: { salt, passwordHash, createdAt: existing.createdAt || Date.now() }
                    }));
                }
            }
            if (!matched) {
                if (!security.allowRate(`guest_fail_${safeName}`, 6, 60000)) {
                    return { error: '비밀번호 오류가 반복되었습니다. 1분 후 다시 시도해 주세요.' };
                }
                return { error: '이미 등록된 이름이며 비밀번호가 일치하지 않습니다. 비밀번호를 확인하거나 다른 이름을 사용해 주세요.' };
            }
            setCurrentUser({ name: safeName });
            trafficTracker.track('guest_login', { serverId, path: '/', actor: safeName, detail: `${safeName} 로그인` });
            addToast(`${safeName}님, 다시 오신 걸 환영합니다!`);
            return { ok: true };
        }
        const salt = security.createSalt();
        const passwordHash = await security.hashGuestPassword(password, salt);
        setGuestUsers(prev => ({ ...prev, [safeName]: { salt, passwordHash, createdAt: Date.now() } }));
        setCurrentUser({ name: safeName });
        trafficTracker.track('guest_login', { serverId, path: '/', actor: safeName, detail: `${safeName} 첫 로그인` });
        addToast(`${safeName}님으로 게스트 로그인되었습니다!`);
        return { ok: true };
    }, [serverId, guestUsers, setGuestUsers, setCurrentUser, addToast]);

    const handleGuestLogout = useCallback(() => {
        setCurrentUser(null);
        addToast('로그아웃되었습니다.');
    }, [setCurrentUser, addToast]);

    const syncDb = useCallback((tableName, runQuery) => {
        if (!supabaseClient || disabledTablesRef.current.has(tableName)) return;
        Promise.resolve(runQuery(supabaseClient))
            .then((res) => {
                if (res && res.error) {
                    if (isDbSetupError(res.error)) {
                        disabledTablesRef.current.add(tableName);
                        return;
                    }
                    console.error('DB 동기화 오류:', res.error);
                    addToast('저장 중 오류가 발생했습니다.');
                }
            })
            .catch((err) => {
                console.error('Supabase 네트워크 오류:', err);
            });
    }, [addToast]);

    useEffect(() => {
        if (!supabaseClient) return;
        let cancelled = false;
        const tableNames = ['reservations', 'songs', 'notices', 'coordinations', 'messages'];
        Promise.all([
            supabaseClient.from('reservations').select('*').eq('server_id', String(serverId)).order('created_at', { ascending: true }),
            supabaseClient.from('songs').select('*').eq('server_id', String(serverId)).order('likes', { ascending: false }),
            supabaseClient.from('notices').select('*').eq('server_id', String(serverId)).order('created_at', { ascending: false }),
            supabaseClient.from('coordinations').select('*').eq('server_id', String(serverId)).order('created_at', { ascending: false }),
            supabaseClient.from('messages').select('*').eq('server_id', String(serverId)).order('time', { ascending: true })
        ]).then((results) => {
            if (cancelled) return;
            const [resQ, songQ, noticeQ, coordQ, msgQ] = results;
            const failedSetupTables = [];
            results.forEach((q, idx) => {
                if (q.error) {
                    if (isDbSetupError(q.error)) {
                        disabledTablesRef.current.add(tableNames[idx]);
                        failedSetupTables.push(tableNames[idx]);
                    } else {
                        console.error(`Supabase ${tableNames[idx]} 로드 오류:`, q.error);
                    }
                }
            });
            if (failedSetupTables.length > 0) {
                // 미초기화 테이블은 로컬 모드로 자동 폴백 (상세 진단은 관리자 콘솔에서 확인)
            }
            if (!resQ.error && resQ.data) setReservations(resQ.data.map(dbMappers.toReservation));
            if (!songQ.error && songQ.data) setSongs(songQ.data.map(dbMappers.toSong));
            if (!noticeQ.error && noticeQ.data) setNotices(noticeQ.data.map(dbMappers.toNotice));
            if (!coordQ.error && coordQ.data) setCoordinations(coordQ.data.map(dbMappers.toCoordination));
            if (!msgQ.error && msgQ.data) setMessages(dbMappers.toMessagesMap(msgQ.data));
        }).catch((err) => {
            console.warn('Supabase 연결 실패 (로컬 모드로 동작합니다):', err);
        });
        return () => { cancelled = true; };
    }, [serverId]);

    const navigate = useCallback((nextView, nextChatId = null) => {
        const targetPath = helpers.buildPathFromRoute(nextView, nextChatId);
        setView(nextView);
        setActiveChatId(nextChatId);
        setIsMobileMenuOpen(false);
        if (nextView === 'chat_room' && nextChatId != null) {
            setJoinedRoomIds(prev => prev.includes(nextChatId) ? prev : [...prev, nextChatId]);
        }
        if (window.location.pathname !== targetPath) {
            window.history.pushState({ view: nextView, activeChatId: nextChatId }, '', targetPath);
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
    }, [setJoinedRoomIds]);

    useEffect(() => {
        const canonical = helpers.buildPathFromRoute(initialRoute.view, initialRoute.activeChatId);
        window.history.replaceState({ view: initialRoute.view, activeChatId: initialRoute.activeChatId }, '', canonical);
        if (initialRoute.view === 'chat_room' && initialRoute.activeChatId != null) {
            setJoinedRoomIds(prev => prev.includes(initialRoute.activeChatId) ? prev : [...prev, initialRoute.activeChatId]);
        }
    }, [initialRoute]);

    useEffect(() => {
        const handlePopState = (e) => {
            const next = e.state && e.state.view
                ? { view: e.state.view, activeChatId: e.state.activeChatId ?? null }
                : helpers.parseRouteFromPath(window.location.pathname, chatRooms);
            setView(next.view);
            setActiveChatId(next.activeChatId);
            setIsMobileMenuOpen(false);
            setIsResModalOpen(false);
            setIsGroupModalOpen(false);
            setIsMemberModalOpen(false);
            setIsNoticeModalOpen(false);
            setIsCommentModalOpen(false);
            setIsHelpOpen(false);
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [chatRooms]);

    useEffect(() => {
        const suffix = server?.name ? ` · ${server.name}` : '';
        if (view === 'timeline') document.title = `합주실 예약${suffix}`;
        else if (view === 'coordinate') document.title = `합주 일정 조율${suffix}`;
        else if (view === 'notices') document.title = `아지트 소식통${suffix}`;
        else if (view === 'songs') document.title = `곡 선정 도우미${suffix}`;
        else if (view === 'chat_list') document.title = `메시지${suffix}`;
        else if (view === 'chat_room') {
            const room = chatRooms.find(r => r.id === activeChatId);
            document.title = room ? `#${room.name}${suffix}` : `메시지${suffix}`;
        } else {
            document.title = server?.name || '합주실 대시보드';
        }
        trafficTracker.track('page_view', {
            serverId,
            path: helpers.buildPathFromRoute(view, activeChatId),
            actor: currentUser?.name || 'guest',
            detail: `${server?.name || ''} · ${view}`
        });
    }, [view, activeChatId, chatRooms, server, serverId]);

    const handleAddSong = useCallback((songData) => {
        if (!security.allowRate('write_op', 12, 15000)) {
            addToast('요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.');
            return;
        }
        const newSong = {
            ...songData,
            title: security.clampText(songData.title, 100),
            artist: security.clampText(songData.artist, 100),
            album: security.clampText(songData.album || '', 100),
            artworkUrl: security.sanitizeHttpsUrl(songData.artworkUrl || ''),
            previewUrl: security.sanitizeHttpsUrl(songData.previewUrl || ''),
            trackViewUrl: security.sanitizeHttpsUrl(songData.trackViewUrl || ''),
            recommendedBy: security.clampText(songData.recommendedBy || '익명', 30),
            memo: security.clampText(songData.memo || '', 200),
            id: helpers.generateId(),
            likes: 0,
            createdAt: Date.now()
        };
        setSongs(prev => [newSong, ...prev]);
        syncDb('songs', db => db.from('songs').upsert([dbMappers.fromSong(newSong, serverId)]));
        trafficTracker.track('song_add', { serverId, path: '/songs', actor: newSong.recommendedBy || 'guest', detail: `${newSong.title} - ${newSong.artist}` });
        addToast(`'${newSong.title}' 곡이 추천 목록에 등록되었습니다.`);
    }, [serverId, setSongs, syncDb, addToast]);

    const handleToggleSongLike = useCallback((songId) => {
        const alreadyLiked = likedSongIds.includes(songId);
        const delta = alreadyLiked ? -1 : 1;
        const target = songsRef.current.find(s => s.id === songId);
        if (!target) return;
        const nextLikes = Math.max(0, (Number(target.likes) || 0) + delta);
        setLikedSongIds(prev => alreadyLiked ? prev.filter(id => id !== songId) : [...prev, songId]);
        setSongs(prev => prev.map(s => s.id === songId ? { ...s, likes: nextLikes } : s));
        syncDb('songs', db => db.from('songs').update({ likes: nextLikes }).eq('id', String(songId)).eq('server_id', String(serverId)));
        trafficTracker.track('song_like', { serverId, path: '/songs', actor: currentUser?.name || 'guest', detail: `${target.title} (${alreadyLiked ? '-1' : '+1'})` });
    }, [serverId, likedSongIds, setLikedSongIds, setSongs, syncDb, currentUser]);

    const handleUpdateSongMeta = useCallback((songId, patch) => {
        const target = songsRef.current.find(s => s.id === songId);
        if (!target) return;
        const updated = { ...target, ...patch };
        setSongs(prev => prev.map(s => s.id === songId ? updated : s));
        syncDb('songs', db => db.from('songs').update({
            preview_url: updated.previewUrl || '',
            artwork_url: updated.artworkUrl || '',
            album: updated.album || '',
            track_view_url: updated.trackViewUrl || ''
        }).eq('id', String(songId)).eq('server_id', String(serverId)));
    }, [serverId, setSongs, syncDb]);

    const handleDeleteReservation = useCallback((id) => {
        const target = reservations.find(r => r.id === id);
        if (!target) return;
        setReservations(prev => prev.filter(r => r.id !== id));
        syncDb('reservations', db => db.from('reservations').delete().eq('id', String(id)).eq('server_id', String(serverId)));
        trafficTracker.track('reservation_delete', { serverId, path: '/timeline', actor: currentUser?.name || target.name || 'guest', detail: target.title });
        addToast(`'${target.title}' 예약이 취소되었습니다.`, () => {
            setReservations(prev => prev.some(r => r.id === target.id) ? prev : [...prev, target]);
            syncDb('reservations', db => db.from('reservations').upsert([dbMappers.fromReservation(target, serverId)]));
            addToast('예약이 복구되었습니다.');
        });
    }, [serverId, reservations, setReservations, addToast, syncDb]);

    const handleDeleteSong = useCallback((id) => {
        const idx = songs.findIndex(s => s.id === id);
        if (idx === -1) return;
        const target = songs[idx];
        setSongs(prev => prev.filter(s => s.id !== id));
        syncDb('songs', db => db.from('songs').delete().eq('id', String(id)).eq('server_id', String(serverId)));
        trafficTracker.track('song_delete', { serverId, path: '/songs', actor: currentUser?.name || 'guest', detail: target.title });
        addToast(`'${target.title}' 추천곡이 삭제되었습니다.`, () => {
            setSongs(prev => {
                if (prev.some(s => s.id === target.id)) return prev;
                const copy = [...prev];
                copy.splice(Math.min(idx, copy.length), 0, target);
                return copy;
            });
            syncDb('songs', db => db.from('songs').upsert([dbMappers.fromSong(target, serverId)]));
            addToast('추천곡이 복구되었습니다.');
        });
    }, [serverId, songs, setSongs, addToast, syncDb]);

    const handleDeleteNotice = useCallback((id) => {
        const idx = notices.findIndex(n => n.id === id);
        if (idx === -1) return;
        const target = notices[idx];
        setNotices(prev => prev.filter(n => n.id !== id));
        syncDb('notices', db => db.from('notices').delete().eq('id', String(id)).eq('server_id', String(serverId)));
        addToast('소식이 삭제되었습니다.', () => {
            setNotices(prev => {
                if (prev.some(n => n.id === target.id)) return prev;
                const copy = [...prev];
                copy.splice(Math.min(idx, copy.length), 0, target);
                return copy;
            });
            syncDb('notices', db => db.from('notices').upsert([dbMappers.fromNotice(target, serverId)]));
            addToast('소식이 복구되었습니다.');
        });
    }, [serverId, notices, setNotices, addToast, syncDb]);

    const handleSetCoordSlot = useCallback((groupId, key, memberName, mode) => {
        const targetGroup = coordinationsRef.current.find(g => g.id === groupId);
        if (!targetGroup) return;
        const slots = targetGroup.slots || {};
        const current = slots[key] || [];
        const exists = current.includes(memberName);
        if (mode === 'add' && exists) return;
        if (mode === 'remove' && !exists) return;
        const updated = mode === 'add' ? [...current, memberName] : current.filter(u => u !== memberName);
        const nextSlots = { ...slots, [key]: updated };
        setCoordinations(prev => prev.map(g => g.id === groupId ? { ...g, slots: nextSlots } : g));
        syncDb('coordinations', db => db.from('coordinations').update({ slots: nextSlots }).eq('id', String(groupId)).eq('server_id', String(serverId)));
        trafficTracker.track('coord_update', { serverId, path: '/coordinate', actor: memberName, detail: `${targetGroup.name} · ${key}` });
    }, [serverId, setCoordinations, syncDb]);

    const renderSubView = () => {
        switch (view) {
            case 'timeline':
                return (
                    <div className="animate-fade-in space-y-10 pb-20">
                        {!onboardingDismissed && (
                            <OnboardingBanner onOpenHelp={() => setIsHelpOpen(true)} onDismiss={() => setOnboardingDismissed(true)} />
                        )}
                        <section className={`max-w-7xl mx-auto px-4 md:px-8 ${onboardingDismissed ? 'pt-8 md:pt-12' : 'pt-4'}`}>
                            <div className="grid grid-cols-1 xl:grid-cols-4 gap-8 md:gap-10">
                                <div className="xl:col-span-3">
                                    <SectionHeader title="합주실 예약 캘린더" icon="calendar-days" subtitle="날짜를 선택해 합주 일정을 적어두고, 일정 조율 추천 날짜를 확인하세요." />
                                    <TimetableSection
                                        reservations={reservations}
                                        recommendation={recommendation}
                                        onDeleteReservation={handleDeleteReservation}
                                        onAddReservationForDate={(dateKey) => {
                                            setTempRes({
                                                id: helpers.generateId(),
                                                date: dateKey || helpers.getDateOffsetStr(0),
                                                time: '19:00 ~ 21:00',
                                                title: '',
                                                name: currentUser?.name || '',
                                                color: helpers.getRandomColor()
                                            });
                                            setIsResModalOpen(true);
                                        }}
                                    />
                                </div>
                                <div className="xl:col-span-1">
                                    <SectionHeader title="나의 메시지" icon="message-square" subtitle="채널에 바로 입장하세요." />
                                    <div className="h-[300px] xl:h-[650px]">
                                        <ChatPreview joinedRooms={joinedRooms} messages={messages} onEnterRoom={id => navigate('chat_room', id)} onSeeAll={() => navigate('chat_list')} />
                                    </div>
                                </div>
                            </div>
                        </section>
                    </div>
                );
            case 'coordinate':
                return (
                    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12 pb-20">
                        <CoordinationSection
                            coordinations={coordinations}
                            newestGroupId={newestCoordGroupId}
                            onAddGroup={() => setIsGroupModalOpen(true)}
                            onAddMember={(id) => { setActiveCoordGroupId(id); setIsMemberModalOpen(true); }}
                            onSetSlot={handleSetCoordSlot}
                            onGoToReservation={() => navigate('timeline')}
                        />
                    </div>
                );
            case 'notices':
                return (
                    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
                        <NoticeSection
                            notices={notices}
                            onAddNotice={() => setIsNoticeModalOpen(true)}
                            onAddComment={(id) => { setActiveNoticeId(id); setIsCommentModalOpen(true); }}
                            onDeleteNotice={handleDeleteNotice}
                            onEditNotice={(id, data) => {
                                setNotices(prev => prev.map(n => n.id === id ? {...n, ...data} : n));
                                syncDb('notices', db => db.from('notices').update({ title: data.title, content: data.content }).eq('id', String(id)).eq('server_id', String(serverId)));
                                addToast('글이 수정되었습니다.');
                            }}
                        />
                    </div>
                );
            case 'songs':
                return (
                    <SongSelectorView
                        songs={songs}
                        likedSongIds={likedSongIds}
                        currentUserName={currentUser?.name || ''}
                        onAddSong={handleAddSong}
                        onDeleteSong={handleDeleteSong}
                        onToggleLike={handleToggleSongLike}
                        onUpdateSongMeta={handleUpdateSongMeta}
                        onPlayerOpenChange={setIsSongPlayerOpen}
                    />
                );
            case 'chat_list':
                return <ChatMainView rooms={chatRooms} joinedIds={joinedRoomIds} onJoin={id => { setJoinedRoomIds(prev => prev.includes(id) ? prev : [...prev, id]); addToast('채널에 참여했습니다.'); }} onEnter={id => navigate('chat_room', id)} />;
            case 'chat_room':
                return activeChatId && <ChatRoomView room={chatRooms.find(r => r.id === activeChatId)} currentUserName={currentUser?.name || ''} messages={messages[activeChatId] || []} onSendMessage={(id, t) => {
                    if (!security.allowRate('chat_send', 6, 5000)) {
                        addToast('메시지를 너무 빠르게 보내고 있습니다. 잠시 후 다시 시도해 주세요.');
                        return;
                    }
                    const safeText = security.clampText(t, 500);
                    if (!safeText) return;
                    const senderName = security.clampText(currentUser?.name || '나', 30);
                    const msg = { id: helpers.generateId(), sender: senderName, text: safeText, time: Date.now() };
                    setMessages(prev => ({...prev, [id]: [...(prev[id]||[]), msg]}));
                    syncDb('messages', db => db.from('messages').insert([{ id: msg.id, server_id: String(serverId), room_id: id, sender: msg.sender, text: msg.text, time: msg.time }]));
                    trafficTracker.track('chat_send', { serverId, path: `/chat/${id}`, actor: senderName, detail: safeText.slice(0, 40) });
                }} onBack={() => navigate('chat_list')} />;
            default:
                return null;
        }
    };

    return (
        <>
            {view === 'home' ? (
                <div className="min-h-screen flex flex-col">
                    <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                        <HomeView
                            server={server}
                            onExitServer={onExitServer}
                            onNavigate={navigate}
                            onOpenHelp={() => setIsHelpOpen(true)}
                            currentUser={currentUser}
                            onLogin={handleGuestLogin}
                            onLogout={handleGuestLogout}
                            onAdminAccess={onAdminAccess}
                            recommendation={recommendation}
                            counts={{
                                reservations: reservations.length,
                                coordinations: coordinations.length,
                                songs: songs.length,
                                notices: notices.length,
                                joinedRooms: joinedRooms.length
                            }}
                        />
                    </main>
                    <footer className="border-t border-white/[0.07] py-10 safe-bottom text-center text-[#7A7A80]">
                        <p className="text-xs font-medium tracking-tight">모든 뮤지션을 위하여.</p>
                    </footer>
                </div>
            ) : (
                <div className="min-h-screen flex">
                    <Sidebar
                        server={server}
                        onExitServer={onExitServer}
                        currentView={view}
                        onNavigate={navigate}
                        onOpenHelp={() => setIsHelpOpen(true)}
                        isMobileOpen={isMobileMenuOpen}
                        onCloseMobile={() => setIsMobileMenuOpen(false)}
                        currentUser={currentUser}
                        onLogout={handleGuestLogout}
                    />
                    <div className="flex-1 min-w-0 flex flex-col min-h-screen">
                        <MobileTopBar
                            currentView={view}
                            onOpenMenu={() => setIsMobileMenuOpen(true)}
                            onNavigate={navigate}
                            onOpenHelp={() => setIsHelpOpen(true)}
                        />
                        <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                            {renderSubView()}
                        </main>
                        <footer
                            className="border-t border-white/[0.07] py-10 safe-bottom text-center text-[#7A7A80]"
                            style={view === 'songs' && isSongPlayerOpen ? { paddingBottom: 'calc(13rem + env(safe-area-inset-bottom, 0px))' } : undefined}
                        >
                            <div className="mb-2 flex items-center justify-center space-x-2">
                                <div className="w-7 h-7 bg-white/[0.08] border border-white/[0.1] rounded-lg flex items-center justify-center"><Icon name="mic-2" className="w-3.5 h-3.5 text-[#F5F5F7]" /></div>
                                <span className="text-sm font-medium text-[#F5F5F7]">{server.name}</span>
                            </div>
                            <p className="text-xs font-medium tracking-tight">모든 뮤지션을 위하여.</p>
                        </footer>
                    </div>
                </div>
            )}
            {isResModalOpen && tempRes && <ReservationModal tempData={tempRes} onSave={d => { setReservations(prev => [...prev, d]); syncDb('reservations', db => db.from('reservations').upsert([dbMappers.fromReservation(d, serverId)])); trafficTracker.track('reservation_add', { serverId, path: '/timeline', actor: d.name || currentUser?.name || 'guest', detail: `${d.date} · ${d.title}` }); setIsResModalOpen(false); addToast('예약이 완료되었습니다.'); }} onClose={() => setIsResModalOpen(false)} />}
            {isGroupModalOpen && <GroupModal onSave={n => { const newGroup = {id: helpers.generateId(), name: n, members: [], slots: {}}; setCoordinations(prev => [newGroup, ...prev]); setNewestCoordGroupId(newGroup.id); syncDb('coordinations', db => db.from('coordinations').upsert([dbMappers.fromCoordination(newGroup, serverId)])); setIsGroupModalOpen(false); addToast('팀이 추가되었습니다.'); }} onClose={() => setIsGroupModalOpen(false)} />}
            {isMemberModalOpen && <MemberModal onSave={n => {
                const targetGroup = coordinationsRef.current.find(g => g.id === activeCoordGroupId);
                if (!targetGroup) {
                    setIsMemberModalOpen(false);
                    return;
                }
                if ((targetGroup.members || []).some(m => m.name === n)) {
                    addToast('이미 같은 이름의 멤버가 있습니다.');
                    return;
                }
                const nextMembers = [...(targetGroup.members || []), { name: n, color: helpers.getRandomColor() }];
                setCoordinations(prev => prev.map(g => g.id === activeCoordGroupId ? { ...g, members: nextMembers } : g));
                syncDb('coordinations', db => db.from('coordinations').update({ members: nextMembers }).eq('id', String(targetGroup.id)).eq('server_id', String(serverId)));
                setIsMemberModalOpen(false);
                addToast('멤버가 초대되었습니다.');
            }} onClose={() => setIsMemberModalOpen(false)} />}
            {isNoticeModalOpen && <NoticeModal onSave={d => { const newNotice = {...d, id: helpers.generateId(), comments:[]}; setNotices(prev => [newNotice, ...prev]); syncDb('notices', db => db.from('notices').upsert([dbMappers.fromNotice(newNotice, serverId)])); trafficTracker.track('notice_add', { serverId, path: '/notices', actor: currentUser?.name || 'guest', detail: newNotice.title }); setIsNoticeModalOpen(false); addToast('글이 등록되었습니다.'); }} onClose={() => setIsNoticeModalOpen(false)} />}
            {isCommentModalOpen && <CommentModal onSave={t => {
                const targetNotice = noticesRef.current.find(nt => nt.id === activeNoticeId);
                if (!targetNotice) {
                    setIsCommentModalOpen(false);
                    return;
                }
                const nextComments = [...(targetNotice.comments || []), { name: currentUser?.name || '익명 뮤지션', text: t, time: Date.now() }];
                setNotices(prev => prev.map(nt => nt.id === activeNoticeId ? { ...nt, comments: nextComments } : nt));
                syncDb('notices', db => db.from('notices').update({ comments: nextComments }).eq('id', String(targetNotice.id)).eq('server_id', String(serverId)));
                trafficTracker.track('comment_add', { serverId, path: '/notices', actor: currentUser?.name || 'guest', detail: `${targetNotice.title} 댓글` });
                setIsCommentModalOpen(false);
                addToast('댓글이 등록되었습니다.');
            }} onClose={() => setIsCommentModalOpen(false)} />}
            {isHelpOpen && <HelpModal onClose={() => setIsHelpOpen(false)} />}
        </>
    );
};

// --- 8. Root App (서버 목록 로비 + 워크스페이스 + 어드민 라우팅) ---
const App = () => {
    const [servers, setServers] = useStorage('band_servers', []);
    const [activeServerId, setActiveServerId] = useStorage('band_active_server_id', null);
    const [isAdminOpen, setIsAdminOpen] = useState(false);
    const [onlineCount, setOnlineCount] = useState(1);
    const [toasts, setToasts] = useState([]);
    const [serverDbStatus, setServerDbStatus] = useState(() => supabaseClient ? 'loading' : 'local');
    const [isRefreshingServers, setIsRefreshingServers] = useState(false);
    const serversTableDisabledRef = useRef(false);
    const serversRef = useRef(servers);
    serversRef.current = servers;

    const addToast = useCallback((msg, onUndo = null) => {
        const id = helpers.generateId();
        setToasts(prev => [...prev, { id, msg, onUndo }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), onUndo ? 5000 : 3000);
    }, []);

    const activeServer = useMemo(() => servers.find(s => s.id === activeServerId) || null, [servers, activeServerId]);

    useEffect(() => {
        if (!activeServer && !isAdminOpen) {
            document.title = '밴드 서버 선택';
            trafficTracker.track('page_view', { path: '/', actor: 'visitor', detail: '서버 선택 로비' });
        }
    }, [activeServer, isAdminOpen]);

    // 실시간 동시 접속자 Presence 추적
    useEffect(() => {
        if (!supabaseClient) return;
        const sessionKey = `sess-${helpers.generateId()}`;
        const channel = supabaseClient.channel('band-online-presence', {
            config: { presence: { key: sessionKey } }
        });
        channel
            .on('presence', { event: 'sync' }, () => {
                const state = channel.presenceState();
                const cnt = Object.keys(state || {}).length;
                setOnlineCount(Math.max(1, cnt));
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    try {
                        await channel.track({ online_at: new Date().toISOString() });
                    } catch (e) {}
                }
            });
        return () => {
            supabaseClient.removeChannel(channel);
        };
    }, []);

    const loadServersFromDb = useCallback(async (showFeedback = false) => {
        if (!supabaseClient) {
            setServerDbStatus('local');
            return false;
        }
        setIsRefreshingServers(true);
        try {
            const { data, error } = await supabaseClient
                .from('servers')
                .select('*')
                .order('created_at', { ascending: false });
            if (error) {
                if (isDbSetupError(error)) {
                    serversTableDisabledRef.current = true;
                    setServerDbStatus('setup_needed');
                    if (showFeedback) {
                        addToast('서버 목록을 확인했습니다.');
                    }
                } else {
                    console.error('Supabase 서버 목록 로드 오류:', error);
                    if (showFeedback) addToast('서버 목록을 불러오지 못했습니다.');
                }
                return false;
            }
            serversTableDisabledRef.current = false;
            setServerDbStatus('connected');
            if (Array.isArray(data)) {
                setServers(data.map(dbMappers.toServer));
            }
            if (showFeedback) addToast('DB에서 최신 서버 목록을 불러왔습니다.');
            return true;
        } catch (err) {
            console.warn('Supabase 서버 목록 연결 실패 (로컬 모드 사용):', err);
            if (showFeedback) addToast('DB 연결에 실패했습니다.');
            return false;
        } finally {
            setIsRefreshingServers(false);
        }
    }, [setServers, addToast]);

    // 최초 로드 및 서버 목록 화면 복귀 시 DB에서 최신 서버 목록 조회
    useEffect(() => {
        if (!supabaseClient) return;
        if (!activeServer) {
            loadServersFromDb(false);
        }
    }, [activeServer, loadServersFromDb]);

    // DB 연결 시 다른 사용자가 생성/삭제한 서버를 실시간으로 목록에 반영
    useEffect(() => {
        if (!supabaseClient || serverDbStatus !== 'connected') return;
        const channel = supabaseClient
            .channel('public-servers-sync')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'servers' }, (payload) => {
                if (payload.eventType === 'INSERT' && payload.new) {
                    const added = dbMappers.toServer(payload.new);
                    setServers(prev => prev.some(s => s.id === added.id) ? prev : [added, ...prev]);
                } else if (payload.eventType === 'UPDATE' && payload.new) {
                    const updated = dbMappers.toServer(payload.new);
                    setServers(prev => prev.map(s => s.id === updated.id ? updated : s));
                } else if (payload.eventType === 'DELETE' && payload.old) {
                    setServers(prev => prev.filter(s => s.id !== payload.old.id));
                }
            })
            .subscribe();
        return () => {
            supabaseClient.removeChannel(channel);
        };
    }, [serverDbStatus, setServers]);

    const handleEnterServer = useCallback((srv) => {
        setActiveServerId(srv.id);
        setIsAdminOpen(false);
        window.history.replaceState({ view: 'home', activeChatId: null }, '', '/');
        trafficTracker.track('server_enter', { serverId: srv.id, path: '/', actor: 'visitor', detail: `${srv.name} 입장` });
        addToast(`'${srv.name}' 서버에 입장했습니다.`);
    }, [setActiveServerId, addToast]);

    const handleOpenAdmin = useCallback(() => {
        setIsAdminOpen(true);
        window.scrollTo({ top: 0, behavior: 'auto' });
        addToast('관리자 콘솔에 접속했습니다.');
    }, [addToast]);

    const handleCreateServer = useCallback(async (name, options = {}) => {
        const trimmedName = security.clampText(String(name || '').trim(), 40);
        if (!trimmedName) return { error: '서버 제목을 입력해 주세요.' };
        if (!options.stayInAdmin && !security.allowRate('server_create', 4, 60000)) {
            return { error: '서버 생성이 너무 빈번합니다. 잠시 후 다시 시도해 주세요.' };
        }

        if (serversRef.current.some(s => String(s.name || '').trim() === trimmedName)) {
            return { error: `이미 '${trimmedName}' 이름의 서버가 목록에 있습니다.` };
        }

        const id = `srv-${helpers.generateId()}`;
        const newServer = {
            id,
            code: id.toUpperCase(),
            name: trimmedName,
            createdAt: Date.now()
        };

        let savedToDb = false;
        if (supabaseClient) {
            try {
                const { data: dupCheck, error: dupErr } = await supabaseClient
                    .from('servers')
                    .select('id')
                    .eq('name', trimmedName)
                    .limit(1);
                if (dupErr && isDbSetupError(dupErr)) {
                    serversTableDisabledRef.current = true;
                    setServerDbStatus('setup_needed');
                } else if (!dupErr && Array.isArray(dupCheck) && dupCheck.length > 0) {
                    serversTableDisabledRef.current = false;
                    setServerDbStatus('connected');
                    await loadServersFromDb(false);
                    return { error: `이미 '${trimmedName}' 이름의 서버가 목록에 있습니다.` };
                } else if (!dupErr) {
                    const { data: inserted, error: insertErr } = await supabaseClient
                        .from('servers')
                        .insert([dbMappers.fromServer(newServer)])
                        .select()
                        .single();
                    if (insertErr) {
                        if (isDbSetupError(insertErr)) {
                            serversTableDisabledRef.current = true;
                            setServerDbStatus('setup_needed');
                        } else {
                            console.error('Supabase 서버 저장 오류:', insertErr);
                            return { error: 'DB에 서버를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
                        }
                    } else if (inserted) {
                        savedToDb = true;
                        serversTableDisabledRef.current = false;
                        setServerDbStatus('connected');
                    }
                }
            } catch (e) {
                console.warn('Supabase 서버 저장 건너뜀 (로컬 생성):', e);
            }
        }

        setServers(prev => prev.some(s => s.id === newServer.id) ? prev : [newServer, ...prev]);
        trafficTracker.track('server_create', { serverId: newServer.id, path: '/', actor: options.stayInAdmin ? 'admin' : 'visitor', detail: `${newServer.name} 생성` });
        if (!options.stayInAdmin) {
            setActiveServerId(newServer.id);
            window.history.replaceState({ view: 'home', activeChatId: null }, '', '/');
        }
        if (savedToDb) {
            addToast(`'${newServer.name}' 서버가 생성되어 전체 목록에 공유되었습니다.`);
        } else {
            addToast(`'${newServer.name}' 서버가 생성되었습니다.`);
        }
        return { ok: true };
    }, [setServers, setActiveServerId, addToast, loadServersFromDb]);

    const handleRenameServer = useCallback(async (id, nextName) => {
        const trimmed = String(nextName || '').trim();
        if (!trimmed) return;
        setServers(prev => prev.map(s => s.id === id ? { ...s, name: trimmed } : s));
        if (supabaseClient && !serversTableDisabledRef.current) {
            try {
                await supabaseClient.from('servers').update({ name: trimmed }).eq('id', String(id));
            } catch (e) {}
        }
        addToast(`서버 이름이 '${trimmed}'(으)로 변경되었습니다.`);
    }, [setServers, addToast]);

    const handlePurgeServer = useCallback(async (id, name = '') => {
        setServers(prev => prev.filter(s => s.id !== id));
        if (activeServerId === id) setActiveServerId(null);
        // 로컬 서버 데이터 키 일괄 삭제
        try {
            const prefix = `band_s_${id}_`;
            const keysToRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(prefix)) keysToRemove.push(k);
            }
            keysToRemove.forEach(k => localStorage.removeItem(k));
        } catch (e) {}
        // Supabase 연관 데이터 일괄 삭제
        if (supabaseClient) {
            const childTables = ['reservations', 'coordinations', 'songs', 'notices', 'messages'];
            await Promise.all([
                ...childTables.map(tbl => Promise.resolve(supabaseClient.from(tbl).delete().eq('server_id', String(id))).catch(() => {})),
                Promise.resolve(supabaseClient.from('servers').delete().eq('id', String(id))).catch(() => {})
            ]);
        }
        trafficTracker.track('server_delete', { serverId: id, path: '/admin', actor: 'admin', detail: `${name || id} 완전 삭제` });
        addToast(`'${name || id}' 서버와 관련 데이터가 삭제되었습니다.`);
    }, [activeServerId, setServers, setActiveServerId, addToast]);

    const handleExitServer = useCallback(() => {
        setActiveServerId(null);
        window.history.pushState({}, '', '/');
        window.scrollTo({ top: 0, behavior: 'auto' });
        addToast('서버 목록으로 돌아왔습니다.');
    }, [setActiveServerId, addToast]);

    const handleRemoveServer = useCallback((id) => {
        const idx = serversRef.current.findIndex(s => s.id === id);
        if (idx === -1) return;
        const target = serversRef.current[idx];
        setServers(prev => prev.filter(s => s.id !== id));
        if (activeServerId === id) setActiveServerId(null);
        if (supabaseClient && !serversTableDisabledRef.current) {
            supabaseClient.from('servers').delete().eq('id', String(id)).then(({ error }) => {
                if (error && isDbSetupError(error)) {
                    serversTableDisabledRef.current = true;
                    setServerDbStatus('setup_needed');
                }
            }).catch(() => {});
        }
        addToast(`'${target.name}' 서버가 목록에서 삭제되었습니다.`, () => {
            setServers(prev => {
                if (prev.some(s => s.id === target.id)) return prev;
                const copy = [...prev];
                copy.splice(Math.min(idx, copy.length), 0, target);
                return copy;
            });
            if (supabaseClient && !serversTableDisabledRef.current) {
                Promise.resolve(supabaseClient.from('servers').upsert([dbMappers.fromServer(target)])).catch(() => {});
            }
            addToast('서버가 복구되었습니다.');
        });
    }, [activeServerId, setServers, setActiveServerId, addToast]);

    return (
        <div className="min-h-screen bg-transparent text-[#F5F5F7] font-normal">
            <a href="#main-content" className="skip-link">본문으로 바로가기</a>
            {isAdminOpen ? (
                <AdminDashboardView
                    servers={servers}
                    onlineCount={onlineCount}
                    onClose={() => setIsAdminOpen(false)}
                    onEnterServer={handleEnterServer}
                    onCreateServer={handleCreateServer}
                    onRenameServer={handleRenameServer}
                    onPurgeServer={handlePurgeServer}
                    onRefreshGlobalServers={() => loadServersFromDb(false)}
                    addToast={addToast}
                />
            ) : activeServer ? (
                <BandWorkspace
                    key={activeServer.id}
                    server={activeServer}
                    onExitServer={handleExitServer}
                    onAdminAccess={handleOpenAdmin}
                    addToast={addToast}
                />
            ) : (
                <ServerLobbyView
                    servers={servers}
                    dbStatus={serverDbStatus}
                    isRefreshing={isRefreshingServers}
                    onRefresh={() => loadServersFromDb(true)}
                    onEnterServer={handleEnterServer}
                    onCreateServer={handleCreateServer}
                />
            )}
            <div className="toast-container">
                {toasts.map(t => (
                    <div key={t.id} className="toast" role="status" aria-live="polite">
                        <span>{t.msg}</span>
                        {t.onUndo && (
                            <button
                                onClick={() => {
                                    t.onUndo();
                                    setToasts(prev => prev.filter(item => item.id !== t.id));
                                }}
                                className="px-3 py-1 bg-[#30D158] hover:bg-[#38e063] text-black rounded-full text-xs font-medium transition-colors flex items-center space-x-1 shrink-0"
                            >
                                <Icon name="rotate-ccw" className="w-3 h-3" />
                                <span>되돌리기</span>
                            </button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<ErrorBoundary><App /></ErrorBoundary>);
