import { supabaseClient } from '../config/supabase.js';
import { security } from './security.js';
import { isDbSetupError, dbMappers } from './mappers.js';

export const JOINED_SERVERS_KEY = 'band_joined_servers';
export const READ_NOTIF_IDS_KEY = 'band_read_notif_ids';
export const NOTIF_BASELINE_KEY = 'band_notif_baseline';
export const LOCAL_NOTIFS_KEY = 'band_local_notifications';
export const BROWSER_NOTIF_KEY = 'band_browser_notif_enabled';
export const NOTIF_READS_SERVER_ID = '__notif_reads__';

let notificationsDbDisabled = false;

const safeParse = (raw, fallback) => {
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
};

export const readJoinedServersMap = () => {
    try {
        const parsed = safeParse(localStorage.getItem(JOINED_SERVERS_KEY), {});
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

export const writeJoinedServersMap = (map) => {
    try {
        localStorage.setItem(JOINED_SERVERS_KEY, JSON.stringify(map || {}));
    } catch {}
};

export const readNotifBaselineMap = () => {
    try {
        const parsed = safeParse(localStorage.getItem(NOTIF_BASELINE_KEY), {});
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

export const writeNotifBaselineMap = (map) => {
    try {
        localStorage.setItem(NOTIF_BASELINE_KEY, JSON.stringify(map || {}));
    } catch {}
};

export const readReadNotifIds = () => {
    try {
        const parsed = safeParse(localStorage.getItem(READ_NOTIF_IDS_KEY), []);
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

export const writeReadNotifIds = (ids) => {
    try {
        localStorage.setItem(READ_NOTIF_IDS_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-600)));
    } catch {}
};

export const mergeNotifBaselineMaps = (a = {}, b = {}) => {
    const merged = {};
    const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    keys.forEach(k => {
        const va = Number(a?.[k]) || 0;
        const vb = Number(b?.[k]) || 0;
        const maxVal = Math.max(va, vb);
        if (maxVal > 0) merged[String(k)] = maxVal;
    });
    return merged;
};

export const fetchRemoteNotifReads = async (accountName) => {
    const cleanName = security.clampText((accountName || '').trim(), 24);
    if (!supabaseClient || !cleanName) return null;
    try {
        const { data, error } = await supabaseClient
            .from('coordinations')
            .select('id, slots')
            .eq('server_id', NOTIF_READS_SERVER_ID)
            .eq('id', `nr:${cleanName}`)
            .maybeSingle();
        if (error || !data || !data.slots) return null;
        return {
            readIds: Array.isArray(data.slots.readIds) ? data.slots.readIds.map(String) : [],
            baselineMap: data.slots.baselineMap && typeof data.slots.baselineMap === 'object' ? data.slots.baselineMap : {}
        };
    } catch {
        return null;
    }
};

export const saveRemoteNotifReads = async (accountName, { readIds = [], baselineMap = {} } = {}) => {
    const cleanName = security.clampText((accountName || '').trim(), 24);
    if (!supabaseClient || !cleanName) return;
    try {
        await supabaseClient.from('coordinations').upsert([{
            id: `nr:${cleanName}`,
            server_id: NOTIF_READS_SERVER_ID,
            name: cleanName,
            created_by: cleanName,
            members: [],
            slots: {
                userName: cleanName,
                readIds: Array.from(new Set((readIds || []).map(String))).slice(-350),
                baselineMap: baselineMap && typeof baselineMap === 'object' ? baselineMap : {},
                updatedAt: Date.now()
            }
        }]);
    } catch {}
};

export const readLocalNotifications = () => {
    try {
        const parsed = safeParse(localStorage.getItem(LOCAL_NOTIFS_KEY), []);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const writeLocalNotifications = (list) => {
    try {
        localStorage.setItem(LOCAL_NOTIFS_KEY, JSON.stringify((list || []).slice(0, 200)));
    } catch {}
};

export const getBrowserNotifEnabled = () => {
    try {
        return localStorage.getItem(BROWSER_NOTIF_KEY) === '1';
    } catch {
        return false;
    }
};

export const setBrowserNotifEnabled = (enabled) => {
    try {
        localStorage.setItem(BROWSER_NOTIF_KEY, enabled ? '1' : '0');
    } catch {}
};

export const getServerUserName = (serverId) => {
    try {
        const raw = localStorage.getItem(`band_s_${serverId}_current_user`);
        const parsed = safeParse(raw, null);
        if (parsed && parsed.name) return String(parsed.name);
        const joined = readJoinedServersMap();
        return joined[String(serverId)]?.userName || '';
    } catch {
        return '';
    }
};

export const registerServerParticipation = (server, userName = '') => {
    if (!server || !server.id) return readJoinedServersMap();
    const sid = String(server.id);
    const map = readJoinedServersMap();
    const prev = map[sid] || {};
    const cleanUser = security.clampText((userName || prev.userName || getServerUserName(sid) || '').trim(), 24);
    const next = {
        ...map,
        [sid]: {
            serverId: sid,
            serverName: security.clampText(server.name || prev.serverName || '', 40),
            serverCode: String(server.code || prev.serverCode || ''),
            userName: cleanUser,
            joinedAt: prev.joinedAt || Date.now(),
            muted: Boolean(prev.muted)
        }
    };
    writeJoinedServersMap(next);

    const baseline = readNotifBaselineMap();
    if (!baseline[sid]) {
        baseline[sid] = Date.now() - 24 * 60 * 60 * 1000;
        writeNotifBaselineMap(baseline);
    }
    window.dispatchEvent(new CustomEvent('band-joined-servers-updated'));
    return next;
};

export const syncJoinedServersFromStorage = (servers = []) => {
    const map = readJoinedServersMap();
    const baseline = readNotifBaselineMap();
    let changed = false;
    let baselineChanged = false;

    (servers || []).forEach(srv => {
        if (!srv || !srv.id) return;
        const sid = String(srv.id);
        let detectedUser = '';
        try {
            const cu = safeParse(localStorage.getItem(`band_s_${sid}_current_user`), null);
            if (cu?.name) detectedUser = String(cu.name);
            else {
                const gu = safeParse(localStorage.getItem(`band_s_${sid}_guest_users`), {});
                const keys = gu && typeof gu === 'object' ? Object.keys(gu) : [];
                if (keys.length > 0) detectedUser = keys[0];
            }
        } catch {}

        if (map[sid]) {
            if (srv.name && map[sid].serverName !== srv.name) {
                map[sid] = { ...map[sid], serverName: srv.name, serverCode: srv.code || map[sid].serverCode };
                changed = true;
            }
            if (detectedUser && !map[sid].userName) {
                map[sid] = { ...map[sid], userName: detectedUser };
                changed = true;
            }
        } else if (detectedUser) {
            map[sid] = {
                serverId: sid,
                serverName: security.clampText(srv.name || '', 40),
                serverCode: String(srv.code || ''),
                userName: detectedUser,
                joinedAt: Date.now(),
                muted: false
            };
            changed = true;
        }

        if (map[sid] && !baseline[sid]) {
            baseline[sid] = Date.now() - 24 * 60 * 60 * 1000;
            baselineChanged = true;
        }
    });

    if (changed) writeJoinedServersMap(map);
    if (baselineChanged) writeNotifBaselineMap(baseline);
    return map;
};

export const toggleJoinedServerMute = (serverId) => {
    const sid = String(serverId);
    const map = readJoinedServersMap();
    if (!map[sid]) return map;
    map[sid] = { ...map[sid], muted: !map[sid].muted };
    writeJoinedServersMap(map);
    window.dispatchEvent(new CustomEvent('band-joined-servers-updated'));
    return map;
};

export const emitServerNotification = async ({
    id,
    serverId,
    serverName = '',
    type,
    actor = '',
    targetUser = '',
    targetView = 'notices',
    targetId = '',
    title = '',
    preview = '',
    createdAt = Date.now()
}) => {
    const entry = {
        id: String(id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
        server_id: String(serverId || ''),
        server_name: security.clampText(serverName, 40),
        type: security.clampText(type || 'notice_post', 32),
        actor: security.clampText(actor, 30),
        target_user: security.clampText(targetUser, 30),
        target_view: security.clampText(targetView, 20),
        target_id: security.clampText(targetId, 80),
        title: security.clampText(title, 100),
        preview: security.clampText(preview, 180),
        created_at: new Date(createdAt).toISOString()
    };

    const prevLocal = readLocalNotifications();
    if (!prevLocal.some(n => String(n.id) === entry.id)) {
        writeLocalNotifications([entry, ...prevLocal]);
    }
    window.dispatchEvent(new CustomEvent('band-notification-event', { detail: entry }));

    if (supabaseClient && !notificationsDbDisabled) {
        try {
            const { error } = await supabaseClient.from('notifications').upsert([entry]);
            if (error && isDbSetupError(error)) {
                notificationsDbDisabled = true;
            }
        } catch {}
    }
    return entry;
};

export const normalizeNotificationRow = (row) => {
    if (!row) return null;
    const createdAt = row.createdAt
        ? Number(row.createdAt)
        : row.created_at
            ? new Date(row.created_at).getTime()
            : Date.now();
    return {
        id: String(row.id || ''),
        serverId: String(row.serverId || row.server_id || ''),
        serverName: security.clampText(row.serverName || row.server_name || '', 40),
        type: String(row.type || 'notice_post'),
        actor: security.clampText(row.actor || '', 30),
        targetUser: security.clampText(row.targetUser || row.target_user || '', 30),
        targetView: String(row.targetView || row.target_view || 'notices'),
        targetId: String(row.targetId || row.target_id || ''),
        commentId: row.commentId ? String(row.commentId) : '',
        title: security.clampText(row.title || '', 100),
        preview: security.clampText(row.preview || '', 180),
        createdAt: Number.isFinite(createdAt) ? createdAt : Date.now()
    };
};

export const deriveNotificationsFromWorkspace = ({ server, notices = [], songs = [] }) => {
    if (!server || !server.id) return [];
    const serverId = String(server.id);
    const serverName = security.clampText(server.name || '', 40);
    const items = [];

    (notices || []).forEach(rawNotice => {
        const n = rawNotice.createdAt !== undefined ? rawNotice : dbMappers.toNotice(rawNotice);
        if (!n || !n.id) return;
        const ts = Number(n.createdAt) || 0;
        if (ts > 0) {
            items.push({
                id: `np:${n.id}`,
                serverId,
                serverName,
                type: 'notice_post',
                actor: n.author || '',
                targetUser: '',
                targetView: 'notices',
                targetId: String(n.id),
                commentId: '',
                title: n.title || '새 게시글',
                preview: security.clampText(n.content || '', 120),
                createdAt: ts
            });
        }
        (Array.isArray(n.comments) ? n.comments : []).forEach(c => {
            if (!c || !c.id) return;
            const cTs = Number(c.time) || ts || 0;
            const isReply = Boolean(c.parentId || c.replyTo);
            items.push({
                id: `nc:${n.id}:${c.id}`,
                serverId,
                serverName,
                type: isReply ? 'notice_reply' : 'notice_comment',
                actor: security.clampText(c.name || '', 30),
                targetUser: security.clampText(c.replyTo || n.author || '', 30),
                targetView: 'notices',
                targetId: String(n.id),
                commentId: String(c.id),
                title: n.title || '게시글',
                preview: security.clampText(c.text || '', 120),
                createdAt: cTs
            });
        });
    });

    (songs || []).forEach(rawSong => {
        const s = rawSong.recommendedBy !== undefined ? rawSong : dbMappers.toSong(rawSong);
        if (!s || !s.id) return;
        const songLabel = s.artist ? `${s.title} - ${s.artist}` : s.title;
        (Array.isArray(s.comments) ? s.comments : []).forEach(c => {
            if (!c || !c.id) return;
            const cTs = Number(c.time) || Number(s.createdAt) || 0;
            const isReply = Boolean(c.parentId || c.replyTo);
            items.push({
                id: `sc:${s.id}:${c.id}`,
                serverId,
                serverName,
                type: isReply ? 'song_reply' : 'song_comment',
                actor: security.clampText(c.name || '', 30),
                targetUser: security.clampText(c.replyTo || s.recommendedBy || '', 30),
                targetView: 'songs',
                targetId: String(s.id),
                commentId: String(c.id),
                title: songLabel,
                preview: security.clampText(c.text || '', 120),
                createdAt: cTs
            });
        });
    });

    return items;
};

export const mergeAndDecorateNotifications = ({
    rawItems = [],
    joinedMap = {},
    readIds = [],
    baselineMap = {},
    serversMap = {}
}) => {
    const readSet = new Set((readIds || []).map(String));
    const dedupMap = new Map();

    rawItems.forEach(raw => {
        const item = normalizeNotificationRow(raw);
        if (!item || !item.id || !item.serverId) return;
        if (!joinedMap[item.serverId]) return;
        const existing = dedupMap.get(item.id);
        if (!existing) {
            dedupMap.set(item.id, item);
        } else if (item.createdAt > existing.createdAt) {
            dedupMap.set(item.id, { ...item, commentId: item.commentId || existing.commentId || '' });
        } else if (!existing.commentId && item.commentId) {
            dedupMap.set(item.id, { ...existing, commentId: item.commentId });
        }
    });

    const list = Array.from(dedupMap.values())
        .map(item => {
            const joinInfo = joinedMap[item.serverId] || {};
            const myName = joinInfo.userName || getServerUserName(item.serverId);
            const serverObj = serversMap[item.serverId];
            const serverName = serverObj?.name || item.serverName || joinInfo.serverName || '밴드 서버';
            const isSelf = Boolean(myName && item.actor && myName === item.actor);
            const isForMe = Boolean(myName && item.targetUser && myName === item.targetUser && !isSelf);
            const muted = Boolean(joinInfo.muted);
            const baseline = Number(baselineMap[item.serverId]) || 0;
            const isRead = readSet.has(item.id) || isSelf || (baseline > 0 && item.createdAt <= baseline);
            return {
                ...item,
                serverName,
                serverAvatarUrl: serverObj?.avatarUrl || '',
                isSelf,
                isForMe,
                muted,
                isUnread: !isRead && !muted
            };
        })
        .filter(item => !item.isSelf)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 120);

    return list;
};

export const getNotificationMeta = (type) => {
    switch (type) {
        case 'notice_post':
            return { label: '새 게시글', badgeColor: '#10B981', icon: 'megaphone' };
        case 'notice_comment':
            return { label: '게시글 댓글', badgeColor: '#3B82F6', icon: 'message-circle' };
        case 'notice_reply':
            return { label: '게시글 답글', badgeColor: '#6366F1', icon: 'corner-down-right' };
        case 'song_comment':
            return { label: '추천곡 댓글', badgeColor: '#EC4899', icon: 'music' };
        case 'song_reply':
            return { label: '추천곡 답글', badgeColor: '#8B5CF6', icon: 'corner-down-right' };
        default:
            return { label: '새 알림', badgeColor: '#10B981', icon: 'bell' };
    }
};

export const maybeTriggerBrowserNotification = (item) => {
    try {
        if (!getBrowserNotifEnabled()) return;
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        if (Notification.permission !== 'granted') return;
        if (document.visibilityState === 'visible') return;
        const meta = getNotificationMeta(item.type);
        const body = item.preview ? `${item.actor || '멤버'}: ${item.preview}` : item.title;
        new Notification(`[${item.serverName}] ${meta.label}`, {
            body,
            tag: item.id
        });
    } catch {}
};
