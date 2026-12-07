import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabaseClient } from './config/supabase.js';
import { security } from './utils/security.js';
import { helpers } from './utils/helpers.js';
import { isDbSetupError, dbMappers } from './utils/mappers.js';
import { trafficTracker } from './utils/traffic.js';
import { submitUserFeedback } from './utils/feedback.js';
import { useStorage } from './utils/useStorage.js';
import {
    syncJoinedServersFromStorage,
    registerServerParticipation,
    readJoinedServersMap,
    toggleJoinedServerMute,
    readReadNotifIds,
    writeReadNotifIds,
    readNotifBaselineMap,
    writeNotifBaselineMap,
    mergeNotifBaselineMaps,
    fetchRemoteNotifReads,
    saveRemoteNotifReads,
    readLocalNotifications,
    deriveNotificationsFromWorkspace,
    mergeAndDecorateNotifications,
    getNotificationMeta,
    maybeTriggerBrowserNotification,
    JOINED_SERVERS_KEY,
    READ_NOTIF_IDS_KEY,
    NOTIF_BASELINE_KEY,
    NOTIF_READS_SERVER_ID
} from './utils/notifications.js';
import {
    GLOBAL_ACCOUNT_SERVER_ID,
    GLOBAL_CURRENT_USER_KEY,
    authenticateGlobalAccount,
    fetchAccountServerIds,
    ensureServerMembership,
    syncGlobalAccountFromServerLogin,
    leaveServerMembership
} from './utils/auth.js';
import { PullToRefresh } from './components/PullToRefresh.jsx';
import { ServerPasscodeModal, FeedbackModal } from './components/Modals.jsx';
import { ServerLobbyView } from './views/ServerLobbyView.jsx';
import { BandWorkspace } from './BandWorkspace.jsx';
import { AdminDashboardView } from './admin/AdminDashboardView.jsx';

const UNLOCKED_SERVERS_KEY = 'band_unlocked_servers_guest';
const ACCOUNT_UNLOCKED_KEY = 'band_account_unlocked_servers';
const ADMIN_STEALTH_SESSION_KEY = 'band_admin_stealth_server';

const readGuestUnlockedServerIds = () => {
    try {
        const raw = sessionStorage.getItem(UNLOCKED_SERVERS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

const writeGuestUnlockedServerIds = (ids) => {
    try {
        sessionStorage.setItem(UNLOCKED_SERVERS_KEY, JSON.stringify(ids));
    } catch {}
};

const readAdminStealthServerId = () => {
    try {
        return sessionStorage.getItem(ADMIN_STEALTH_SESSION_KEY) || '';
    } catch {
        return '';
    }
};

const writeAdminStealthServerId = (serverId) => {
    try {
        if (serverId) sessionStorage.setItem(ADMIN_STEALTH_SESSION_KEY, String(serverId));
        else sessionStorage.removeItem(ADMIN_STEALTH_SESSION_KEY);
    } catch {}
};

const generateUniqueServerCode = (existingServers) => {
    const existing = new Set((existingServers || []).map(s => String(s?.code || '').toUpperCase()));
    for (let i = 0; i < 10; i++) {
        const candidate = Math.random().toString(36).slice(2, 8).toUpperCase();
        if (candidate.length >= 4 && !existing.has(candidate)) return candidate;
    }
    return `S${Date.now().toString(36).slice(-5).toUpperCase()}`;
};

const mergeServerLists = (remoteList, localList) => {
    const map = new Map();
    (remoteList || []).forEach(s => map.set(String(s.id), s));
    (localList || []).forEach(s => {
        if (!map.has(String(s.id))) map.set(String(s.id), s);
    });
    return Array.from(map.values()).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
};

export const App = () => {
    const [servers, setServers] = useStorage('band_servers', []);
    const [serverProfiles, setServerProfiles] = useStorage('band_server_profiles', {});
    const [globalUser, setGlobalUser] = useStorage(GLOBAL_CURRENT_USER_KEY, null);
    const [accountUnlockedMap, setAccountUnlockedMap] = useStorage(ACCOUNT_UNLOCKED_KEY, {});
    const [memberServerIds, setMemberServerIds] = useState([]);
    const [isLoadingMemberships, setIsLoadingMemberships] = useState(false);
    const [pathname, setPathname] = useState(() => window.location.pathname || '/');
    const [guestUnlockedIds, setGuestUnlockedIds] = useState(readGuestUnlockedServerIds);
    const [isAdminOpen, setIsAdminOpen] = useState(false);
    const [adminStealthServerId, setAdminStealthServerId] = useState(readAdminStealthServerId);
    const [onlineCount, setOnlineCount] = useState(1);
    const [serverDbStatus, setServerDbStatus] = useState(supabaseClient ? 'loading' : 'local');
    const [isRefreshingServers, setIsRefreshingServers] = useState(false);
    const [pendingPasscodeTarget, setPendingPasscodeTarget] = useState(null);
    const [feedbackModalUser, setFeedbackModalUser] = useState(null); // null = closed, string = default author name
    const [toasts, setToasts] = useState([]);
    const [joinedMap, setJoinedMap] = useState(() => readJoinedServersMap());
    const [readNotifIds, setReadNotifIds] = useState(() => readReadNotifIds());
    const [notifBaselineMap, setNotifBaselineMap] = useState(() => readNotifBaselineMap());
    const [rawNotifItems, setRawNotifItems] = useState(() => readLocalNotifications());
    const [focusTarget, setFocusTarget] = useState(null);

    const toastTimersRef = useRef({});
    const readNotifIdsRef = useRef(readNotifIds);
    readNotifIdsRef.current = readNotifIds;
    const notifBaselineMapRef = useRef(notifBaselineMap);
    notifBaselineMapRef.current = notifBaselineMap;
    const serversRef = useRef(servers);
    serversRef.current = servers;
    const globalUserRef = useRef(globalUser);
    globalUserRef.current = globalUser;
    const serverProfilesRef = useRef(serverProfiles);
    serverProfilesRef.current = serverProfiles;
    const serverColsMissingRef = useRef(false);
    const seenLiveNotifIdsRef = useRef(new Set());

    const setStealthTarget = useCallback((serverId) => {
        const nextId = serverId ? String(serverId) : '';
        writeAdminStealthServerId(nextId);
        setAdminStealthServerId(nextId);
    }, []);

    // 계정당 1회 비밀번호 인증 영구 기록 (미로그인 게스트는 sessionStorage에만 유지)
    const markServerUnlocked = useCallback((serverId, accountNameOverride = null) => {
        const idStr = String(serverId);
        const accountName = String(accountNameOverride ?? globalUserRef.current?.name ?? '').trim();
        if (accountName) {
            setAccountUnlockedMap(prev => {
                const map = prev && typeof prev === 'object' ? prev : {};
                const cur = Array.isArray(map[accountName]) ? map[accountName].map(String) : [];
                if (cur.includes(idStr)) return prev;
                return { ...map, [accountName]: [...cur, idStr] };
            });
            return;
        }
        setGuestUnlockedIds(prev => {
            if (prev.includes(idStr)) return prev;
            const next = [...prev, idStr];
            writeGuestUnlockedServerIds(next);
            return next;
        });
    }, [setAccountUnlockedMap]);

    const clearServerUnlocked = useCallback((serverId, accountNameOnly = null) => {
        const idStr = String(serverId);
        if (accountNameOnly) {
            const cleanName = String(accountNameOnly).trim();
            setAccountUnlockedMap(prev => {
                const map = prev && typeof prev === 'object' ? prev : {};
                const cur = Array.isArray(map[cleanName]) ? map[cleanName].map(String) : [];
                if (!cur.includes(idStr)) return prev;
                return { ...map, [cleanName]: cur.filter(id => id !== idStr) };
            });
            return;
        }
        setGuestUnlockedIds(prev => {
            const next = prev.filter(id => id !== idStr);
            writeGuestUnlockedServerIds(next);
            return next;
        });
        setAccountUnlockedMap(prev => {
            const map = prev && typeof prev === 'object' ? prev : {};
            const next = {};
            Object.entries(map).forEach(([acc, list]) => {
                next[acc] = (Array.isArray(list) ? list : []).map(String).filter(id => id !== idStr);
            });
            return next;
        });
    }, [setAccountUnlockedMap]);

    const isServerUnlocked = useCallback((serverId) => {
        const idStr = String(serverId);
        if (adminStealthServerId && adminStealthServerId === idStr) return true;
        const accountName = globalUser?.name || '';
        if (accountName) {
            if ((memberServerIds || []).map(String).includes(idStr)) return true;
            const targetSrv = (servers || []).find(s => String(s.id) === idStr);
            if (targetSrv?.ownerName && String(targetSrv.ownerName).trim() === accountName) return true;
            const accList = Array.isArray(accountUnlockedMap?.[accountName])
                ? accountUnlockedMap[accountName].map(String)
                : [];
            return accList.includes(idStr);
        }
        return guestUnlockedIds.includes(idStr);
    }, [adminStealthServerId, globalUser?.name, memberServerIds, servers, accountUnlockedMap, guestUnlockedIds]);

    const navigatePath = useCallback((nextPath, { replace = false } = {}) => {
        const normalized = nextPath || '/';
        try {
            if (window.location.pathname !== normalized) {
                if (replace) window.history.replaceState({}, '', normalized);
                else window.history.pushState({}, '', normalized);
            }
        } catch {}
        setPathname(normalized);
        try {
            window.scrollTo({ top: 0, behavior: 'instant' });
        } catch {
            window.scrollTo(0, 0);
        }
    }, []);

    useEffect(() => {
        try { localStorage.removeItem('band_active_server_id'); } catch {}
        const onPopState = () => {
            const next = window.location.pathname || '/';
            setPathname(next);
            if (next !== '/admin') {
                setIsAdminOpen(false);
            }
            if (next === '/' || next === '/admin') {
                setStealthTarget('');
            }
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [setStealthTarget]);

    const addToast = useCallback((message, undoAction = null) => {
        const id = helpers.generateId();
        setToasts(prev => [...prev.slice(-2), { id, message, undoAction }]);
        toastTimersRef.current[id] = setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
            delete toastTimersRef.current[id];
        }, undoAction ? 5200 : 3400);
    }, []);

    const dismissToast = useCallback((id) => {
        if (toastTimersRef.current[id]) {
            clearTimeout(toastTimersRef.current[id]);
            delete toastTimersRef.current[id];
        }
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    useEffect(() => {
        return () => {
            Object.values(toastTimersRef.current).forEach(clearTimeout);
        };
    }, []);

    const fetchGlobalServers = useCallback(async (silent = false) => {
        if (!supabaseClient) {
            setServerDbStatus('local');
            return;
        }
        if (!silent) setIsRefreshingServers(true);
        try {
            const [srvRes, metaRes] = await Promise.all([
                supabaseClient.from('servers').select('*').order('created_at', { ascending: false }),
                supabaseClient
                    .from('coordinations')
                    .select('id, name, slots')
                    .eq('server_id', '__server_meta__')
                    .then(r => r)
                    .catch(() => ({ data: null, error: true }))
            ]);
            if (srvRes.error) {
                setServerDbStatus(isDbSetupError(srvRes.error) ? 'setup_needed' : 'error');
            } else {
                const remoteMetaProfiles = {};
                if (metaRes && !metaRes.error && Array.isArray(metaRes.data)) {
                    metaRes.data.forEach(m => {
                        const sid = String(m?.slots?.serverId || String(m?.id || '').replace(/^srvmeta-/, ''));
                        if (!sid) return;
                        remoteMetaProfiles[sid] = {
                            avatarUrl: security.sanitizeAvatarUrl(m?.slots?.avatarUrl || ''),
                            description: security.clampText(m?.slots?.description || '', 160),
                            ownerName: security.clampText(m?.slots?.ownerName || '', 24),
                            kickedMembers: Array.isArray(m?.slots?.kickedMembers) ? m.slots.kickedMembers : [],
                            favoriteStudios: Array.isArray(m?.slots?.favoriteStudios) ? m.slots.favoriteStudios : [],
                            defaultAccount: m?.slots?.defaultAccount || null
                        };
                    });
                }
                const localProfiles = serverProfilesRef.current || {};
                const mergedProfiles = { ...localProfiles };
                Object.entries(remoteMetaProfiles).forEach(([sid, prof]) => {
                    // 원격 메타가 존재하면 빈 배열/빈 문자열 해제 상태도 그대로 반영 (강퇴 해제·즐겨찾기 전체 삭제 복원 방지)
                    mergedProfiles[sid] = {
                        avatarUrl: prof.avatarUrl,
                        description: prof.description,
                        ownerName: prof.ownerName,
                        kickedMembers: prof.kickedMembers,
                        favoriteStudios: prof.favoriteStudios,
                        defaultAccount: prof.defaultAccount
                    };
                });
                setServerProfiles(mergedProfiles);

                const remote = (Array.isArray(srvRes.data) ? srvRes.data : []).map(row => {
                    const fallback = mergedProfiles[String(row.id)] || null;
                    return dbMappers.toServer(row, fallback);
                });
                setServers(remote);
                setServerDbStatus('connected');
            }
        } catch {
            setServerDbStatus('error');
        } finally {
            if (!silent) setIsRefreshingServers(false);
        }
    }, [setServers, setServerProfiles]);

    useEffect(() => {
        fetchGlobalServers(true);
    }, [fetchGlobalServers]);

    // 실시간 서버 목록 동기화 + 실시간 접속자 수 Presence
    useEffect(() => {
        if (!supabaseClient) return;
        const srvChannel = supabaseClient
            .channel('band-servers-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'servers' }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) {
                        setServers(prev => prev.filter(s => String(s.id) !== String(delId)));
                    }
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toServer(payload.new, serverProfilesRef.current?.[String(payload.new.id)] || null);
                    setServers(prev => {
                        const filtered = prev.filter(s => String(s.id) !== String(mapped.id));
                        return [mapped, ...filtered].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
                    });
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'coordinations', filter: 'server_id=eq.__server_meta__' }, (payload) => {
                if (payload.new && payload.new.slots) {
                    const sid = String(payload.new.slots.serverId || String(payload.new.id || '').replace(/^srvmeta-/, ''));
                    if (!sid) return;
                    const prof = {
                        avatarUrl: security.sanitizeAvatarUrl(payload.new.slots.avatarUrl || ''),
                        description: security.clampText(payload.new.slots.description || '', 160),
                        ownerName: security.clampText(payload.new.slots.ownerName || '', 24),
                        kickedMembers: Array.isArray(payload.new.slots.kickedMembers) ? payload.new.slots.kickedMembers : [],
                        favoriteStudios: Array.isArray(payload.new.slots.favoriteStudios) ? payload.new.slots.favoriteStudios : [],
                        defaultAccount: payload.new.slots.defaultAccount || null
                    };
                    setServerProfiles(prev => ({ ...prev, [sid]: prof }));
                    setServers(prev => prev.map(s => String(s.id) === sid ? { ...s, ...prof } : s));
                }
            })
            .subscribe();

        const presenceKey = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const presenceChannel = supabaseClient.channel('band-online-presence', {
            config: { presence: { key: presenceKey } }
        });
        presenceChannel
            .on('presence', { event: 'sync' }, () => {
                const state = presenceChannel.presenceState();
                const cnt = Object.keys(state || {}).length;
                setOnlineCount(Math.max(1, cnt));
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    try { await presenceChannel.track({ online_at: new Date().toISOString() }); } catch {}
                }
            });

        return () => {
            supabaseClient.removeChannel(srvChannel);
            supabaseClient.removeChannel(presenceChannel);
        };
    }, [setServers, setServerProfiles]);

    // 참여 서버 목록 동기화 및 알림(게시글·댓글·답글) 수집
    useEffect(() => {
        const synced = syncJoinedServersFromStorage(servers);
        setJoinedMap(synced);
    }, [servers]);

    // 로그인된 전역 계정의 가입 서버 ID 목록 로드 및 실시간 구독
    const refreshAccountMemberships = useCallback(async (userNameOverride = null, silent = false) => {
        const name = String(userNameOverride ?? globalUserRef.current?.name ?? '').trim();
        if (!name) {
            setMemberServerIds([]);
            return [];
        }
        if (!silent) setIsLoadingMemberships(true);
        try {
            const ids = await fetchAccountServerIds(name, serversRef.current);
            setMemberServerIds(ids);
            // 가입된 서버들을 알림 참여 맵에도 동기화
            const srvMap = Object.fromEntries((serversRef.current || []).map(s => [String(s.id), s]));
            ids.forEach(sid => {
                const srv = srvMap[String(sid)];
                if (srv) registerServerParticipation(srv, name);
            });
            return ids;
        } finally {
            if (!silent) setIsLoadingMemberships(false);
        }
    }, []);

    useEffect(() => {
        if (!globalUser?.name) {
            setMemberServerIds([]);
            return;
        }
        refreshAccountMemberships(globalUser.name, false);
    }, [globalUser?.name, servers.length, refreshAccountMemberships]);

    useEffect(() => {
        const accountName = globalUser?.name;
        if (!supabaseClient || !accountName) return;
        const memberChannel = supabaseClient
            .channel(`band-account-memberships-${accountName}`)
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'server_members',
                filter: `name=eq.${accountName}`
            }, (payload) => {
                const row = payload.new || payload.old;
                if (!row || String(row.server_id || '') === GLOBAL_ACCOUNT_SERVER_ID) return;
                refreshAccountMemberships(accountName, true);
            })
            .subscribe();

        return () => {
            supabaseClient.removeChannel(memberChannel);
        };
    }, [globalUser?.name, refreshAccountMemberships]);

    const myServers = useMemo(() => {
        const accountName = globalUser?.name;
        if (!accountName) return [];
        const idSet = new Set((memberServerIds || []).map(String));
        return (servers || []).filter(srv => {
            if (!srv?.id) return false;
            if (Array.isArray(srv.kickedMembers) && srv.kickedMembers.includes(accountName)) return false;
            if (srv.ownerName && String(srv.ownerName).trim() === accountName) return true;
            return idSet.has(String(srv.id));
        });
    }, [servers, memberServerIds, globalUser?.name]);

    const loadJoinedNotifications = useCallback(async () => {
        const currentJoined = syncJoinedServersFromStorage(serversRef.current);
        setJoinedMap(currentJoined);
        const joinedIds = Object.keys(currentJoined);
        if (joinedIds.length === 0) return;

        const srvMap = Object.fromEntries((serversRef.current || []).map(s => [String(s.id), s]));
        const collected = [...readLocalNotifications()];

        // 로컬 캐시에서도 파싱
        joinedIds.forEach(sid => {
            try {
                const nRaw = JSON.parse(localStorage.getItem(`band_s_${sid}_notices`) || '[]');
                const sRaw = JSON.parse(localStorage.getItem(`band_s_${sid}_songs`) || '[]');
                const srv = srvMap[sid] || { id: sid, name: currentJoined[sid]?.serverName || '' };
                collected.push(...deriveNotificationsFromWorkspace({ server: srv, notices: nRaw, songs: sRaw }));
            } catch {}
        });

        if (supabaseClient) {
            try {
                const [nRes, sRes, notifRes] = await Promise.all([
                    supabaseClient.from('notices').select('*').in('server_id', joinedIds).order('created_at', { ascending: false }).limit(80),
                    supabaseClient.from('songs').select('*').in('server_id', joinedIds).order('created_at', { ascending: false }).limit(80),
                    supabaseClient.from('notifications').select('*').in('server_id', joinedIds).order('created_at', { ascending: false }).limit(100).then(r => r).catch(() => ({ data: null, error: true }))
                ]);
                if (notifRes && !notifRes.error && Array.isArray(notifRes.data)) {
                    collected.push(...notifRes.data);
                }
                const noticesByServer = {};
                if (!nRes.error && Array.isArray(nRes.data)) {
                    nRes.data.forEach(row => {
                        const sid = String(row.server_id || '');
                        if (!noticesByServer[sid]) noticesByServer[sid] = [];
                        noticesByServer[sid].push(row);
                    });
                }
                const songsByServer = {};
                if (!sRes.error && Array.isArray(sRes.data)) {
                    sRes.data.forEach(row => {
                        const sid = String(row.server_id || '');
                        if (!songsByServer[sid]) songsByServer[sid] = [];
                        songsByServer[sid].push(row);
                    });
                }
                joinedIds.forEach(sid => {
                    const srv = srvMap[sid] || { id: sid, name: currentJoined[sid]?.serverName || '' };
                    collected.push(...deriveNotificationsFromWorkspace({
                        server: srv,
                        notices: noticesByServer[sid] || [],
                        songs: songsByServer[sid] || []
                    }));
                });
            } catch {}
        }

        collected.forEach(it => {
            if (it?.id) seenLiveNotifIdsRef.current.add(String(it.id));
        });
        setRawNotifItems(collected);
    }, []);

    useEffect(() => {
        loadJoinedNotifications();
    }, [servers.length, loadJoinedNotifications]);

    useEffect(() => {
        const onJoinedUpdated = () => {
            setJoinedMap(readJoinedServersMap());
            loadJoinedNotifications();
        };
        const onLocalNotif = (e) => {
            if (e?.detail) {
                setRawNotifItems(prev => [e.detail, ...prev]);
            }
        };
        const onStorage = (e) => {
            if (e.key === JOINED_SERVERS_KEY) setJoinedMap(readJoinedServersMap());
            if (e.key === READ_NOTIF_IDS_KEY) {
                const diskIds = readReadNotifIds();
                setReadNotifIds(prev => {
                    const merged = Array.from(new Set([...prev, ...diskIds])).slice(-600);
                    return merged.length === prev.length ? prev : merged;
                });
            }
            if (e.key === NOTIF_BASELINE_KEY) {
                const diskBase = readNotifBaselineMap();
                setNotifBaselineMap(prev => mergeNotifBaselineMaps(prev, diskBase));
            }
        };
        window.addEventListener('band-joined-servers-updated', onJoinedUpdated);
        window.addEventListener('band-notification-event', onLocalNotif);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener('band-joined-servers-updated', onJoinedUpdated);
            window.removeEventListener('band-notification-event', onLocalNotif);
            window.removeEventListener('storage', onStorage);
        };
    }, [loadJoinedNotifications]);

    useEffect(() => {
        if (!supabaseClient) return;
        const joinedIds = Object.keys(joinedMap || {});
        if (joinedIds.length === 0) return;
        const joinedSet = new Set(joinedIds);

        const handleIncomingDerived = (serverIdRaw, derivedList) => {
            if (!Array.isArray(derivedList) || derivedList.length === 0) return;
            const sid = String(serverIdRaw || '');
            const srv = (serversRef.current || []).find(s => String(s.id) === sid) || { id: sid, name: '' };
            const jInfo = readJoinedServersMap()[sid];
            const nowMs = Date.now();
            const fresh = derivedList.filter(item => item?.id && !seenLiveNotifIdsRef.current.has(String(item.id)));
            derivedList.forEach(item => {
                if (item?.id) seenLiveNotifIdsRef.current.add(String(item.id));
            });
            setRawNotifItems(prev => {
                const map = new Map();
                [...derivedList, ...prev].forEach(it => {
                    if (!it?.id) return;
                    const existing = map.get(it.id);
                    if (!existing) {
                        map.set(it.id, it);
                    } else if (!existing.commentId && it.commentId) {
                        map.set(it.id, { ...existing, commentId: it.commentId });
                    }
                });
                return Array.from(map.values()).slice(0, 300);
            });

            // 최근 30초 내 새로 작성된 이벤트만 라이브 토스트/푸시 발행 (옛날 곡 좋아요 시 과거 댓글 알림 오발 방지)
            const recentFresh = fresh.filter(item => Math.abs(nowMs - (Number(item.createdAt) || 0)) < 30000);
            if (recentFresh.length > 0 && jInfo && !jInfo.muted) {
                const newest = [...recentFresh].sort((a, b) => b.createdAt - a.createdAt)[0];
                if (newest && newest.actor && newest.actor !== jInfo.userName) {
                    const sName = srv.name || jInfo.serverName || '밴드 서버';
                    const meta = getNotificationMeta(newest.type);
                    addToast(`[${sName}] ${newest.actor}: ${meta.label}`);
                    maybeTriggerBrowserNotification({ ...newest, serverName: sName });
                }
            }
        };

        // notices / songs 전용 Realtime 채널 (notifications 테이블 미생성 환경에서도 안정 동작 보장)
        const contentChannel = supabaseClient
            .channel('band-joined-content-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) {
                        setRawNotifItems(prev => prev.filter(it => !(it.targetView === 'notices' && String(it.targetId) === String(delId))));
                    }
                    return;
                }
                const row = payload.new;
                if (!row || !joinedSet.has(String(row.server_id || ''))) return;
                const srv = (serversRef.current || []).find(s => String(s.id) === String(row.server_id)) || { id: row.server_id, name: '' };
                const derived = deriveNotificationsFromWorkspace({ server: srv, notices: [row], songs: [] });
                handleIncomingDerived(row.server_id, derived);
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'songs' }, (payload) => {
                const row = payload.new;
                if (!row || !joinedSet.has(String(row.server_id || ''))) return;
                const srv = (serversRef.current || []).find(s => String(s.id) === String(row.server_id)) || { id: row.server_id, name: '' };
                const derived = deriveNotificationsFromWorkspace({ server: srv, notices: [], songs: [row] });
                handleIncomingDerived(row.server_id, derived);
            })
            .subscribe();

        return () => {
            supabaseClient.removeChannel(contentChannel);
        };
    }, [Object.keys(joinedMap || {}).join(','), addToast]);

    const effectiveJoinedMap = useMemo(() => {
        if (!globalUser?.name) return joinedMap;
        const allowedIds = new Set(myServers.map(s => String(s.id)));
        const filtered = {};
        Object.entries(joinedMap || {}).forEach(([sid, info]) => {
            if (allowedIds.has(String(sid))) {
                filtered[sid] = { ...info, userName: globalUser.name };
            }
        });
        return filtered;
    }, [joinedMap, myServers, globalUser?.name]);

    // 로그인 계정의 알림 읽음 기록을 Supabase(__notif_reads__)와 양방향 동기화 (기기/탭 간 이미 본 알림 재표시 방지)
    useEffect(() => {
        const accountName = globalUser?.name;
        if (!accountName || !supabaseClient) return;
        let cancelled = false;
        const applyRemoteReads = (remote) => {
            if (cancelled || !remote) return;
            if (Array.isArray(remote.readIds) && remote.readIds.length > 0) {
                const nextIds = Array.from(new Set([...readNotifIdsRef.current, ...remote.readIds])).slice(-600);
                if (nextIds.length !== readNotifIdsRef.current.length) {
                    readNotifIdsRef.current = nextIds;
                    setReadNotifIds(nextIds);
                    writeReadNotifIds(nextIds);
                }
            }
            if (remote.baselineMap && Object.keys(remote.baselineMap).length > 0) {
                const mergedBase = mergeNotifBaselineMaps(notifBaselineMapRef.current, remote.baselineMap);
                const changed = Object.keys(mergedBase).some(
                    k => Number(mergedBase[k]) !== Number(notifBaselineMapRef.current[k] || 0)
                );
                if (changed) {
                    notifBaselineMapRef.current = mergedBase;
                    setNotifBaselineMap(mergedBase);
                    writeNotifBaselineMap(mergedBase);
                }
            }
        };

        fetchRemoteNotifReads(accountName).then(applyRemoteReads).catch(() => {});

        const notifReadChannel = supabaseClient
            .channel(`band-notif-reads-${accountName}`)
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'coordinations',
                filter: `server_id=eq.${NOTIF_READS_SERVER_ID}`
            }, (payload) => {
                const row = payload.new;
                if (!row || String(row.id) !== `nr:${accountName}` || !row.slots) return;
                applyRemoteReads({
                    readIds: Array.isArray(row.slots.readIds) ? row.slots.readIds.map(String) : [],
                    baselineMap: row.slots.baselineMap && typeof row.slots.baselineMap === 'object' ? row.slots.baselineMap : {}
                });
            })
            .subscribe();

        return () => {
            cancelled = true;
            supabaseClient.removeChannel(notifReadChannel);
        };
    }, [globalUser?.name]);

    const notifications = useMemo(() => {
        const srvMap = Object.fromEntries((servers || []).map(s => [String(s.id), s]));
        return mergeAndDecorateNotifications({
            rawItems: rawNotifItems,
            joinedMap: effectiveJoinedMap,
            readIds: readNotifIds,
            baselineMap: mergeNotifBaselineMaps(readNotifBaselineMap(), notifBaselineMap),
            serversMap: srvMap
        });
    }, [rawNotifItems, effectiveJoinedMap, readNotifIds, notifBaselineMap, servers]);

    const unreadNotifCount = useMemo(
        () => notifications.filter(n => n.isUnread).length,
        [notifications]
    );

    const joinedServersList = useMemo(
        () => Object.values(effectiveJoinedMap || {}).sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0)),
        [effectiveJoinedMap]
    );

    const persistNotifReads = useCallback((idsToAdd = [], baselinePatch = null) => {
        const cleanAdd = (idsToAdd || []).map(String).filter(Boolean);
        let nextIds = readNotifIdsRef.current;
        let idsChanged = false;
        if (cleanAdd.length > 0) {
            const existingSet = new Set(nextIds);
            const actuallyNew = cleanAdd.filter(id => !existingSet.has(id));
            if (actuallyNew.length > 0) {
                nextIds = Array.from(new Set([...nextIds, ...actuallyNew])).slice(-600);
                readNotifIdsRef.current = nextIds;
                setReadNotifIds(nextIds);
                writeReadNotifIds(nextIds);
                idsChanged = true;
            }
        }
        let nextBase = notifBaselineMapRef.current;
        let baseChanged = false;
        if (baselinePatch && typeof baselinePatch === 'object' && Object.keys(baselinePatch).length > 0) {
            const mergedBase = mergeNotifBaselineMaps(mergeNotifBaselineMaps(readNotifBaselineMap(), nextBase), baselinePatch);
            baseChanged = Object.keys(mergedBase).some(
                k => Number(mergedBase[k]) !== Number(nextBase[k] || 0)
            );
            if (baseChanged) {
                nextBase = mergedBase;
                notifBaselineMapRef.current = nextBase;
                setNotifBaselineMap(nextBase);
                writeNotifBaselineMap(nextBase);
            }
        }
        if ((idsChanged || baseChanged) && globalUserRef.current?.name) {
            saveRemoteNotifReads(globalUserRef.current.name, {
                readIds: nextIds,
                baselineMap: nextBase
            });
        }
    }, []);

    const notificationsRef = useRef(notifications);
    notificationsRef.current = notifications;

    const handleMarkAllNotifsRead = useCallback(() => {
        const list = notificationsRef.current || [];
        const allIds = list.map(n => n.id);
        const now = Date.now();
        const baselinePatch = {};
        Object.keys(effectiveJoinedMap || {}).forEach(sid => {
            baselinePatch[sid] = now;
        });
        list.forEach(n => {
            if (!n?.serverId) return;
            const sid = String(n.serverId);
            baselinePatch[sid] = Math.max(Number(baselinePatch[sid]) || 0, Number(n.createdAt) || 0, now);
        });
        persistNotifReads(allIds, baselinePatch);
    }, [effectiveJoinedMap, persistNotifReads]);

    const handleMarkNotifsByTargetRead = useCallback(({ serverId, targetView = null, targetId = null, types = null } = {}) => {
        if (!serverId) return;
        const sid = String(serverId);
        const tid = targetId != null ? String(targetId) : null;
        const typeSet = Array.isArray(types) && types.length > 0 ? new Set(types) : null;
        const matchedIds = (notificationsRef.current || [])
            .filter(n => {
                if (!n.isUnread) return false;
                if (String(n.serverId) !== sid) return false;
                if (targetView && n.targetView !== targetView) return false;
                if (tid && String(n.targetId) !== tid) return false;
                if (typeSet && !typeSet.has(n.type)) return false;
                return true;
            })
            .map(n => n.id);
        if (matchedIds.length > 0) {
            persistNotifReads(matchedIds);
        }
    }, [persistNotifReads]);

    const handleToggleMuteServer = useCallback((sid) => {
        const next = toggleJoinedServerMute(sid);
        setJoinedMap({ ...next });
    }, []);

    const route = useMemo(() => helpers.parseAppLocation(pathname), [pathname]);
    const matchedServer = useMemo(
        () => (route.page === 'server' ? helpers.findServerBySlug(servers, route.serverSlug) : null),
        [route, servers]
    );
    const isAdminStealth = Boolean(
        matchedServer && adminStealthServerId && String(matchedServer.id) === String(adminStealthServerId)
    );
    const activeServer = useMemo(() => {
        if (route.page !== 'server' || !matchedServer) return null;
        if (isAdminStealth) return matchedServer;
        const locked = Boolean(matchedServer.isLocked || matchedServer.passcodeHash);
        if (locked && !isServerUnlocked(matchedServer.id)) return null;
        return matchedServer;
    }, [route.page, matchedServer, isAdminStealth, isServerUnlocked]);

    useEffect(() => {
        if (route.page === 'admin' && !isAdminOpen) {
            navigatePath('/', { replace: true });
        }
    }, [route.page, isAdminOpen, navigatePath]);

    useEffect(() => {
        if (route.page === 'server' && !matchedServer && serverDbStatus !== 'loading') {
            navigatePath('/', { replace: true });
            addToast('존재하지 않거나 삭제된 서버입니다.');
        }
    }, [route.page, matchedServer, serverDbStatus, navigatePath, addToast]);

    useEffect(() => {
        if (!isAdminOpen && !activeServer) {
            document.title = 'SYNC ON · 서버 선택';
        }
    }, [isAdminOpen, activeServer]);

    const persistServerMetaFallback = useCallback(async (srv) => {
        if (!supabaseClient || !srv?.id) return;
        const existingProf = serverProfilesRef.current?.[String(srv.id)] || {};
        try {
            await supabaseClient.from('coordinations').upsert([{
                id: `srvmeta-${srv.id}`,
                server_id: '__server_meta__',
                name: security.clampText(srv.name || '', 40),
                created_by: '',
                members: [],
                slots: {
                    serverId: String(srv.id),
                    avatarUrl: security.sanitizeAvatarUrl(srv.avatarUrl !== undefined ? srv.avatarUrl : (existingProf.avatarUrl || '')),
                    description: security.clampText(srv.description !== undefined ? srv.description : (existingProf.description || ''), 160),
                    ownerName: security.clampText(srv.ownerName !== undefined ? srv.ownerName : (existingProf.ownerName || ''), 24),
                    kickedMembers: Array.isArray(srv.kickedMembers) ? srv.kickedMembers : (existingProf.kickedMembers || []),
                    favoriteStudios: Array.isArray(srv.favoriteStudios) ? srv.favoriteStudios : (existingProf.favoriteStudios || []),
                    defaultAccount: srv.defaultAccount !== undefined ? srv.defaultAccount : (existingProf.defaultAccount || null)
                }
            }]);
        } catch {}
    }, []);

    const handleCreateServer = useCallback(async (rawName, { passcode = '', avatarUrl = '', description = '', stayInAdmin = false } = {}) => {
        if (!security.allowRate('create_server', 8, 60000)) {
            return { error: '잠시 후 다시 시도해 주세요. (1분에 최대 8개 생성 가능)' };
        }
        const name = security.clampText((rawName || '').trim(), 40);
        if (!name) return { error: '서버 제목을 입력해 주세요.' };
        if (serversRef.current.some(s => s.name.trim().toLowerCase() === name.toLowerCase())) {
            return { error: '이미 같은 이름의 서버가 있습니다. 다른 제목을 입력해 주세요.' };
        }
        if (passcode && passcode.length < 4) {
            return { error: '입장 비밀번호는 4자리 이상 입력하거나 비워두세요.' };
        }

        let passcodeSalt = '';
        let passcodeHash = '';
        if (passcode) {
            passcodeSalt = security.createSalt();
            passcodeHash = await security.hashServerPasscode(passcode, passcodeSalt);
        }

        const cleanAvatar = security.sanitizeAvatarUrl(avatarUrl);
        const cleanDesc = security.clampText((description || '').trim(), 160);
        const creatorName = !stayInAdmin ? (globalUserRef.current?.name || '') : '';

        const newServer = {
            id: helpers.generateId(),
            code: generateUniqueServerCode(serversRef.current),
            name,
            avatarUrl: cleanAvatar,
            description: cleanDesc,
            ownerName: creatorName,
            passcodeSalt,
            passcodeHash,
            isLocked: Boolean(passcodeHash),
            createdAt: Date.now()
        };

        setServers(prev => mergeServerLists([newServer], prev));
        if (cleanAvatar || cleanDesc || creatorName) {
            setServerProfiles(prev => ({
                ...prev,
                [newServer.id]: { avatarUrl: cleanAvatar, description: cleanDesc, ownerName: creatorName }
            }));
        }
        if (newServer.isLocked && !stayInAdmin) markServerUnlocked(newServer.id, creatorName);
        if (!stayInAdmin) {
            registerServerParticipation(newServer, creatorName);
            if (creatorName) {
                setMemberServerIds(prev => Array.from(new Set([...prev, String(newServer.id)])));
                ensureServerMembership(newServer, creatorName).catch(() => {});
            }
        }

        if (supabaseClient) {
            try {
                const includeProfile = !serverColsMissingRef.current;
                const { error } = await supabaseClient.from('servers').insert([dbMappers.fromServer(newServer, includeProfile)]);
                if (error && includeProfile && isDbSetupError(error)) {
                    serverColsMissingRef.current = true;
                    const retry = await supabaseClient.from('servers').insert([dbMappers.fromServer(newServer, false)]);
                    if (!retry.error) setServerDbStatus('connected');
                } else if (!error) {
                    setServerDbStatus('connected');
                } else if (isDbSetupError(error)) {
                    setServerDbStatus('setup_needed');
                }
                if (cleanAvatar || cleanDesc || creatorName) {
                    persistServerMetaFallback(newServer);
                }
            } catch {}
        }

        const targetPath = helpers.buildServerPath(newServer, 'home');
        trafficTracker.track('server_create', {
            serverId: newServer.id,
            path: targetPath,
            actor: stayInAdmin ? 'admin' : (creatorName || 'user'),
            detail: `${newServer.name} 서버 생성${newServer.isLocked ? ' (잠금)' : ''}`
        });

        if (!stayInAdmin) {
            navigatePath(targetPath);
            addToast(`'${newServer.name}' 서버가 생성되었습니다.`);
        } else {
            addToast(`어드민에서 '${newServer.name}' 서버를 생성했습니다.`);
        }
        return { ok: true, server: newServer };
    }, [setServers, setServerProfiles, markServerUnlocked, navigatePath, addToast, persistServerMetaFallback]);

    const handleEnterServer = useCallback((srv, { bypassPasscode = false } = {}) => {
        if (!srv) return;
        const targetPath = helpers.buildServerPath(srv, 'home');
        if (bypassPasscode) {
            // 어드민 대시보드에서 입장: 개인 계정과 완전 독립된 스텔스 모드 (잠금 해제·참여·트래픽 일체 기록 안 함)
            setStealthTarget(srv.id);
            setIsAdminOpen(false);
            navigatePath(targetPath);
            return;
        }
        const locked = Boolean(srv.isLocked || srv.passcodeHash || srv.passcode_hash);
        if (locked && !isServerUnlocked(srv.id)) {
            setPendingPasscodeTarget({ server: srv, targetPath });
            return;
        }
        setStealthTarget('');
        registerServerParticipation(srv, globalUserRef.current?.name || '');
        setIsAdminOpen(false);
        navigatePath(targetPath);
        trafficTracker.track('server_enter', {
            serverId: srv.id,
            path: targetPath,
            actor: globalUserRef.current?.name || 'guest',
            detail: `${srv.name} 입장`
        });
    }, [isServerUnlocked, setStealthTarget, navigatePath]);

    const handleVerifyServerPasscode = useCallback(async (srv, rawPasscode) => {
        if (!security.allowRate(`server_lock_${srv.id}`, 6, 60000)) {
            return { error: '비밀번호 시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.' };
        }
        const computed = await security.hashServerPasscode(rawPasscode, srv.passcodeSalt || '');
        if (!security.timingSafeEqual(computed, srv.passcodeHash || '')) {
            return { error: '서버 입장 비밀번호가 일치하지 않습니다.' };
        }
        const activeAccountName = globalUserRef.current?.name || '';
        markServerUnlocked(srv.id, activeAccountName);
        if (activeAccountName) {
            setMemberServerIds(prev => Array.from(new Set([...prev, String(srv.id)])));
            ensureServerMembership(srv, activeAccountName).catch(() => {});
        }
        const pendingMatch = pendingPasscodeTarget?.server?.id === srv.id ? pendingPasscodeTarget : null;
        const targetPath = pendingMatch ? pendingMatch.targetPath : pathname;
        const pendingFocus = pendingMatch?.focusTarget || null;
        setPendingPasscodeTarget(null);
        if (targetPath && window.location.pathname !== targetPath) {
            navigatePath(targetPath);
        }
        if (pendingFocus) {
            setFocusTarget({ ...pendingFocus, ts: Date.now() });
        }
        trafficTracker.track('server_enter', {
            serverId: srv.id,
            path: targetPath || helpers.buildServerPath(srv, 'home'),
            actor: 'guest',
            detail: `${srv.name} 비밀번호 인증 입장`
        });
        addToast(`'${srv.name}' 서버에 입장했습니다.`);
        return { ok: true };
    }, [markServerUnlocked, pendingPasscodeTarget, pathname, navigatePath, addToast]);

    const handleExitServer = useCallback(() => {
        if (isAdminStealth || adminStealthServerId) {
            setStealthTarget('');
            setIsAdminOpen(true);
            navigatePath('/admin');
            return;
        }
        navigatePath('/');
    }, [isAdminStealth, adminStealthServerId, setStealthTarget, navigatePath]);

    const handleLeaveServer = useCallback(async (srv) => {
        if (!srv || !srv.id) return { error: '서버 정보를 찾을 수 없습니다.' };
        const accountName = globalUserRef.current?.name || '';
        if (!accountName) return { error: '로그인 후 이용할 수 있습니다.' };

        const sid = String(srv.id);
        const isOwner = Boolean(srv.ownerName && String(srv.ownerName).trim() === accountName);
        if (isOwner) {
            addToast('서버장은 먼저 다른 멤버에게 서버장을 위임하거나 서버 설정에서 서버를 삭제해 주세요.');
            return { error: 'owner_cannot_leave' };
        }

        await leaveServerMembership(sid, accountName);
        clearServerUnlocked(sid, accountName);
        setMemberServerIds(prev => prev.filter(id => String(id) !== sid));
        setJoinedMap(readJoinedServersMap());
        if (matchedServer && String(matchedServer.id) === sid) {
            navigatePath('/', { replace: true });
        }
        addToast(`'${srv.name}' 서버에서 나갔습니다.`);
        return { ok: true };
    }, [matchedServer, clearServerUnlocked, navigatePath, addToast]);

    const handleGlobalLogin = useCallback(async (rawName, password, mode = 'login') => {
        const res = await authenticateGlobalAccount(rawName, password, mode);
        if (res.error) return res;
        setGlobalUser(res.user);
        const ids = await refreshAccountMemberships(res.user.name, false);
        trafficTracker.track('global_login', {
            serverId: '',
            path: '/',
            actor: res.user.name,
            detail: res.isNew
                ? `${res.user.name} 신규 계정 가입`
                : res.migrated
                    ? `${res.user.name} 기존 서버 계정 자동 연동`
                    : `${res.user.name} 로그인`
        });
        if (res.isNew) {
            addToast(`${res.user.name}님, 계정이 생성되어 로그인되었습니다.`);
        } else if (res.migrated) {
            addToast(`${res.user.name}님, 기존 가입 서버 ${ids.length}개를 자동으로 불러왔습니다!`);
        } else {
            addToast(`${res.user.name}님, 환영합니다!`);
        }
        return { ok: true, user: res.user, serverCount: ids.length };
    }, [setGlobalUser, refreshAccountMemberships, addToast]);

    const handleGlobalLogout = useCallback(() => {
        const prevName = globalUserRef.current?.name;
        if (prevName) {
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && key.startsWith('band_s_') && key.endsWith('_current_user')) {
                        const raw = localStorage.getItem(key);
                        const parsed = raw ? JSON.parse(raw) : null;
                        if (parsed?.name === prevName) {
                            localStorage.removeItem(key);
                        }
                    }
                }
            } catch {}
        }
        setGlobalUser(null);
        setMemberServerIds([]);
        if (prevName) addToast(`${prevName}님, 로그아웃되었습니다.`);
    }, [setGlobalUser, addToast]);

    const handleJoinServerByCode = useCallback(async (rawCode) => {
        const accountName = globalUserRef.current?.name;
        if (!accountName) return { error: '먼저 로그인해 주세요.' };
        const cleanCode = String(rawCode || '').replace(/^#+/, '').trim().toUpperCase();
        if (!cleanCode || cleanCode.length < 3) {
            return { error: '참여할 서버 코드를 입력해 주세요. (예: ABC123)' };
        }
        if (!security.allowRate('join_server_code', 15, 60000)) {
            return { error: '시도 횟수가 많습니다. 잠시 후 다시 시도해 주세요.' };
        }

        let target = (serversRef.current || []).find(
            s => String(s?.code || '').trim().toUpperCase() === cleanCode
        );

        if (!target && supabaseClient) {
            try {
                const { data, error } = await supabaseClient
                    .from('servers')
                    .select('*')
                    .ilike('code', cleanCode)
                    .maybeSingle();
                if (!error && data) {
                    const fallback = serverProfilesRef.current?.[String(data.id)] || null;
                    target = dbMappers.toServer(data, fallback);
                    setServers(prev => mergeServerLists([target], prev));
                }
            } catch {}
        }

        if (!target) {
            return { error: `코드 '#${cleanCode}'와 일치하는 서버를 찾을 수 없습니다.` };
        }
        if (Array.isArray(target.kickedMembers) && target.kickedMembers.includes(accountName)) {
            return { error: '서버장에 의해 이용이 제한된 서버입니다.' };
        }

        const locked = Boolean(target.isLocked || target.passcodeHash || target.passcode_hash);
        const targetPath = helpers.buildServerPath(target, 'home');
        if (locked && !isServerUnlocked(target.id)) {
            setPendingPasscodeTarget({ server: target, targetPath });
            return { ok: true, requiresPasscode: true, server: target };
        }

        setMemberServerIds(prev => Array.from(new Set([...prev, String(target.id)])));
        await ensureServerMembership(target, accountName);
        setIsAdminOpen(false);
        navigatePath(targetPath);
        addToast(`'${target.name}' 서버에 참여했습니다.`);
        return { ok: true, server: target };
    }, [setServers, isServerUnlocked, navigatePath, addToast]);

    const handleSyncGlobalFromWorkspace = useCallback(async (srv, accountName, creds = null) => {
        const cleanName = security.clampText((accountName || '').trim(), 24);
        if (!cleanName) return;
        const userObj = await syncGlobalAccountFromServerLogin(srv, cleanName, creds);
        if (userObj) {
            setGlobalUser(userObj);
            if (srv?.id) {
                setMemberServerIds(prev => Array.from(new Set([...prev, String(srv.id)])));
                if (srv.isLocked || srv.passcodeHash) {
                    markServerUnlocked(srv.id, cleanName);
                }
            }
            refreshAccountMemberships(cleanName, true);
        }
    }, [setGlobalUser, markServerUnlocked, refreshAccountMemberships]);

    const handleEnsureWorkspaceMembership = useCallback(async (srv, accountName) => {
        if (!srv?.id || !accountName) return;
        setMemberServerIds(prev => (prev.includes(String(srv.id)) ? prev : [...prev, String(srv.id)]));
        await ensureServerMembership(srv, accountName);
    }, []);

    const handleRenameServer = useCallback(async (serverId, rawName) => {
        const name = security.clampText((rawName || '').trim(), 40);
        if (!name) return;
        setServers(prev => prev.map(s => String(s.id) === String(serverId) ? { ...s, name } : s));
        if (supabaseClient) {
            try { await supabaseClient.from('servers').update({ name }).eq('id', String(serverId)); } catch {}
        }
        addToast(`서버 이름이 '${name}'으로 변경되었습니다.`);
    }, [setServers, addToast]);

    const handleUpdateServerProfile = useCallback(async (serverId, { name, avatarUrl, description }) => {
        const cleanName = security.clampText((name || '').trim(), 40);
        if (!cleanName) return { error: '서버 이름을 입력해 주세요.' };
        const cleanAvatar = security.sanitizeAvatarUrl(avatarUrl || '');
        const cleanDesc = security.clampText((description || '').trim(), 160);
        const sid = String(serverId);
        const currentSrv = (serversRef.current || []).find(s => String(s.id) === sid);
        const prevProf = serverProfilesRef.current?.[sid] || {};
        const nextProf = {
            ownerName: currentSrv?.ownerName ?? prevProf.ownerName ?? '',
            kickedMembers: currentSrv?.kickedMembers ?? prevProf.kickedMembers ?? [],
            favoriteStudios: currentSrv?.favoriteStudios ?? prevProf.favoriteStudios ?? [],
            defaultAccount: currentSrv?.defaultAccount ?? prevProf.defaultAccount ?? null,
            avatarUrl: cleanAvatar,
            description: cleanDesc
        };

        setServers(prev => prev.map(s => String(s.id) === sid ? { ...s, name: cleanName, avatarUrl: cleanAvatar, description: cleanDesc } : s));
        setServerProfiles(prev => ({
            ...prev,
            [sid]: nextProf
        }));

        if (supabaseClient) {
            try {
                if (!serverColsMissingRef.current) {
                    const { error } = await supabaseClient
                        .from('servers')
                        .update({ name: cleanName, avatar_url: cleanAvatar, description: cleanDesc })
                        .eq('id', sid);
                    if (error && isDbSetupError(error)) {
                        serverColsMissingRef.current = true;
                        await supabaseClient.from('servers').update({ name: cleanName }).eq('id', sid);
                    }
                } else {
                    await supabaseClient.from('servers').update({ name: cleanName }).eq('id', sid);
                }
                await persistServerMetaFallback({ id: sid, name: cleanName, ...nextProf });
            } catch {}
        }

        trafficTracker.track('server_profile_update', {
            serverId: sid,
            path: pathname,
            actor: 'user',
            detail: `${cleanName} 프로필 업데이트`
        });
        addToast('서버 프로필이 저장되었습니다.');
        return { ok: true };
    }, [setServers, setServerProfiles, persistServerMetaFallback, pathname, addToast]);

    const handleUpdateServerMeta = useCallback(async (serverId, patch = {}) => {
        const sid = String(serverId);
        const currentSrv = (serversRef.current || []).find(s => String(s.id) === sid);
        const prevProf = serverProfilesRef.current?.[sid] || {};
        const nextProf = {
            avatarUrl: currentSrv?.avatarUrl ?? prevProf.avatarUrl ?? '',
            description: currentSrv?.description ?? prevProf.description ?? '',
            ownerName: currentSrv?.ownerName ?? prevProf.ownerName ?? '',
            kickedMembers: currentSrv?.kickedMembers ?? prevProf.kickedMembers ?? [],
            favoriteStudios: currentSrv?.favoriteStudios ?? prevProf.favoriteStudios ?? [],
            defaultAccount: currentSrv?.defaultAccount ?? prevProf.defaultAccount ?? null,
            ...patch
        };
        setServerProfiles(prev => ({ ...prev, [sid]: nextProf }));
        setServers(prev => prev.map(s => String(s.id) === sid ? { ...s, ...patch } : s));
        if (supabaseClient) {
            if (patch.ownerName !== undefined) {
                Promise.resolve(
                    supabaseClient.from('servers').update({ owner_name: security.clampText(patch.ownerName, 24) }).eq('id', sid)
                ).catch(() => {});
            }
            await persistServerMetaFallback({ id: sid, name: currentSrv?.name || '', ...nextProf });
        }
        return { ok: true };
    }, [setServers, setServerProfiles, persistServerMetaFallback]);

    const handleUpdateServerPasscode = useCallback(async (serverId, rawPasscode) => {
        const sid = String(serverId);
        let passcodeSalt = '';
        let passcodeHash = '';
        if (rawPasscode && rawPasscode.length >= 4) {
            passcodeSalt = security.createSalt();
            passcodeHash = await security.hashServerPasscode(rawPasscode, passcodeSalt);
            if (!isAdminOpen && !isAdminStealth) {
                markServerUnlocked(sid);
            }
        }
        const isLocked = Boolean(passcodeHash);
        setServers(prev => prev.map(s => String(s.id) === sid ? { ...s, passcodeSalt, passcodeHash, isLocked } : s));
        if (supabaseClient) {
            try {
                await supabaseClient
                    .from('servers')
                    .update({ passcode_salt: passcodeSalt, passcode_hash: passcodeHash })
                    .eq('id', sid);
            } catch {}
        }
        addToast(isLocked ? '서버 입장 비밀번호가 설정되었습니다.' : '서버 비밀번호 잠금이 해제되었습니다.');
        return { ok: true };
    }, [setServers, isAdminOpen, isAdminStealth, markServerUnlocked, addToast]);

    const handleSelectNotification = useCallback((item) => {
        if (!item) return;
        const relatedIds = (notificationsRef.current || [])
            .filter(n =>
                String(n.serverId) === String(item.serverId) &&
                n.targetView === item.targetView &&
                String(n.targetId) === String(item.targetId)
            )
            .map(n => n.id);
        persistNotifReads([item.id, ...relatedIds]);

        const targetSrv = (serversRef.current || []).find(s => String(s.id) === String(item.serverId));
        if (!targetSrv) {
            addToast('해당 서버를 찾을 수 없습니다.');
            return;
        }
        const view = item.targetView === 'songs' ? 'songs' : 'notices';
        const targetPath = helpers.buildServerPath(targetSrv, view);
        const locked = Boolean(targetSrv.isLocked || targetSrv.passcodeHash);
        const nextFocus = { view, targetId: item.targetId, commentId: item.commentId || '', ts: Date.now() };
        if (locked && !isServerUnlocked(targetSrv.id)) {
            setPendingPasscodeTarget({ server: targetSrv, targetPath, focusTarget: nextFocus });
            return;
        }
        setIsAdminOpen(false);
        navigatePath(targetPath);
        setFocusTarget(nextFocus);
        trafficTracker.track('notification_click', {
            serverId: targetSrv.id,
            path: targetPath,
            actor: 'user',
            detail: item.title || '알림 이동'
        });
    }, [persistNotifReads, isServerUnlocked, navigatePath, addToast]);

    const handlePurgeServer = useCallback(async (serverId, serverName = '') => {
        const sid = String(serverId);
        setServers(prev => prev.filter(s => String(s.id) !== sid));
        setServerProfiles(prev => {
            if (!prev || !(sid in prev)) return prev;
            const copy = { ...prev };
            delete copy[sid];
            return copy;
        });
        setRawNotifItems(prev => prev.filter(it => String(it.serverId) !== sid));
        clearServerUnlocked(serverId);
        if (matchedServer && String(matchedServer.id) === sid) {
            navigatePath('/', { replace: true });
        }

        try {
            const p = `band_s_${sid}_`;
            const keysToRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(p)) keysToRemove.push(k);
            }
            keysToRemove.forEach(k => localStorage.removeItem(k));
            const joined = readJoinedServersMap();
            if (joined && sid in joined) {
                delete joined[sid];
                localStorage.setItem('band_joined_servers', JSON.stringify(joined));
                setJoinedMap({ ...joined });
            }
        } catch {}

        if (supabaseClient) {
            await Promise.allSettled([
                supabaseClient.from('servers').delete().eq('id', sid),
                supabaseClient.from('server_members').delete().eq('server_id', sid),
                supabaseClient.from('reservations').delete().eq('server_id', sid),
                supabaseClient.from('coordinations').delete().eq('server_id', sid),
                supabaseClient.from('coordinations').delete().eq('id', `srvmeta-${sid}`),
                supabaseClient.from('coordinations').delete().eq('server_id', '__chat_reads__').eq('name', sid),
                supabaseClient.from('coordinations').delete().eq('server_id', '__song_dislikes__').eq('name', sid),
                supabaseClient.from('songs').delete().eq('server_id', sid),
                supabaseClient.from('notices').delete().eq('server_id', sid),
                supabaseClient.from('messages').delete().eq('server_id', sid),
                supabaseClient.from('notifications').delete().eq('server_id', sid)
            ]);
        }
        addToast(`'${serverName || serverId}' 서버와 관련 데이터가 삭제되었습니다.`);
    }, [matchedServer, clearServerUnlocked, navigatePath, setServers, setServerProfiles, addToast]);

    const handleOpenAdmin = useCallback(() => {
        setStealthTarget('');
        setIsAdminOpen(true);
        navigatePath('/admin');
        trafficTracker.track('admin_open', {
            serverId: activeServer?.id || '',
            path: '/admin',
            actor: 'admin',
            detail: '관리자 콘솔 접속'
        });
        addToast('관리자 콘솔로 이동했습니다.');
    }, [activeServer, setStealthTarget, navigatePath, addToast]);

    const handleOpenFeedback = useCallback((defaultAuthor = '') => {
        setFeedbackModalUser(String(defaultAuthor || ''));
    }, []);

    const handleSubmitFeedback = useCallback(async (payload) => {
        const res = await submitUserFeedback(payload);
        if (res && res.ok) {
            addToast('소중한 의견이 전달되었습니다!');
        }
        return res;
    }, [addToast]);

    const deepLinkLoading = route.page === 'server' && !matchedServer && serverDbStatus === 'loading';
    const deepLinkLockedServer = useMemo(() => {
        if (route.page !== 'server' || !matchedServer || isAdminStealth) return null;
        const locked = Boolean(matchedServer.isLocked || matchedServer.passcodeHash);
        return locked && !isServerUnlocked(matchedServer.id) ? matchedServer : null;
    }, [route.page, matchedServer, isAdminStealth, isServerUnlocked]);
    const activePasscodeServer = pendingPasscodeTarget?.server || deepLinkLockedServer;

    return (
        <>
            {isAdminOpen ? (
                <AdminDashboardView
                    servers={servers}
                    onlineCount={onlineCount}
                    onClose={() => {
                        setStealthTarget('');
                        setIsAdminOpen(false);
                        navigatePath('/');
                    }}
                    onEnterServer={handleEnterServer}
                    onCreateServer={handleCreateServer}
                    onRenameServer={handleRenameServer}
                    onUpdateServerProfile={handleUpdateServerProfile}
                    onUpdateServerMeta={handleUpdateServerMeta}
                    onUpdateServerPasscode={handleUpdateServerPasscode}
                    onPurgeServer={handlePurgeServer}
                    onRefreshGlobalServers={() => fetchGlobalServers(false)}
                    addToast={addToast}
                />
            ) : deepLinkLoading ? (
                <div className="min-h-screen bg-[#F5F5F7] flex flex-col items-center justify-center px-4 text-center">
                    <div className="w-9 h-9 rounded-full border-2 border-[#6EE7B7] border-t-[#047857] animate-spin mb-3" aria-hidden="true"></div>
                    <p className="text-sm font-medium text-[#6E6E73]">서버 공간을 불러오는 중...</p>
                </div>
            ) : activeServer ? (
                <BandWorkspace
                    key={`${activeServer.id}:${isAdminStealth ? 'admin' : 'user'}`}
                    server={activeServer}
                    globalUser={isAdminStealth ? null : globalUser}
                    isAdminStealth={isAdminStealth}
                    pathname={pathname}
                    onNavigatePath={navigatePath}
                    onExitServer={handleExitServer}
                    onLeaveServer={isAdminStealth ? undefined : handleLeaveServer}
                    onSyncGlobalUser={isAdminStealth ? undefined : handleSyncGlobalFromWorkspace}
                    onEnsureMembership={isAdminStealth ? undefined : handleEnsureWorkspaceMembership}
                    onGlobalLogout={isAdminStealth ? undefined : handleGlobalLogout}
                    onAdminAccess={handleOpenAdmin}
                    onOpenFeedback={handleOpenFeedback}
                    onUpdateServerProfile={handleUpdateServerProfile}
                    onUpdateServerMeta={handleUpdateServerMeta}
                    onUpdateServerPasscode={handleUpdateServerPasscode}
                    onDeleteServer={handlePurgeServer}
                    onRefreshGlobal={async () => {
                        await fetchGlobalServers(true);
                        if (!isAdminStealth) {
                            await refreshAccountMemberships(null, true);
                            await loadJoinedNotifications();
                        }
                    }}
                    notifications={isAdminStealth ? [] : notifications}
                    unreadNotifCount={isAdminStealth ? 0 : unreadNotifCount}
                    joinedServers={isAdminStealth ? [] : joinedServersList}
                    onSelectNotification={handleSelectNotification}
                    onMarkAllNotifsRead={handleMarkAllNotifsRead}
                    onMarkNotifsRead={isAdminStealth ? undefined : handleMarkNotifsByTargetRead}
                    onToggleMuteServer={handleToggleMuteServer}
                    focusTarget={focusTarget}
                    addToast={addToast}
                />
            ) : (
                <PullToRefresh onRefresh={async () => {
                    await fetchGlobalServers(true);
                    await refreshAccountMemberships(null, true);
                    await loadJoinedNotifications();
                }}>
                    <ServerLobbyView
                        servers={myServers}
                        globalUser={globalUser}
                        isLoadingMemberships={isLoadingMemberships}
                        dbStatus={serverDbStatus}
                        isRefreshing={isRefreshingServers}
                        onRefresh={async () => {
                            await fetchGlobalServers(false);
                            await refreshAccountMemberships(null, false);
                        }}
                        onGlobalLogin={handleGlobalLogin}
                        onGlobalLogout={handleGlobalLogout}
                        onJoinServerByCode={handleJoinServerByCode}
                        onLeaveServer={handleLeaveServer}
                        onEnterServer={handleEnterServer}
                        onCreateServer={handleCreateServer}
                        onAdminAccess={handleOpenAdmin}
                        onOpenFeedback={() => handleOpenFeedback(globalUser?.name || '')}
                        notifications={globalUser ? notifications : []}
                        unreadNotifCount={globalUser ? unreadNotifCount : 0}
                        joinedServers={globalUser ? joinedServersList : []}
                        onSelectNotification={handleSelectNotification}
                        onMarkAllNotifsRead={handleMarkAllNotifsRead}
                        onToggleMuteServer={handleToggleMuteServer}
                    />
                </PullToRefresh>
            )}

            {activePasscodeServer && (
                <ServerPasscodeModal
                    server={activePasscodeServer}
                    onVerify={handleVerifyServerPasscode}
                    onClose={() => {
                        setPendingPasscodeTarget(null);
                        if (deepLinkLockedServer) {
                            navigatePath('/', { replace: true });
                        }
                    }}
                />
            )}

            {feedbackModalUser !== null && (
                <FeedbackModal
                    currentUserName={feedbackModalUser}
                    server={activeServer}
                    onSubmitFeedback={handleSubmitFeedback}
                    onClose={() => setFeedbackModalUser(null)}
                />
            )}

            {toasts.length > 0 && (
                <div className="toast-container" role="status" aria-live="polite">
                    {toasts.map(t => (
                        <div key={t.id} className="toast">
                            <span className="truncate max-w-[260px] sm:max-w-md">{t.message}</span>
                            {t.undoAction && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        t.undoAction();
                                        dismissToast(t.id);
                                    }}
                                    className="text-[#6EE7B7] font-medium hover:underline shrink-0"
                                >
                                    되돌리기
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => dismissToast(t.id)}
                                aria-label="알림 닫기"
                                className="text-[#A1A1A6] hover:text-[#F5F5F7] shrink-0"
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
};
