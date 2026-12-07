export const THEME_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#06b6d4', '#f97316', '#84cc16'];
export const CALENDAR_DAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const TIME_PRESETS = [
    { id: 'all', label: '종일', range: '시간 무관', defaultTime: '19:00 ~ 21:00' },
    { id: 'morning', label: '오전', range: '09~12시', defaultTime: '10:00 ~ 12:00' },
    { id: 'afternoon', label: '오후', range: '13~18시', defaultTime: '14:00 ~ 17:00' },
    { id: 'evening', label: '저녁', range: '18~23시', defaultTime: '19:00 ~ 21:00' }
];

export const STYLES = {
    card: 'apple-glass rounded-2xl overflow-hidden transition-all duration-300',
    input: 'w-full bg-[#F5F5F7] border border-black/[0.08] rounded-xl px-4 py-3 text-sm font-normal text-[#1D1D1F] focus:border-[#10B981] focus:bg-white focus:ring-2 focus:ring-[#6EE7B7]/40 outline-none transition-all placeholder:text-[#86868B] min-h-[44px]',
    buttonPrimary: 'bg-[#1D1D1F] text-white rounded-xl text-sm font-medium hover:bg-[#333336] transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]',
    buttonAccent: 'bg-[#6EE7B7] text-[#052E1E] rounded-xl text-sm font-semibold hover:bg-[#5EEAD4] shadow-sm shadow-[#10B981]/15 transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]',
    buttonSecondary: 'bg-[#E8E8ED] text-[#1D1D1F] rounded-xl text-sm font-medium hover:bg-[#DCDCE2] transition-all active:scale-[0.98] min-h-[44px]',
    sectionTitle: 'apple-section-title',
    label: 'block text-xs font-medium text-[#6E6E73] tracking-tight mb-1.5 ml-0.5'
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
    const nonMetaKeys = keys.filter(k => !k.startsWith('__'));
    if (nonMetaKeys.length === 0 || nonMetaKeys.some(k => /^\d{4}-\d{2}-\d{2}$/.test(k))) return rawSlots;
    const migrated = {};
    keys.forEach(k => {
        if (k.startsWith('__')) migrated[k] = rawSlots[k];
    });
    Object.entries(rawSlots).forEach(([k, members], i) => {
        if (k.startsWith('__')) return;
        const offset = (parseInt(k.split('-')[0], 10) || i) % 7 + 1;
        const dk = getDateOffsetStr(offset);
        const merged = new Set([...(migrated[dk] || []), ...(Array.isArray(members) ? members : [])]);
        migrated[dk] = Array.from(merged);
    });
    return migrated;
};

export const isMemberCoordRow = (row) => Boolean(
    row && (String(row.id || '').startsWith('schedm:') || Boolean(row?.slots?.__member))
);

export const getMemberCoordRowOwner = (row) => {
    if (!row) return '';
    const fromSlots = typeof row?.slots?.__member === 'string' ? row.slots.__member.trim() : '';
    if (fromSlots) return fromSlots;
    const fromCreatedBy = typeof row.createdBy === 'string' ? row.createdBy.trim() : (typeof row.created_by === 'string' ? row.created_by.trim() : '');
    if (fromCreatedBy) return fromCreatedBy;
    const idStr = String(row.id || '');
    if (idStr.startsWith('schedm:')) {
        const parts = idStr.split(':');
        if (parts.length >= 3) return parts.slice(2).join(':').trim();
    }
    return typeof row.name === 'string' ? row.name.trim() : '';
};

export const mergeCoordinationRows = (rows = [], canonicalId = '', serverName = '') => {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const legacyRows = [];
    const memberRowsByOwner = new Map();

    list.forEach(row => {
        if (isMemberCoordRow(row)) {
            const owner = getMemberCoordRowOwner(row);
            if (!owner) return;
            const prev = memberRowsByOwner.get(owner);
            const prevTs = Number(prev?.slots?.__updatedAt) || 0;
            const nextTs = Number(row?.slots?.__updatedAt) || 0;
            if (!prev || nextTs >= prevTs) {
                memberRowsByOwner.set(owner, row);
            }
        } else {
            legacyRows.push(row);
        }
    });

    const slotsByDate = {};
    const timesByDate = {};
    const memberColorMap = {};

    // 1) 기존 공용 보드(legacy row) 데이터 로드
    legacyRows.forEach(row => {
        (Array.isArray(row.members) ? row.members : []).forEach(m => {
            if (m?.name && !memberColorMap[m.name]) {
                memberColorMap[m.name] = m.color || helpers.getColorForKey(m.name);
            }
        });
        const rawSlots = row.slots || {};
        Object.entries(rawSlots).forEach(([dk, arr]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !Array.isArray(arr)) return;
            if (!slotsByDate[dk]) slotsByDate[dk] = [];
            arr.forEach(name => {
                if (name && !slotsByDate[dk].includes(name)) slotsByDate[dk].push(name);
            });
        });
        const rawTimes = rawSlots.__times && typeof rawSlots.__times === 'object' ? rawSlots.__times : {};
        Object.entries(rawTimes).forEach(([dk, perMember]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !perMember || typeof perMember !== 'object') return;
            if (!timesByDate[dk]) timesByDate[dk] = {};
            Object.entries(perMember).forEach(([mName, pref]) => {
                if (mName && pref && typeof pref === 'object') {
                    timesByDate[dk][mName] = pref;
                }
            });
        });
    });

    // 2) 멤버별 독립 행(schedm:*)을 해당 멤버의 최신 권위 데이터로 오버레이 (타인 데이터 절대 침범 없음)
    memberRowsByOwner.forEach((row, owner) => {
        // 기존 legacy row에 남아 있던 이 멤버의 흔적만 제거
        Object.keys(slotsByDate).forEach(dk => {
            slotsByDate[dk] = slotsByDate[dk].filter(n => n !== owner);
            if (slotsByDate[dk].length === 0) delete slotsByDate[dk];
        });
        Object.keys(timesByDate).forEach(dk => {
            if (timesByDate[dk] && owner in timesByDate[dk]) {
                delete timesByDate[dk][owner];
                if (Object.keys(timesByDate[dk]).length === 0) delete timesByDate[dk];
            }
        });

        const ownerMeta = (Array.isArray(row.members) ? row.members : []).find(m => m?.name === owner);
        memberColorMap[owner] = ownerMeta?.color || memberColorMap[owner] || helpers.getColorForKey(owner);

        const rawSlots = row.slots || {};
        Object.entries(rawSlots).forEach(([dk, arr]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !Array.isArray(arr) || arr.length === 0) return;
            if (!slotsByDate[dk]) slotsByDate[dk] = [];
            if (!slotsByDate[dk].includes(owner)) slotsByDate[dk].push(owner);
        });
        const rawTimes = rawSlots.__times && typeof rawSlots.__times === 'object' ? rawSlots.__times : {};
        Object.entries(rawTimes).forEach(([dk, perMember]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dk) || !perMember || typeof perMember !== 'object') return;
            const pref = perMember[owner];
            if (pref && typeof pref === 'object' && slotsByDate[dk]?.includes(owner)) {
                if (!timesByDate[dk]) timesByDate[dk] = {};
                timesByDate[dk][owner] = pref;
            }
        });
    });

    const activeMemberSet = new Set();
    Object.values(slotsByDate).forEach(arr => {
        arr.forEach(n => { if (n) activeMemberSet.add(n); });
    });

    const mergedSlots = { ...slotsByDate };
    if (Object.keys(timesByDate).length > 0) {
        mergedSlots.__times = timesByDate;
    }

    const mergedMembers = Array.from(activeMemberSet).map(name => ({
        name,
        color: memberColorMap[name] || helpers.getColorForKey(name)
    }));

    const firstLegacy = legacyRows[0];
    return {
        id: canonicalId || firstLegacy?.id || 'schedule',
        name: serverName || firstLegacy?.name || '',
        createdBy: firstLegacy?.createdBy || '',
        members: mergedMembers,
        slots: mergedSlots
    };
};

export const mergeIncomingCoordRows = (prevList = [], incomingList = [], { replaceSnapshot = false, pendingIds = null } = {}) => {
    const prevArr = Array.isArray(prevList) ? prevList.filter(Boolean) : [];
    const incArr = Array.isArray(incomingList) ? incomingList.filter(Boolean) : [];
    const pendingSet = pendingIds instanceof Set ? pendingIds : new Set();

    const prevMap = new Map(prevArr.map(r => [String(r.id), r]));
    const nextMap = replaceSnapshot ? new Map() : new Map(prevMap);

    incArr.forEach(inc => {
        const id = String(inc.id || '');
        if (!id) return;
        const local = prevMap.get(id);
        if (local) {
            const localTs = Number(local?.slots?.__updatedAt) || 0;
            const incTs = Number(inc?.slots?.__updatedAt) || 0;
            // 로컬에 아직 저장 중인 행이거나, 로컬 타임스탬프가 더 최신이면 오래된 원격 응답으로 덮어쓰지 않음
            if (pendingSet.has(id) || (localTs > 0 && incTs < localTs)) {
                nextMap.set(id, local);
                return;
            }
        }
        nextMap.set(id, inc);
    });

    if (replaceSnapshot) {
        // 스냅샷 동기화 시 아직 DB 커밋 중인 로컬 행(pending)은 절대 유실시키지 않음
        prevArr.forEach(local => {
            const id = String(local.id || '');
            if (id && pendingSet.has(id) && !nextMap.has(id)) {
                nextMap.set(id, local);
            }
        });
    }

    return Array.from(nextMap.values());
};

export const getMemberTimePref = (slots, dateKey, memberName) => {
    const raw = slots?.__times?.[dateKey]?.[memberName];
    if (!raw || typeof raw !== 'object') return { presets: ['all'], custom: '' };
    const presets = Array.isArray(raw.presets) && raw.presets.length > 0 ? raw.presets : [];
    const custom = typeof raw.custom === 'string' ? raw.custom.trim() : '';
    if (presets.length === 0 && !custom) return { presets: ['all'], custom: '' };
    return { presets, custom };
};

export const formatMemberTimePref = (pref) => {
    if (!pref) return '종일';
    const labels = [];
    const presetMap = { all: '종일', morning: '오전', afternoon: '오후', evening: '저녁' };
    (pref.presets || []).forEach(p => {
        if (presetMap[p]) labels.push(presetMap[p]);
    });
    if (pref.custom) labels.push(pref.custom);
    return labels.length > 0 ? labels.join(' · ') : '종일';
};

export const summarizeDateTimes = (slots, dateKey) => {
    const members = Array.isArray(slots?.[dateKey]) ? slots[dateKey] : [];
    if (members.length === 0) return { bestLabel: '', bestCount: 0, suggestedTime: '19:00 ~ 21:00', breakdown: [] };
    const bucketCounts = { morning: 0, afternoon: 0, evening: 0 };
    const customTimes = [];
    let allDayCount = 0;

    members.forEach(name => {
        const pref = getMemberTimePref(slots, dateKey, name);
        const isAll = pref.presets.includes('all') || (pref.presets.length === 0 && !pref.custom);
        if (isAll) {
            allDayCount += 1;
            bucketCounts.morning += 1;
            bucketCounts.afternoon += 1;
            bucketCounts.evening += 1;
        } else {
            if (pref.presets.includes('morning')) bucketCounts.morning += 1;
            if (pref.presets.includes('afternoon')) bucketCounts.afternoon += 1;
            if (pref.presets.includes('evening')) bucketCounts.evening += 1;
        }
        if (pref.custom) customTimes.push(pref.custom);
    });

    const ordered = [
        { id: 'evening', label: '저녁 (18~23시)', count: bucketCounts.evening, defaultTime: '19:00 ~ 21:00' },
        { id: 'afternoon', label: '오후 (13~18시)', count: bucketCounts.afternoon, defaultTime: '14:00 ~ 17:00' },
        { id: 'morning', label: '오전 (09~12시)', count: bucketCounts.morning, defaultTime: '10:00 ~ 12:00' }
    ].sort((a, b) => b.count - a.count);

    if (allDayCount === members.length && customTimes.length === 0) {
        return {
            bestLabel: `종일 언제든 (${members.length}명)`,
            bestCount: members.length,
            suggestedTime: '19:00 ~ 21:00',
            breakdown: ordered
        };
    }

    const top = ordered[0];
    if (top && top.count > 0) {
        return {
            bestLabel: `${top.label} · ${top.count}명 가능`,
            bestCount: top.count,
            suggestedTime: customTimes.length === 1 && top.count <= 1 ? customTimes[0] : top.defaultTime,
            breakdown: ordered
        };
    }

    return {
        bestLabel: customTimes[0] ? `직접 입력 (${customTimes[0]})` : '',
        bestCount: members.length,
        suggestedTime: customTimes[0] || '19:00 ~ 21:00',
        breakdown: ordered
    };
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

export const getServerSlug = (server) => {
    const raw = String(server?.code || server?.id || '').trim();
    return raw ? encodeURIComponent(raw) : '';
};

export const findServerBySlug = (servers, rawSlug) => {
    if (!rawSlug) return null;
    let decoded = String(rawSlug);
    try {
        decoded = decodeURIComponent(decoded);
    } catch {}
    const lower = decoded.toLowerCase();
    return (servers || []).find(s =>
        String(s.id) === decoded || (s.code && String(s.code).toLowerCase() === lower)
    ) || null;
};

const mapServerRestToView = (rest, chatRooms = []) => {
    if (!rest || rest.length === 0) return { view: 'home', activeChatId: null };
    const head = rest[0];
    if (head === 'schedule') {
        return { view: 'schedule', activeChatId: null };
    }
    if (head === 'songs') {
        return { view: 'songs', activeChatId: null };
    }
    if (head === 'notices') {
        return { view: 'notices', activeChatId: null };
    }
    if (head === 'chat') {
        return { view: 'chat', activeChatId: null };
    }
    return { view: 'home', activeChatId: null };
};

export const parseAppLocation = (pathname, chatRooms = []) => {
    const clean = (pathname || '/').replace(/\/+$/, '') || '/';
    if (clean === '/') return { page: 'lobby', serverSlug: null, view: 'home', activeChatId: null };
    if (clean === '/admin') return { page: 'admin', serverSlug: null, view: 'home', activeChatId: null };
    if (clean.startsWith('/s/')) {
        const parts = clean.slice(3).split('/').filter(Boolean);
        const rawSlug = parts[0];
        if (!rawSlug) return { page: 'lobby', serverSlug: null, view: 'home', activeChatId: null };
        const { view, activeChatId } = mapServerRestToView(parts.slice(1), chatRooms);
        return { page: 'server', serverSlug: rawSlug, view, activeChatId };
    }
    return { page: 'lobby', serverSlug: null, view: 'home', activeChatId: null };
};

export const buildServerPath = (serverOrSlug, view = 'home', activeChatId = null) => {
    const slug = typeof serverOrSlug === 'object'
        ? getServerSlug(serverOrSlug)
        : encodeURIComponent(String(serverOrSlug || '').trim());
    if (!slug) return '/';
    const base = `/s/${slug}`;
    if (view === 'schedule') return `${base}/schedule`;
    if (view === 'notices') return `${base}/notices`;
    if (view === 'songs') return `${base}/songs`;
    if (view === 'chat' || view === 'chat_list' || view === 'chat_room') return `${base}/chat`;
    return base;
};

export const formatRelativeTime = (ts) => {
    const num = Number(ts);
    if (!num || !Number.isFinite(num) || num <= 0) return '';
    const diffSec = Math.floor((Date.now() - num) / 1000);
    if (diffSec < 60) return '방금 전';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}일 전`;
    const d = new Date(num);
    const now = new Date();
    if (d.getFullYear() === now.getFullYear()) {
        return `${d.getMonth() + 1}/${d.getDate()}`;
    }
    return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
};

export const copyText = async (text) => {
    const value = String(text ?? '');
    if (!value) return false;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(value);
            return true;
        }
    } catch {}
    try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return Boolean(ok);
    } catch {
        return false;
    }
};

export const compressImageFile = (file, maxSize = 240, quality = 0.82) => new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
        reject(new Error('이미지 파일만 업로드할 수 있습니다.'));
        return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('지원하지 않는 이미지 형식입니다.'));
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = maxSize;
                canvas.height = maxSize;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('이미지 처리에 실패했습니다.'));
                    return;
                }
                const sw = img.naturalWidth || img.width || maxSize;
                const sh = img.naturalHeight || img.height || maxSize;
                const side = Math.min(sw, sh);
                const sx = Math.max(0, (sw - side) / 2);
                const sy = Math.max(0, (sh - side) / 2);
                ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
                let out = '';
                try {
                    out = canvas.toDataURL('image/webp', quality);
                } catch {}
                if (!out || !out.startsWith('data:image/webp') || out.length > 100000) {
                    out = canvas.toDataURL('image/jpeg', Math.min(quality, 0.8));
                }
                if (out.length > 110000) {
                    out = canvas.toDataURL('image/jpeg', 0.62);
                }
                resolve(out);
            } catch (err) {
                reject(err);
            }
        };
        img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
});

export const isPlainLeftClick = (e) => Boolean(e && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey);

export const helpers = {
    getColorForKey: (key) => {
        const str = String(key ?? '');
        let hash = 0;
        for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
        return THEME_COLORS[Math.abs(hash) % THEME_COLORS.length];
    },
    generateId: () => `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    formatDateKey,
    getDateOffsetStr,
    parseTimeRangeMinutes,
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
    isMemberCoordRow,
    getMemberCoordRowOwner,
    mergeCoordinationRows,
    mergeIncomingCoordRows,
    getMemberTimePref,
    formatMemberTimePref,
    summarizeDateTimes,
    searchSongsItunes: async (term, limit = 10) => {
        const q = (term || '').trim();
        if (!q) return [];

        const fetchJsonWithTimeout = async (url, timeoutMs = 8000) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const res = await fetch(url, { signal: controller.signal });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const ct = res.headers.get('content-type') || '';
                const text = await res.text();
                if (ct.includes('text/html') || text.trim().startsWith('<')) {
                    throw new Error('Unexpected HTML response');
                }
                return JSON.parse(text);
            } finally {
                clearTimeout(timer);
            }
        };

        // 1) 동일 출처 프록시 API 우선 호출 (CORS·모바일 차단·Apple 403 회피 + Deezer 자동 폴백)
        try {
            const proxyUrl = `/api/songs/search?term=${encodeURIComponent(q)}&limit=${limit}`;
            const json = await fetchJsonWithTimeout(proxyUrl, 9000);
            if (Array.isArray(json?.results)) {
                return json.results;
            }
        } catch {}

        // 2) 프록시 미지원 개발 환경용 직접 iTunes 폴백
        const fetchStore = async (extraParams = '') => {
            const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&lang=ko_kr&limit=${limit}${extraParams}`;
            const json = await fetchJsonWithTimeout(url, 7000);
            return Array.isArray(json?.results) ? json.results : [];
        };
        let rows = [];
        try {
            rows = await fetchStore();
        } catch {}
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
    formatDistance: (meters) => {
        const n = Number(meters);
        if (!Number.isFinite(n) || n <= 0) return '';
        return n < 1000 ? `${Math.round(n)}m` : `${(n / 1000).toFixed(1)}km`;
    },
    searchStudiosNaver: async (query, coords = null) => {
        const q = (query || '').trim();
        if (!q) return { results: [], configured: true };
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            let endpoint = `/api/studios/search?query=${encodeURIComponent(q)}`;
            if (coords && Number.isFinite(Number(coords.x)) && Number.isFinite(Number(coords.y))) {
                endpoint += `&x=${encodeURIComponent(coords.x)}&y=${encodeURIComponent(coords.y)}`;
            }
            const res = await fetch(endpoint, { signal: controller.signal });
            const text = await res.text();
            if (text.trim().startsWith('<')) {
                return { results: [], configured: false, error: '로컬 개발 서버에서는 Vercel 배포 후 검색 API가 동작합니다.' };
            }
            const json = JSON.parse(text);
            return {
                results: Array.isArray(json?.results) ? json.results : [],
                configured: json?.configured !== false,
                error: json?.error || ''
            };
        } catch {
            return { results: [], configured: true, error: '장소 검색 중 네트워크 오류가 발생했습니다.' };
        } finally {
            clearTimeout(timer);
        }
    },
    getServerSlug,
    findServerBySlug,
    parseAppLocation,
    buildServerPath,
    isPlainLeftClick,
    compressImageFile,
    formatRelativeTime,
    copyText,
    parseRouteFromPath: (pathname, chatRooms = []) => {
        const clean = (pathname || '/').replace(/\/+$/, '') || '/';
        if (clean.startsWith('/s/')) {
            const parsed = parseAppLocation(clean, chatRooms);
            return { view: parsed.view, activeChatId: parsed.activeChatId };
        }
        if (clean === '/schedule') return { view: 'schedule', activeChatId: null };
        if (clean === '/notices') return { view: 'notices', activeChatId: null };
        if (clean === '/songs') return { view: 'songs', activeChatId: null };
        if (clean === '/chat' || clean.startsWith('/chat/')) return { view: 'chat', activeChatId: null };
        return { view: 'home', activeChatId: null };
    },
    buildPathFromRoute: (view, activeChatId, serverOrSlug = null) => {
        if (serverOrSlug) return buildServerPath(serverOrSlug, view, activeChatId);
        if (view === 'schedule') return '/schedule';
        if (view === 'notices') return '/notices';
        if (view === 'songs') return '/songs';
        if (view === 'chat' || view === 'chat_list' || view === 'chat_room') return '/chat';
        return '/';
    }
};
