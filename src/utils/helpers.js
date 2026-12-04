export const THEME_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#06b6d4', '#f97316', '#84cc16'];
export const CALENDAR_DAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const STYLES = {
    card: 'apple-glass rounded-[1.75rem] overflow-hidden transition-all duration-300',
    input: 'w-full bg-white/[0.06] border border-white/[0.12] rounded-xl px-4 py-3 text-sm font-normal text-[#F5F5F7] focus:border-[#6EE7B7]/80 focus:bg-white/[0.08] outline-none transition-all placeholder:text-[#7A7A80] min-h-[44px]',
    buttonPrimary: 'bg-[#F5F5F7] text-black rounded-full text-sm font-medium shadow-lg shadow-black/25 hover:bg-white transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]',
    buttonAccent: 'bg-[#6EE7B7] text-[#042117] rounded-full text-sm font-semibold shadow-lg shadow-[#6EE7B7]/20 hover:bg-[#A7F3D0] transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]',
    buttonSecondary: 'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.12] rounded-full text-sm font-medium hover:bg-white/[0.14] transition-all active:scale-[0.98] min-h-[44px]',
    sectionTitle: 'apple-section-title',
    label: 'block text-xs font-medium text-[#A1A1A6] tracking-tight mb-1.5 ml-0.5'
};

export const formatDateKey = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const getDateOffsetStr = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return formatDateKey(d);
};

export const normalizeCoordSlots = (rawSlots) => {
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

// "19:00 ~ 21:00" 또는 "19:00-21:00" 문자열을 [시작분, 종료분]으로 파싱
export const parseTimeRangeMinutes = (timeStr) => {
    const str = String(timeStr || '').trim();
    const match = str.match(/(\d{1,2})\s*:\s*(\d{2})\s*[~\-–—]\s*(\d{1,2})\s*:\s*(\d{2})/);
    if (!match) return null;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    if (start < 0 || start > 1440 || end < 0 || end > 1440 || end <= start) return null;
    return [start, end];
};

export const findOverlappingReservations = (reservations, date, timeStr, excludeId = null) => {
    if (!date) return [];
    const targetRange = parseTimeRangeMinutes(timeStr);
    return (reservations || []).filter(r => {
        if (excludeId && String(r.id) === String(excludeId)) return false;
        if (r.date !== date) return false;
        const existingRange = parseTimeRangeMinutes(r.time);
        if (targetRange && existingRange) {
            return targetRange[0] < existingRange[1] && existingRange[0] < targetRange[1];
        }
        return Boolean(timeStr && r.time && String(timeStr).trim() === String(r.time).trim());
    });
};

export const normalizeSongKey = (title, artist) => {
    const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, '');
    return `${norm(title)}::${norm(artist)}`;
};

export const helpers = {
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
    findOverlappingReservations,
    normalizeSongKey,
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
