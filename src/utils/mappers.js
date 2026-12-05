import { security } from './security.js';
import { getDateOffsetStr, normalizeCoordSlots } from './helpers.js';

export const isDbSetupError = (err) => Boolean(err && (
    err.code === '42501' ||
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205'
));

export const dbMappers = {
    toServer: (row, fallbackProfile = null) => ({
        id: String(row.id || ''),
        code: String(row.code || '').toUpperCase(),
        name: security.clampText(row.name, 40),
        avatarUrl: security.sanitizeAvatarUrl(row.avatar_url || fallbackProfile?.avatarUrl || ''),
        description: security.clampText(row.description || fallbackProfile?.description || '', 160),
        passcodeSalt: String(row.passcode_salt || ''),
        passcodeHash: String(row.passcode_hash || ''),
        isLocked: Boolean(row.passcode_hash),
        createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
    }),
    fromServer: (s, includeProfileCols = true) => {
        const base = {
            id: String(s.id),
            code: String(s.code || '').toUpperCase(),
            name: security.clampText(s.name, 40),
            passcode_salt: String(s.passcodeSalt || ''),
            passcode_hash: String(s.passcodeHash || '')
        };
        if (includeProfileCols) {
            base.avatar_url = security.sanitizeAvatarUrl(s.avatarUrl || '');
            base.description = security.clampText(s.description || '', 160);
        }
        return base;
    },
    toReservation: (row) => {
        const [rawTime, ...locParts] = String(row.time || '').split(' || ');
        return {
            id: row.id,
            date: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : getDateOffsetStr(0),
            time: security.clampText(rawTime.trim(), 30),
            location: security.clampText(locParts.join(' || ').trim(), 60),
            title: security.clampText(row.title, 80),
            name: security.clampText(row.name, 30),
            createdBy: security.clampText(row.created_by || row.name || '', 30),
            color: security.sanitizeHexColor(row.color, '#6366f1')
        };
    },
    fromReservation: (r, serverId = 'default') => {
        const cleanTime = security.clampText(r.time || '', 30);
        const cleanLoc = security.clampText(r.location || '', 60);
        return {
            id: String(r.id),
            server_id: String(serverId),
            date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : getDateOffsetStr(0),
            time: cleanLoc ? `${cleanTime} || ${cleanLoc}` : cleanTime,
            day: 0,
            start_idx: 0,
            end_idx: 0,
            title: security.clampText(r.title, 80),
            name: security.clampText(r.name, 30),
            created_by: security.clampText(r.createdBy || r.name || '', 30),
            color: security.sanitizeHexColor(r.color, '#6366f1')
        };
    },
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
        comments: Array.isArray(row.comments) ? row.comments.map(c => ({
            id: c?.id || `${c?.time || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: security.clampText(c?.name || '익명', 30),
            text: security.clampText(c?.text || '', 300),
            time: Number(c?.time) || Date.now(),
            parentId: c?.parentId ? String(c.parentId) : null,
            replyTo: security.clampText(c?.replyTo || '', 30)
        })) : [],
        createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
    }),
    fromSong: (s, serverId = 'default', includeComments = true) => {
        const base = {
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
        };
        if (includeComments) base.comments = Array.isArray(s.comments) ? s.comments : [];
        return base;
    },
    toNotice: (row) => {
        const rawTitle = String(row.title || '');
        const pinned = rawTitle.startsWith('[📌] ');
        const cleanTitle = security.clampText(pinned ? rawTitle.slice('[📌] '.length) : rawTitle, 100);
        return {
            id: row.id,
            title: cleanTitle,
            pinned,
            content: security.clampText(row.content, 3000),
            author: security.clampText(row.author || '', 30),
            createdAt: row.created_at ? new Date(row.created_at).getTime() : 0,
            comments: Array.isArray(row.comments) ? row.comments.map(c => ({
                id: c?.id || `${c?.time || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: security.clampText(c?.name || '익명', 30),
                text: security.clampText(c?.text || '', 500),
                time: Number(c?.time) || Date.now(),
                parentId: c?.parentId ? String(c.parentId) : null,
                replyTo: security.clampText(c?.replyTo || '', 30)
            })) : []
        };
    },
    fromNotice: (n, serverId = 'default') => {
        const baseTitle = security.clampText(n.title, 100);
        return {
            id: String(n.id),
            server_id: String(serverId),
            title: n.pinned ? `[📌] ${baseTitle}` : baseTitle,
            content: security.clampText(n.content, 3000),
            author: security.clampText(n.author || '', 30),
            comments: Array.isArray(n.comments) ? n.comments : []
        };
    },
    toCoordination: (row) => ({
        id: row.id,
        name: security.clampText(row.name, 40),
        createdBy: security.clampText(row.created_by || '', 30),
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
        created_by: security.clampText(c.createdBy || '', 30),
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
