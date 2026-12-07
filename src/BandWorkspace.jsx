import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabaseClient } from './config/supabase.js';
import { security } from './utils/security.js';
import { helpers, STYLES } from './utils/helpers.js';
import { isDbSetupError, dbMappers } from './utils/mappers.js';
import { trafficTracker } from './utils/traffic.js';
import { useStorage } from './utils/useStorage.js';
import { Icon } from './components/Icon.jsx';
import { AppleGlobalNav, MobileBottomNav, MobileActionFab, NAV_ITEMS } from './components/Layout.jsx';
import { PullToRefresh } from './components/PullToRefresh.jsx';
import { FloatingChatWidget } from './components/FloatingChatWidget.jsx';
import {
    AuthRequiredModal,
    NoticeModal,
    ReservationModal,
    ServerProfileModal,
    ServerShareModal
} from './components/Modals.jsx';
import {
    StudioFinderModal,
    SettlementModal,
    ServerOwnerModal
} from './components/StudioAndSettlementModals.jsx';
import { emitServerNotification, registerServerParticipation } from './utils/notifications.js';
import { HomeView } from './views/HomeView.jsx';
import { ScheduleSection } from './views/ScheduleSection.jsx';
import { SongSelectorView } from './views/SongSelectorView.jsx';
import { NoticeSection } from './views/NoticeSection.jsx';
import { ChatRoomView } from './views/ChatViews.jsx';

const VIEW_LABELS = {
    home: '시작 홈',
    schedule: '합주 일정 · 조율',
    songs: '합주곡 추천 · 투표',
    notices: '공지사항 · 게시판',
    chat: '팀 실시간 채팅'
};

export const BandWorkspace = ({
    server,
    globalUser = null,
    isAdminStealth = false,
    pathname,
    onNavigatePath,
    onExitServer,
    onLeaveServer,
    onSyncGlobalUser,
    onEnsureMembership,
    onGlobalLogout,
    onAdminAccess,
    onOpenFeedback,
    onUpdateServerProfile,
    onUpdateServerMeta,
    onUpdateServerPasscode,
    onDeleteServer,
    onRefreshGlobal,
    notifications = [],
    unreadNotifCount = 0,
    joinedServers = [],
    onSelectNotification,
    onMarkAllNotifsRead,
    onMarkNotifsRead,
    onToggleMuteServer,
    focusTarget = null,
    addToast
}) => {
    const serverId = server.id;
    const prefix = `band_s_${serverId}_`;

    const [guestUsers, setGuestUsers] = useStorage(`${prefix}guest_users`, {});
    const [currentUser, setCurrentUser] = useStorage(`${prefix}current_user`, null, { syncTabs: false });
    const [reservations, setReservations] = useStorage(`${prefix}reservations`, []);
    const [songs, setSongs] = useStorage(`${prefix}songs`, []);
    const [likedSongIds, setLikedSongIds] = useStorage(`${prefix}liked_songs`, [], { syncTabs: false });
    const [dislikedSongIds, setDislikedSongIds] = useStorage(`${prefix}disliked_songs`, [], { syncTabs: false });
    const [songDislikesMap, setSongDislikesMap] = useStorage(`${prefix}song_dislikes_map`, {});
    const [notices, setNotices] = useStorage(`${prefix}notices`, []);
    const [coordinations, setCoordinations] = useStorage(`${prefix}coordinations`, []);
    const [messages, setMessages] = useStorage(`${prefix}messages`, {});
    const [lastReadChatAt, setLastReadChatAt] = useStorage(`${prefix}chat_last_read`, 0);
    const [chatReadMap, setChatReadMap] = useStorage(`${prefix}chat_read_map`, {});
    const [remoteMembers, setRemoteMembers] = useStorage(`${prefix}members_list`, []);
    const [onlineMemberNames, setOnlineMemberNames] = useState([]);

    const { view: currentView } = useMemo(
        () => helpers.parseRouteFromPath(pathname),
        [pathname]
    );
    const [realtimeConnected, setRealtimeConnected] = useState(false);
    const [chatLiveConnected, setChatLiveConnected] = useState(false);
    const chatChannelRef = useRef(null);
    const latestChatTimeRef = useRef(0);
    const lastReadPersistedRef = useRef(0);
    const [selectedResDate, setSelectedResDate] = useState(() => helpers.getDateOffsetStr(0));
    const [isScheduleCheckMode, setIsScheduleCheckMode] = useState(false);
    const scheduleFinishCheckRef = useRef(null);
    const [songAddTrigger, setSongAddTrigger] = useState(0);

    const [activeModal, setActiveModal] = useState(null);
    const [tempRes, setTempRes] = useState(null);
    const [isEditingRes, setIsEditingRes] = useState(false);
    const [settlementTargetId, setSettlementTargetId] = useState(null);
    const [authPrompt, setAuthPrompt] = useState(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);

    const effectiveUser = useMemo(
        () => (isAdminStealth ? { name: '어드민', isAdmin: true } : currentUser),
        [isAdminStealth, currentUser]
    );

    const ownerName = server?.ownerName || '';
    const isServerOwner = isAdminStealth || Boolean(effectiveUser?.name && ownerName && effectiveUser.name === ownerName);
    const kickedMembers = Array.isArray(server?.kickedMembers) ? server.kickedMembers : [];
    const favoriteStudios = Array.isArray(server?.favoriteStudios) ? server.favoriteStudios : [];
    const defaultAccount = server?.defaultAccount || null;

    useEffect(() => {
        if (isAdminStealth) return;
        if (currentUser?.name && kickedMembers.includes(currentUser.name)) {
            setCurrentUser(null);
            addToast('서버장에 의해 이용이 제한된 계정입니다.');
        }
    }, [isAdminStealth, currentUser?.name, kickedMembers, setCurrentUser, addToast]);

    // 전역 로그인 계정 자동 동기화 & 초대 링크 진입 시 자동 서버 가입 처리 (어드민 스텔스 모드에서는 기록 남기지 않음)
    const syncedMembershipRef = useRef('');
    useEffect(() => {
        if (isAdminStealth) return;
        const gName = globalUser?.name;
        if (!gName) return;
        if (kickedMembers.includes(gName)) return;
        if (currentUser?.name !== gName) {
            setCurrentUser({ name: gName });
        }
        const syncKey = `${serverId}::${gName}`;
        if (syncedMembershipRef.current !== syncKey) {
            syncedMembershipRef.current = syncKey;
            if (onEnsureMembership) {
                onEnsureMembership(server, gName);
            }
            setRemoteMembers(prev => {
                if (prev.some(m => m.name === gName)) return prev;
                return [...prev, { id: gName, name: gName, createdAt: Date.now() }];
            });
        }
    }, [isAdminStealth, globalUser?.name, serverId, server, kickedMembers, currentUser?.name, setCurrentUser, onEnsureMembership, setRemoteMembers]);

    const latestUserRef = useRef(effectiveUser);
    latestUserRef.current = effectiveUser;
    const guestUsersRef = useRef(guestUsers);
    guestUsersRef.current = guestUsers;
    const reservationsRef = useRef(reservations);
    reservationsRef.current = reservations;
    const coordinationsRef = useRef(coordinations);
    coordinationsRef.current = coordinations;
    const coordsHydratedRef = useRef(!supabaseClient);
    const pendingCoordIdsRef = useRef(new Set());
    const coordSaveQueueRef = useRef(Promise.resolve());
    const coordLatestSaveTsRef = useRef({});
    const noticesRef = useRef(notices);
    noticesRef.current = notices;
    const songsRef = useRef(songs);
    songsRef.current = songs;
    const likedSongIdsRef = useRef(likedSongIds);
    likedSongIdsRef.current = likedSongIds;
    const dislikedSongIdsRef = useRef(dislikedSongIds);
    dislikedSongIdsRef.current = dislikedSongIds;
    const songDislikesMapRef = useRef(songDislikesMap);
    songDislikesMapRef.current = songDislikesMap;
    const lastReadChatAtRef = useRef(lastReadChatAt);
    lastReadChatAtRef.current = lastReadChatAt;
    const ownerNameRef = useRef(ownerName);
    ownerNameRef.current = ownerName;
    const kickedMembersRef = useRef(kickedMembers);
    kickedMembersRef.current = kickedMembers;
    const membersDbDisabledRef = useRef(false);
    const songsCommentsMissingRef = useRef(false);
    const prevViewRef = useRef(null);
    const prevViewIdxRef = useRef(NAV_ITEMS.findIndex(i => i.id === currentView));
    const [viewAnimClass, setViewAnimClass] = useState('animate-fade-in');

    useEffect(() => {
        const nextIdx = NAV_ITEMS.findIndex(i => i.id === currentView);
        const prevIdx = prevViewIdxRef.current;
        if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
            setViewAnimClass(nextIdx > prevIdx ? 'animate-view-slide-right' : 'animate-view-slide-left');
        } else {
            setViewAnimClass('animate-fade-in');
        }
        prevViewIdxRef.current = nextIdx;
    }, [currentView]);

    useEffect(() => {
        if (isAdminStealth) return;
        registerServerParticipation(server, currentUser?.name || '');
    }, [isAdminStealth, server?.id, server?.name, server?.code, currentUser?.name]);

    const persistSongRow = useCallback((songObj) => {
        if (!supabaseClient || !songObj) return;
        const includeComments = !songsCommentsMissingRef.current;
        Promise.resolve(
            supabaseClient.from('songs').upsert([dbMappers.fromSong(songObj, serverId, includeComments)])
        ).then(({ error }) => {
            if (error && includeComments && isDbSetupError(error)) {
                songsCommentsMissingRef.current = true;
                Promise.resolve(
                    supabaseClient.from('songs').upsert([dbMappers.fromSong(songObj, serverId, false)])
                ).catch(() => {});
            }
        }).catch(() => {});
    }, [serverId]);

    const navigateTo = useCallback((view, replace = false) => {
        const nextPath = helpers.buildServerPath(server, view);
        onNavigatePath(nextPath, { replace });
    }, [server, onNavigatePath]);

    useEffect(() => {
        const label = VIEW_LABELS[currentView] || 'SYNC ON';
        document.title = `${server.name} · ${label} | SYNC ON`;
        if (prevViewRef.current !== currentView) {
            prevViewRef.current = currentView;
            if (!isAdminStealth) {
                trafficTracker.track('page_view', {
                    serverId,
                    path: helpers.buildServerPath(server, currentView),
                    actor: latestUserRef.current?.name || 'guest',
                    detail: `${label} 조회`
                });
            }
        }
    }, [currentView, server, serverId, isAdminStealth]);

    // 초기 DB 동기화 + 당겨서 새로고침 (6개 워크스페이스 테이블)
    const loadWorkspaceData = useCallback(async () => {
        if (!supabaseClient) return;
        try {
            const [resQ, coordQ, songQ, noticeQ, msgQ, memberQ, dislikeQ] = await Promise.all([
                supabaseClient.from('reservations').select('*').eq('server_id', String(serverId)),
                supabaseClient.from('coordinations').select('*').eq('server_id', String(serverId)),
                supabaseClient.from('songs').select('*').eq('server_id', String(serverId)),
                supabaseClient.from('notices').select('*').eq('server_id', String(serverId)).order('created_at', { ascending: false }),
                supabaseClient.from('messages').select('*').eq('server_id', String(serverId)).order('time', { ascending: false }).limit(500),
                supabaseClient
                    .from('server_members')
                    .select('id, name, created_at')
                    .eq('server_id', String(serverId))
                    .order('created_at', { ascending: true })
                    .then(r => r)
                    .catch(() => ({ data: null, error: true })),
                supabaseClient
                    .from('coordinations')
                    .select('id, slots')
                    .eq('server_id', '__song_dislikes__')
                    .eq('name', String(serverId))
                    .then(r => r)
                    .catch(() => ({ data: null, error: true }))
            ]);
            if (!resQ.error && Array.isArray(resQ.data)) {
                setReservations(resQ.data.map(dbMappers.toReservation));
            }
            if (!coordQ.error && Array.isArray(coordQ.data)) {
                const mapped = coordQ.data.map(dbMappers.toCoordination);
                coordsHydratedRef.current = true;
                setCoordinations(prev => {
                    const next = helpers.mergeIncomingCoordRows(prev, mapped, {
                        replaceSnapshot: true,
                        pendingIds: pendingCoordIdsRef.current
                    });
                    coordinationsRef.current = next;
                    return next;
                });
            }
            if (!songQ.error && Array.isArray(songQ.data)) {
                setSongs(prev => {
                    const prevCommentMap = new Map((prev || []).map(s => [String(s.id), s.comments || []]));
                    return songQ.data.map(row => {
                        const mapped = dbMappers.toSong(row);
                        if (row.comments === undefined && prevCommentMap.has(String(mapped.id))) {
                            mapped.comments = prevCommentMap.get(String(mapped.id));
                        }
                        return mapped;
                    });
                });
            }
            if (!noticeQ.error && Array.isArray(noticeQ.data)) {
                setNotices(noticeQ.data.map(dbMappers.toNotice));
            }
            if (!msgQ.error && Array.isArray(msgQ.data)) {
                const ordered = [...msgQ.data].reverse();
                setMessages(dbMappers.toMessagesMap(ordered));
                if (!lastReadChatAtRef.current) {
                    const maxT = ordered.reduce((m, row) => Math.max(m, Number(row.time) || 0), 0);
                    const initCutoff = maxT || Date.now();
                    lastReadChatAtRef.current = initCutoff;
                    setLastReadChatAt(initCutoff);
                }
            }
            if (memberQ && !memberQ.error && Array.isArray(memberQ.data)) {
                const mappedMembers = memberQ.data
                    .map(r => ({
                        id: String(r.id || r.name || ''),
                        name: security.clampText(r.name || '', 24),
                        createdAt: r.created_at ? new Date(r.created_at).getTime() : 0
                    }))
                    .filter(m => m.name);
                setRemoteMembers(mappedMembers);
            }
            if (dislikeQ && !dislikeQ.error && Array.isArray(dislikeQ.data)) {
                const nextDislikes = {};
                dislikeQ.data.forEach(row => {
                    const sid = String(row?.slots?.songId || '');
                    const cnt = Math.max(0, Number(row?.slots?.dislikes) || 0);
                    if (sid) nextDislikes[sid] = cnt;
                });
                setSongDislikesMap(nextDislikes);
            }
        } catch {}
    }, [serverId, setReservations, setCoordinations, setSongs, setNotices, setMessages, setRemoteMembers, setSongDislikesMap]);

    useEffect(() => {
        loadWorkspaceData();
    }, [loadWorkspaceData]);

    const handlePullRefresh = useCallback(async () => {
        await Promise.all([
            loadWorkspaceData(),
            onRefreshGlobal ? onRefreshGlobal() : Promise.resolve()
        ]);
        if (!isAdminStealth) {
            trafficTracker.track('pull_refresh', {
                serverId,
                path: pathname,
                actor: latestUserRef.current?.name || 'guest',
                detail: `${server.name} 당겨서 새로고침`
            });
        }
    }, [loadWorkspaceData, onRefreshGlobal, serverId, pathname, server.name, isAdminStealth]);

    // 5개 워크스페이스 테이블 전체 Supabase Realtime 구독
    useEffect(() => {
        if (!supabaseClient) return;
        const filter = `server_id=eq.${serverId}`;
        const upsertById = (list, item) => {
            const idx = list.findIndex(x => String(x.id) === String(item.id));
            if (idx === -1) return [item, ...list];
            const copy = [...list];
            copy[idx] = item;
            return copy;
        };

        const channel = supabaseClient
            .channel(`band-workspace-${serverId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) setReservations(prev => prev.filter(r => String(r.id) !== String(delId)));
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toReservation(payload.new);
                    setReservations(prev => upsertById(prev, mapped));
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'coordinations', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId && !pendingCoordIdsRef.current.has(String(delId))) {
                        setCoordinations(prev => {
                            const next = prev.filter(c => String(c.id) !== String(delId));
                            coordinationsRef.current = next;
                            return next;
                        });
                    }
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toCoordination(payload.new);
                    setCoordinations(prev => {
                        const next = helpers.mergeIncomingCoordRows(prev, [mapped], {
                            replaceSnapshot: false,
                            pendingIds: pendingCoordIdsRef.current
                        });
                        coordinationsRef.current = next;
                        return next;
                    });
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'songs', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) setSongs(prev => prev.filter(s => String(s.id) !== String(delId)));
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toSong(payload.new);
                    setSongs(prev => {
                        const existing = prev.find(s => String(s.id) === String(mapped.id));
                        if (payload.new.comments === undefined && existing?.comments) {
                            mapped.comments = existing.comments;
                        }
                        return upsertById(prev, mapped);
                    });
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notices', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) setNotices(prev => prev.filter(n => String(n.id) !== String(delId)));
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toNotice(payload.new);
                    setNotices(prev => upsertById(prev, mapped));
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (!delId) return;
                    setMessages(prev => {
                        const next = {};
                        Object.entries(prev).forEach(([rid, arr]) => {
                            next[rid] = (arr || []).filter(m => String(m.id) !== String(delId));
                        });
                        return next;
                    });
                    return;
                }
                if (payload.new) {
                    const row = payload.new;
                    const rid = Number(row.room_id);
                    const msg = {
                        id: row.id,
                        sender: security.clampText(row.sender, 30),
                        text: security.clampText(row.text, 500),
                        time: Number(row.time) || Date.now()
                    };
                    setMessages(prev => {
                        const existing = prev[rid] || [];
                        if (existing.some(m => String(m.id) === String(msg.id))) return prev;
                        return { ...prev, [rid]: [...existing, msg] };
                    });
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'server_members', filter }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    const delId = payload.old?.id;
                    if (delId) setRemoteMembers(prev => prev.filter(m => String(m.id) !== String(delId)));
                    return;
                }
                if (payload.new) {
                    const mapped = {
                        id: String(payload.new.id || payload.new.name || ''),
                        name: security.clampText(payload.new.name || '', 24),
                        createdAt: payload.new.created_at ? new Date(payload.new.created_at).getTime() : Date.now()
                    };
                    if (!mapped.name) return;
                    setRemoteMembers(prev => {
                        if (prev.some(m => m.name === mapped.name)) return prev;
                        return [...prev, mapped];
                    });
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'coordinations', filter: 'server_id=eq.__song_dislikes__' }, (payload) => {
                const row = payload.new || payload.old;
                if (!row || String(row.name || '') !== String(serverId)) return;
                const sid = String(row?.slots?.songId || String(row.id || '').split(':').slice(2).join(':'));
                if (!sid) return;
                if (payload.eventType === 'DELETE') {
                    setSongDislikesMap(prev => {
                        if (!(sid in (prev || {}))) return prev;
                        const copy = { ...(prev || {}) };
                        delete copy[sid];
                        return copy;
                    });
                    return;
                }
                const cnt = Math.max(0, Number(row?.slots?.dislikes) || 0);
                setSongDislikesMap(prev => ({ ...(prev || {}), [sid]: cnt }));
            })
            .subscribe((status) => {
                setRealtimeConnected(status === 'SUBSCRIBED');
            });

        return () => {
            setRealtimeConnected(false);
            supabaseClient.removeChannel(channel);
        };
    }, [serverId]);

    // 읽음 표시 동기화 (coordinations.__chat_reads__ + Broadcast)
    const syncChatReads = useCallback(async () => {
        if (!supabaseClient) return;
        try {
            const { data, error } = await supabaseClient
                .from('coordinations')
                .select('id, slots')
                .eq('server_id', '__chat_reads__')
                .eq('name', String(serverId));
            if (error || !Array.isArray(data) || data.length === 0) return;
            let myRemoteReadAt = 0;
            const myName = latestUserRef.current?.name || '';
            setChatReadMap(prev => {
                let changed = false;
                const next = { ...(prev || {}) };
                for (const row of data) {
                    const u = security.clampText(row?.slots?.userName || '', 24);
                    const t = Number(row?.slots?.readAt) || 0;
                    if (myName && u === myName && t > myRemoteReadAt) {
                        myRemoteReadAt = t;
                    }
                    if (u && t > (Number(next[u]) || 0)) {
                        next[u] = t;
                        changed = true;
                    }
                }
                return changed ? next : prev;
            });
            if (myRemoteReadAt > (Number(lastReadChatAtRef.current) || 0)) {
                lastReadChatAtRef.current = myRemoteReadAt;
                setLastReadChatAt(myRemoteReadAt);
            }
        } catch {}
    }, [serverId, setChatReadMap]);

    const markChatRead = useCallback((targetTime) => {
        if (isAdminStealth) return;
        const nextMark = Number(targetTime) || 0;
        if (nextMark <= 0) return;
        if (nextMark > (Number(lastReadChatAtRef.current) || 0)) {
            lastReadChatAtRef.current = nextMark;
            setLastReadChatAt(nextMark);
        }
        const userName = latestUserRef.current?.name;
        if (!userName) return;
        setChatReadMap(prev => {
            if ((Number(prev?.[userName]) || 0) >= nextMark) return prev;
            return { ...(prev || {}), [userName]: nextMark };
        });
        if (nextMark <= lastReadPersistedRef.current) return;
        lastReadPersistedRef.current = nextMark;
        if (chatChannelRef.current) {
            Promise.resolve(
                chatChannelRef.current.send({
                    type: 'broadcast',
                    event: 'chat_read',
                    payload: { userName, readAt: nextMark }
                })
            ).catch(() => {});
        }
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([{
                    id: `cr:${serverId}:${userName}`,
                    server_id: '__chat_reads__',
                    name: String(serverId),
                    created_by: userName,
                    members: [],
                    slots: { userName, readAt: nextMark }
                }])
            ).catch(() => {});
        }
    }, [isAdminStealth, setLastReadChatAt, setChatReadMap, serverId]);

    const handleMarkLatestChatRead = useCallback(() => {
        const latest = Number(latestChatTimeRef.current) || 0;
        if (latest > 0) {
            markChatRead(latest);
        } else if (!lastReadChatAtRef.current) {
            markChatRead(Date.now());
        }
    }, [markChatRead]);

    // 초저지연 실시간 채팅 전용 Broadcast 채널 + 재연결·탭 복귀 시 누락 메시지 자동 동기화
    const syncRecentMessages = useCallback(async () => {
        if (!supabaseClient) return;
        try {
            const { data, error } = await supabaseClient
                .from('messages')
                .select('*')
                .eq('server_id', String(serverId))
                .order('time', { ascending: false })
                .limit(500);
            if (!error && Array.isArray(data)) {
                const remoteMap = dbMappers.toMessagesMap([...data].reverse());
                const recentCutoff = Date.now() - 15000;
                setMessages(prev => {
                    const merged = { ...remoteMap };
                    // 아직 DB 커밋 중인 최근 15초 이내 로컬 낙관적 메시지 보존
                    Object.entries(prev || {}).forEach(([rid, arr]) => {
                        if (!Array.isArray(arr)) return;
                        const remoteArr = Array.isArray(merged[rid]) ? merged[rid] : [];
                        const remoteIds = new Set(remoteArr.map(m => String(m.id)));
                        const pending = arr.filter(m => m?.id && !remoteIds.has(String(m.id)) && (Number(m.time) || 0) >= recentCutoff);
                        if (pending.length > 0) {
                            merged[rid] = [...remoteArr, ...pending].sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
                        }
                    });
                    return merged;
                });
            }
        } catch {}
        syncChatReads();
    }, [serverId, setMessages, syncChatReads]);

    useEffect(() => {
        if (!supabaseClient) return;
        const chatChannel = supabaseClient
            .channel(`band-chat-live-${serverId}`, {
                config: { broadcast: { self: false, ack: false } }
            })
            .on('broadcast', { event: 'chat_message' }, ({ payload }) => {
                const raw = payload?.msg;
                if (!raw || !raw.id || !raw.text) return;
                const rid = Number(payload?.roomId) || 1;
                const incoming = {
                    id: String(raw.id),
                    sender: security.clampText(raw.sender || '', 30),
                    text: security.clampText(raw.text || '', 500),
                    time: Number(raw.time) || Date.now()
                };
                setMessages(prev => {
                    const existing = prev[rid] || [];
                    if (existing.some(m => String(m.id) === String(incoming.id))) return prev;
                    const nextArr = [...existing, incoming].sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
                    return { ...prev, [rid]: nextArr };
                });
            })
            .on('broadcast', { event: 'chat_delete' }, ({ payload }) => {
                const delId = payload?.msgId;
                if (!delId) return;
                setMessages(prev => {
                    const next = {};
                    Object.entries(prev || {}).forEach(([rid, arr]) => {
                        next[rid] = (arr || []).filter(m => String(m.id) !== String(delId));
                    });
                    return next;
                });
            })
            .on('broadcast', { event: 'chat_read' }, ({ payload }) => {
                const u = security.clampText(payload?.userName || '', 24);
                const t = Number(payload?.readAt) || 0;
                if (!u || !t) return;
                setChatReadMap(prev => {
                    if ((Number(prev?.[u]) || 0) >= t) return prev;
                    return { ...(prev || {}), [u]: t };
                });
                if (latestUserRef.current?.name && u === latestUserRef.current.name && t > (Number(lastReadChatAtRef.current) || 0)) {
                    lastReadChatAtRef.current = t;
                    setLastReadChatAt(t);
                }
            })
            .on('broadcast', { event: 'coord_sync' }, ({ payload }) => {
                const incoming = payload?.row;
                if (!incoming || !incoming.id) return;
                setCoordinations(prev => {
                    const next = helpers.mergeIncomingCoordRows(prev, [incoming], {
                        replaceSnapshot: false,
                        pendingIds: pendingCoordIdsRef.current
                    });
                    coordinationsRef.current = next;
                    return next;
                });
            })
            .subscribe((status) => {
                const ok = status === 'SUBSCRIBED';
                setChatLiveConnected(ok);
                if (ok) syncRecentMessages();
            });

        chatChannelRef.current = chatChannel;

        const handleWakeSync = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            syncRecentMessages();
        };
        if (typeof window !== 'undefined') {
            window.addEventListener('online', handleWakeSync);
            window.addEventListener('focus', handleWakeSync);
        }
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleWakeSync);
        }

        return () => {
            setChatLiveConnected(false);
            if (chatChannelRef.current === chatChannel) chatChannelRef.current = null;
            if (typeof window !== 'undefined') {
                window.removeEventListener('online', handleWakeSync);
                window.removeEventListener('focus', handleWakeSync);
            }
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleWakeSync);
            }
            supabaseClient.removeChannel(chatChannel);
        };
    }, [serverId, setMessages, syncRecentMessages]);

    // 초경량 증분 메시지 동기화 (웹소켓이 모바일/네트워크 환경에서 조용히 끊겨도 절대 누락되지 않도록 보장)
    const syncIncrementalMessages = useCallback(async () => {
        if (!supabaseClient) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        try {
            const since = Number(latestChatTimeRef.current) || 0;
            const query = supabaseClient
                .from('messages')
                .select('id, room_id, sender, text, time')
                .eq('server_id', String(serverId))
                .order('time', { ascending: true });
            // 기기 간 시계 오차(최대 5초)와 동일 ms 누락 방지를 위해 5초 겹침 구간으로 증분 조회
            const { data, error } = since > 0
                ? await query.gte('time', Math.max(0, since - 5000)).limit(60)
                : await query.limit(100);
            if (error || !Array.isArray(data) || data.length === 0) return;
            setMessages(prev => {
                let changed = false;
                const next = { ...(prev || {}) };
                for (const row of data) {
                    const rid = Number(row.room_id) || 1;
                    const existing = Array.isArray(next[rid]) ? next[rid] : [];
                    if (existing.some(m => String(m.id) === String(row.id))) continue;
                    changed = true;
                    next[rid] = [
                        ...existing,
                        {
                            id: row.id,
                            sender: security.clampText(row.sender, 30),
                            text: security.clampText(row.text, 500),
                            time: Number(row.time) || Date.now()
                        }
                    ].sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
                }
                return changed ? next : prev;
            });
        } catch {}
    }, [serverId, setMessages]);

    const syncCoordinations = useCallback(async () => {
        if (!supabaseClient) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        try {
            const { data, error } = await supabaseClient
                .from('coordinations')
                .select('*')
                .eq('server_id', String(serverId));
            if (error || !Array.isArray(data)) return;
            const mapped = data.map(dbMappers.toCoordination);
            coordsHydratedRef.current = true;
            setCoordinations(prev => {
                const next = helpers.mergeIncomingCoordRows(prev, mapped, {
                    replaceSnapshot: true,
                    pendingIds: pendingCoordIdsRef.current
                });
                coordinationsRef.current = next;
                return next;
            });
        } catch {}
    }, [serverId, setCoordinations]);

    // 화면 활성 상태일 때 2초 간격 초경량 증분 체크 (웹소켓 누락·차단·모바일 절전 완벽 대응)
    useEffect(() => {
        if (!supabaseClient) return;
        let tick = 0;
        const timer = setInterval(() => {
            syncIncrementalMessages();
            tick += 1;
            if (tick % 2 === 0) {
                syncChatReads();
                if (currentView === 'schedule') syncCoordinations();
            }
        }, 2000);
        return () => clearInterval(timer);
    }, [syncIncrementalMessages, syncChatReads, syncCoordinations, currentView]);

    // 서버별 실시간 접속자(Presence) 추적 (어드민 스텔스 모드에서는 track하지 않아 비노출)
    useEffect(() => {
        if (!supabaseClient) return;
        const tabId = Math.random().toString(36).slice(2, 7);
        const presenceKey = isAdminStealth ? `stealth-${tabId}` : `${currentUser?.name || 'anon'}-${tabId}`;
        const presenceChannel = supabaseClient.channel(`band-server-presence-${serverId}`, {
            config: { presence: { key: presenceKey } }
        });
        presenceChannel
            .on('presence', { event: 'sync' }, () => {
                const state = presenceChannel.presenceState() || {};
                const activeNames = new Set();
                Object.values(state).forEach(entries => {
                    if (!Array.isArray(entries)) return;
                    entries.forEach(entry => {
                        const n = security.clampText(entry?.name || '', 24);
                        if (n && n !== '어드민') activeNames.add(n);
                    });
                });
                setOnlineMemberNames(Array.from(activeNames));
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED' && !isAdminStealth) {
                    try {
                        await presenceChannel.track({
                            name: currentUser?.name || '',
                            online_at: Date.now()
                        });
                    } catch {}
                }
            });

        return () => {
            supabaseClient.removeChannel(presenceChannel);
        };
    }, [serverId, currentUser?.name, isAdminStealth]);

    // 다중 기기 동기화 게스트 로그인 (public.server_members + localStorage 폴백)
    const handleGuestLogin = useCallback(async (rawName, password) => {
        const name = security.clampText((rawName || '').trim(), 24);
        if (!name) return { error: '사용할 이름(닉네임)을 입력해 주세요.' };
        if ((kickedMembersRef.current || []).includes(name)) {
            return { error: '서버장에 의해 이용이 제한된 계정입니다.' };
        }
        if (!password || password.length < 4) return { error: '비밀번호는 4자리 이상 입력해 주세요.' };
        if (!security.allowRate(`guest_login_req_${serverId}`, 25, 60000)) {
            return { error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' };
        }

        const localMap = guestUsersRef.current || {};
        const localRecord = localMap[name];

        const verifyRecord = async (record) => {
            if (!record) return false;
            if (record.hash && record.salt) {
                const candidate = await security.hashGuestPassword(password, record.salt);
                return security.timingSafeEqual(candidate, record.hash);
            }
            if (typeof record.password === 'string') {
                return security.timingSafeEqual(password, record.password);
            }
            return false;
        };

        const checkFailLimit = () => {
            if (!security.allowRate(`guest_login_fail_${serverId}_${name}`, 6, 60000)) {
                return '비밀번호 오류가 반복되었습니다. 1분 후 다시 시도해 주세요.';
            }
            return '비밀번호가 일치하지 않습니다. 처음 설정한 비밀번호를 확인해 주세요.';
        };

        let remoteFound = null;
        let dbAvailable = Boolean(supabaseClient && !membersDbDisabledRef.current);
        let dbReadFailed = false;

        if (dbAvailable) {
            try {
                const { data, error } = await supabaseClient
                    .from('server_members')
                    .select('id, name, salt, password_hash')
                    .eq('server_id', String(serverId))
                    .eq('name', name)
                    .maybeSingle();
                if (error) {
                    if (isDbSetupError(error)) {
                        membersDbDisabledRef.current = true;
                        dbAvailable = false;
                    } else {
                        dbReadFailed = true;
                    }
                } else if (data) {
                    remoteFound = { salt: data.salt, hash: data.password_hash };
                }
            } catch {
                dbReadFailed = true;
            }
        }

        const finishLogin = (userObj, isNew, creds = null) => {
            latestUserRef.current = userObj;
            setCurrentUser(userObj);
            registerServerParticipation(server, userObj.name);
            if (onSyncGlobalUser) {
                onSyncGlobalUser(server, userObj.name, creds);
            }
            if (!ownerNameRef.current && onUpdateServerMeta) {
                onUpdateServerMeta(serverId, { ownerName: userObj.name });
            }
            setRemoteMembers(prev => {
                if (prev.some(m => m.name === userObj.name)) return prev;
                return [...prev, { id: userObj.name, name: userObj.name, createdAt: Date.now() }];
            });
            trafficTracker.track('guest_login', {
                serverId,
                path: window.location.pathname,
                actor: userObj.name,
                detail: isNew ? `${userObj.name} 신규 가입·로그인` : `${userObj.name} 로그인`
            });
            addToast(isNew ? `${userObj.name}님, 계정이 생성되어 로그인되었습니다.` : `${userObj.name}님, 다시 오신 것을 환영합니다!`);
            return { ok: true, user: userObj };
        };

        // 1) 원격 DB에 이미 계정이 있는 경우
        if (remoteFound) {
            const matched = await verifyRecord(remoteFound);
            if (!matched) return { error: checkFailLimit() };
            setGuestUsers(prev => ({
                ...prev,
                [name]: { salt: remoteFound.salt, hash: remoteFound.hash, updatedAt: Date.now() }
            }));
            return finishLogin({ name }, false, { salt: remoteFound.salt, hash: remoteFound.hash });
        }

        // 2) 로컬에 기존 계정이 있는 경우 (오프라인 생성분 검증 + DB 자동 마이그레이션)
        if (localRecord) {
            const matched = await verifyRecord(localRecord);
            if (!matched) return { error: checkFailLimit() };
            const salt = localRecord.salt || security.createSalt();
            const hash = localRecord.hash && localRecord.salt
                ? localRecord.hash
                : await security.hashGuestPassword(password, salt);
            setGuestUsers(prev => ({ ...prev, [name]: { salt, hash, createdAt: localRecord.createdAt || Date.now() } }));
            if (dbAvailable && !dbReadFailed && supabaseClient) {
                Promise.resolve(supabaseClient.from('server_members').upsert([{
                    id: `${serverId}::${name}`,
                    server_id: String(serverId),
                    name,
                    salt,
                    password_hash: hash
                }])).catch(() => {});
            }
            return finishLogin({ name }, false, { salt, hash });
        }

        // 2-b) 원격 DB 연결 오류가 발생했고 로컬 기록도 없으면 계정 탈취 방지를 위해 신규 생성 차단
        if (dbReadFailed) {
            return { error: '서버와 연결할 수 없어 계정을 확인할 수 없습니다. 네트워크 상태를 확인 후 다시 시도해 주세요.' };
        }

        // 3) 신규 계정 생성
        const salt = security.createSalt();
        const hash = await security.hashGuestPassword(password, salt);
        if (dbAvailable && supabaseClient) {
            try {
                const { error } = await supabaseClient.from('server_members').insert([{
                    id: `${serverId}::${name}`,
                    server_id: String(serverId),
                    name,
                    salt,
                    password_hash: hash
                }]);
                if (error) {
                    if (isDbSetupError(error)) {
                        membersDbDisabledRef.current = true;
                    } else if (String(error.code || '') === '23505') {
                        return { error: '이미 사용 중인 이름입니다. 기존 비밀번호를 확인해 주세요.' };
                    }
                }
            } catch {}
        }
        setGuestUsers(prev => ({ ...prev, [name]: { salt, hash, createdAt: Date.now() } }));
        return finishLogin({ name }, true, { salt, hash });
    }, [server, serverId, onSyncGlobalUser, onUpdateServerMeta, setGuestUsers, setCurrentUser, setRemoteMembers, addToast]);

    const handleLogout = useCallback(() => {
        const prevName = latestUserRef.current?.name;
        latestUserRef.current = null;
        setCurrentUser(null);
        if (onGlobalLogout && globalUser?.name) {
            onGlobalLogout();
        } else if (prevName) {
            addToast(`${prevName}님, 로그아웃되었습니다.`);
        }
    }, [setCurrentUser, onGlobalLogout, globalUser?.name, addToast]);

    // 로그인 필수 액션 가드 (미로그인 시 인라인 로그인 모달 후 바로 이어서 실행)
    const requireAuth = useCallback((actionLabel, callback) => {
        if (latestUserRef.current) {
            callback(latestUserRef.current);
            return;
        }
        setAuthPrompt({ label: actionLabel, callback });
    }, []);

    // === 합주 확정 일정 ===
    const handleOpenConfirmReservation = useCallback((prefill = {}) => {
        const preset = typeof prefill === 'string' ? { date: prefill } : (prefill || {});
        requireAuth('합주 일정 확정', (user) => {
            setIsEditingRes(false);
            setTempRes({
                id: null,
                date: preset.date || selectedResDate || helpers.getDateOffsetStr(0),
                time: preset.time || '19:00 ~ 21:00',
                title: preset.title || '',
                location: preset.location || '',
                room: preset.room || '',
                mapUrl: preset.mapUrl || '',
                doorCode: preset.doorCode || '',
                name: user.name,
                createdBy: user.name
            });
        });
    }, [requireAuth, selectedResDate]);

    const handleOpenEditReservation = useCallback((res) => {
        if (!security.isOwner(res.createdBy || res.name, latestUserRef.current) && !isServerOwner) {
            addToast('본인이 작성한 합주 일정만 수정할 수 있습니다.');
            return;
        }
        setIsEditingRes(true);
        setTempRes({ ...res });
    }, [isServerOwner, addToast]);

    const handleSaveReservation = useCallback((data) => {
        const user = latestUserRef.current;
        if (!user) {
            addToast('로그인 후 합주 일정을 저장할 수 있습니다.');
            return;
        }
        if (!security.allowRate(`res_save_${serverId}`, 15, 60000)) {
            addToast('요청이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.');
            return;
        }
        if (isEditingRes && data.id) {
            const existing = reservations.find(r => String(r.id) === String(data.id));
            if (!existing || (!security.isOwner(existing.createdBy || existing.name, user) && !isServerOwner)) {
                addToast('본인이 작성한 합주 일정만 수정할 수 있습니다.');
                setTempRes(null);
                return;
            }
            const updated = {
                ...existing,
                date: data.date,
                time: data.time,
                location: data.location || '',
                room: data.room || '',
                mapUrl: data.mapUrl || '',
                doorCode: data.doorCode || '',
                title: data.title,
                name: existing.name || user.name,
                createdBy: existing.createdBy || user.name
            };
            setReservations(prev => prev.map(r => String(r.id) === String(updated.id) ? updated : r));
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('reservations').upsert([dbMappers.fromReservation(updated, serverId)])
                ).catch(() => {});
            }
            trafficTracker.track('reservation_add', {
                serverId,
                path: '/schedule',
                actor: user.name,
                detail: `일정 수정: ${updated.title} (${updated.date})`
            });
            setTempRes(null);
            setIsEditingRes(false);
            addToast('합주 일정이 수정되었습니다.');
            return;
        }

        const newItem = {
            id: helpers.generateId(),
            date: data.date,
            time: data.time,
            location: data.location || '',
            room: data.room || '',
            mapUrl: data.mapUrl || '',
            doorCode: data.doorCode || '',
            settlement: null,
            title: data.title,
            name: user.name,
            createdBy: user.name,
            color: helpers.getColorForKey(user.name)
        };
        setReservations(prev => [...prev, newItem]);
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('reservations').insert([dbMappers.fromReservation(newItem, serverId)])
            ).catch(() => {});
        }
        trafficTracker.track('reservation_add', {
            serverId,
            path: '/schedule',
            actor: user.name,
            detail: `${newItem.title} (${newItem.date} ${newItem.time || ''})`
        });
        setTempRes(null);
        setIsEditingRes(false);
        addToast('합주 일정이 등록되었습니다.');
    }, [isEditingRes, reservations, serverId, isServerOwner, setReservations, addToast]);

    const handleDeleteReservation = useCallback((id) => {
        const target = reservations.find(r => String(r.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.createdBy || target.name, latestUserRef.current) && !isServerOwner) {
            addToast('본인이 작성한 합주 일정만 삭제할 수 있습니다.');
            return;
        }
        setReservations(prev => prev.filter(r => String(r.id) !== String(id)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('reservations').delete().eq('id', String(id)).eq('server_id', String(serverId))
            ).catch(() => {});
        }
        addToast(`'${target.title}' 일정이 삭제되었습니다.`, () => {
            setReservations(prev => [...prev, target]);
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('reservations').upsert([dbMappers.fromReservation(target, serverId)])
                ).catch(() => {});
            }
        });
    }, [reservations, serverId, isServerOwner, setReservations, addToast]);

    const handleSaveSettlement = useCallback((resId, settlementPayload) => {
        const current = (reservationsRef.current || []).find(r => String(r.id) === String(resId));
        if (!current) return;
        const updated = { ...current, settlement: settlementPayload };
        setReservations(prev => prev.map(r => (String(r.id) === String(resId) ? updated : r)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('reservations').upsert([dbMappers.fromReservation(updated, serverId)])
            ).catch(() => {});
        }
        addToast('합주비 정산 내역이 저장되었습니다.');
    }, [serverId, setReservations, addToast]);

    // === 서버 공용 합주 조율 보드 (멤버별 독립 행 schedm:<serverId>:<memberName>으로 동시 덮어쓰기 원천 차단) ===
    const canonicalScheduleId = `schedule-${serverId}`;
    const primarySchedule = useMemo(
        () => helpers.mergeCoordinationRows(coordinations, canonicalScheduleId, server.name),
        [coordinations, canonicalScheduleId, server.name]
    );

    const buildMemberCoordRow = useCallback((rows, memberName, memberMutator) => {
        const cleanMember = security.clampText((memberName || '').trim(), 24);
        if (!cleanMember) return null;
        const memberRowId = `schedm:${serverId}:${cleanMember}`;
        const currentList = Array.isArray(rows) ? rows : [];
        const merged = helpers.mergeCoordinationRows(currentList, canonicalScheduleId, server.name);
        const datesSet = new Set();
        const timesMap = {};
        Object.entries(merged.slots || {}).forEach(([dk, list]) => {
            if (helpers.isDateKey(dk) && Array.isArray(list) && list.includes(cleanMember)) {
                datesSet.add(dk);
            }
        });
        Object.entries(merged.slots?.__times || {}).forEach(([dk, perMember]) => {
            if (helpers.isDateKey(dk) && perMember?.[cleanMember] && datesSet.has(dk)) {
                timesMap[dk] = perMember[cleanMember];
            }
        });

        const result = memberMutator({ dates: datesSet, times: timesMap });
        if (!result) return null;
        const nextDates = result.dates instanceof Set ? result.dates : new Set(result.dates || []);
        const nextTimes = result.times && typeof result.times === 'object' ? result.times : {};

        const prevRow = currentList.find(c => String(c.id) === memberRowId);
        const prevTs = Math.max(
            Number(prevRow?.slots?.__updatedAt) || 0,
            Number(coordLatestSaveTsRef.current[memberRowId]) || 0
        );
        const nextUpdatedAt = Math.max(Date.now(), prevTs + 1);

        const nextSlots = {
            __member: cleanMember,
            __updatedAt: nextUpdatedAt
        };
        Array.from(nextDates)
            .filter(helpers.isDateKey)
            .sort()
            .forEach(dk => {
                nextSlots[dk] = [cleanMember];
            });

        const cleanTimes = {};
        Object.entries(nextTimes).forEach(([dk, pref]) => {
            if (helpers.isDateKey(dk) && nextDates.has(dk) && pref && typeof pref === 'object') {
                cleanTimes[dk] = { [cleanMember]: pref };
            }
        });
        if (Object.keys(cleanTimes).length > 0) {
            nextSlots.__times = cleanTimes;
        }

        return {
            id: memberRowId,
            name: security.clampText(cleanMember, 40),
            createdBy: security.clampText(cleanMember, 30),
            members: [{ name: cleanMember, color: helpers.getColorForKey(cleanMember) }],
            slots: nextSlots
        };
    }, [serverId, canonicalScheduleId, server.name]);

    const updateMemberSchedule = useCallback((memberName, memberMutator) => {
        const cleanMember = security.clampText((memberName || '').trim(), 24);
        if (!cleanMember) return null;
        const memberRow = buildMemberCoordRow(coordinationsRef.current, cleanMember, memberMutator);
        if (!memberRow) return null;

        const rowId = String(memberRow.id);
        const targetUpdatedAt = Number(memberRow.slots.__updatedAt) || Date.now();
        pendingCoordIdsRef.current.add(rowId);
        coordLatestSaveTsRef.current[rowId] = targetUpdatedAt;

        const applyRowLocally = (row) => {
            const list = Array.isArray(coordinationsRef.current) ? coordinationsRef.current : [];
            const idx = list.findIndex(c => String(c.id) === String(row.id));
            const nextList = idx === -1 ? [...list, row] : list.map((item, i) => (i === idx ? row : item));
            coordinationsRef.current = nextList;
            setCoordinations(nextList);
        };

        applyRowLocally(memberRow);

        if (chatChannelRef.current) {
            Promise.resolve(
                chatChannelRef.current.send({
                    type: 'broadcast',
                    event: 'coord_sync',
                    payload: { row: memberRow }
                })
            ).catch(() => {});
        }

        if (supabaseClient) {
            const wasHydratedAtEnqueue = coordsHydratedRef.current;
            coordSaveQueueRef.current = coordSaveQueueRef.current
                .catch(() => {})
                .then(async () => {
                    let rowToSave = memberRow;

                    // 초기 DB 로드 완료 전에 클릭한 경우: 원격 데이터를 먼저 불러와 대기 중인 변경분들을 순서대로 재적용
                    if (!wasHydratedAtEnqueue) {
                        if (!coordsHydratedRef.current) {
                            try {
                                const { data, error } = await supabaseClient
                                    .from('coordinations')
                                    .select('*')
                                    .eq('server_id', String(serverId));
                                if (!error && Array.isArray(data)) {
                                    const remoteMapped = data.map(dbMappers.toCoordination);
                                    coordsHydratedRef.current = true;
                                    coordinationsRef.current = remoteMapped;
                                }
                            } catch {}
                        }
                        const rebased = buildMemberCoordRow(coordinationsRef.current, cleanMember, memberMutator);
                        if (rebased) {
                            rowToSave = rebased;
                            coordLatestSaveTsRef.current[rowId] = Number(rebased.slots.__updatedAt) || targetUpdatedAt;
                            const combined = helpers.mergeIncomingCoordRows(coordinationsRef.current, [rebased], {
                                replaceSnapshot: false,
                                pendingIds: new Set()
                            });
                            coordinationsRef.current = combined;
                            setCoordinations(combined);
                            if (chatChannelRef.current) {
                                Promise.resolve(
                                    chatChannelRef.current.send({
                                        type: 'broadcast',
                                        event: 'coord_sync',
                                        payload: { row: rebased }
                                    })
                                ).catch(() => {});
                            }
                        }
                    } else {
                        // 이미 더 최신 클릭/드래그가 대기 중이면 중간 덮어쓰기를 건너뛰고 최신 상태만 DB 반영
                        const saveTs = Number(rowToSave?.slots?.__updatedAt) || targetUpdatedAt;
                        if ((Number(coordLatestSaveTsRef.current[rowId]) || 0) > saveTs) {
                            return;
                        }
                    }

                    const saveTs = Number(rowToSave?.slots?.__updatedAt) || targetUpdatedAt;
                    try {
                        let res = await supabaseClient
                            .from('coordinations')
                            .upsert([dbMappers.fromCoordination(rowToSave, serverId)]);
                        if (res?.error) {
                            await new Promise(r => setTimeout(r, 900));
                            res = await supabaseClient
                                .from('coordinations')
                                .upsert([dbMappers.fromCoordination(rowToSave, serverId)]);
                        }
                        if (res?.error && addToast) {
                            addToast('일정 저장에 실패했습니다. 네트워크 연결을 확인 후 다시 시도해 주세요.');
                        }
                    } catch {
                        if (addToast) {
                            addToast('일정 저장에 실패했습니다. 네트워크 연결을 확인 후 다시 시도해 주세요.');
                        }
                    } finally {
                        if ((Number(coordLatestSaveTsRef.current[rowId]) || 0) <= saveTs) {
                            pendingCoordIdsRef.current.delete(rowId);
                        }
                    }
                });
        } else {
            pendingCoordIdsRef.current.delete(rowId);
        }

        return memberRow;
    }, [buildMemberCoordRow, serverId, setCoordinations, addToast]);

    const handleToggleSlotsBatch = useCallback((dateKeys, action) => {
        const user = latestUserRef.current;
        if (!user?.name) return;
        const cleanKeys = Array.from(new Set((Array.isArray(dateKeys) ? dateKeys : [dateKeys]).filter(helpers.isDateKey)));
        if (cleanKeys.length === 0) return;
        const memberName = user.name;
        updateMemberSchedule(memberName, ({ dates, times }) => {
            const nextDates = new Set(dates);
            const nextTimes = { ...times };
            cleanKeys.forEach(dateKey => {
                if (action === 'add') {
                    nextDates.add(dateKey);
                } else {
                    nextDates.delete(dateKey);
                    delete nextTimes[dateKey];
                }
            });
            return { dates: nextDates, times: nextTimes };
        });
        trafficTracker.track('coordination_update', {
            serverId,
            path: '/schedule',
            actor: memberName,
            detail: cleanKeys.length > 1
                ? `${cleanKeys[0]} 외 ${cleanKeys.length - 1}일 ${action === 'add' ? '드래그 체크' : '드래그 해제'}`
                : `${cleanKeys[0]} ${action === 'add' ? '가능 체크' : '체크 해제'}`
        });
    }, [serverId, updateMemberSchedule]);

    const handleSetMemberTimeBatch = useCallback((dateKeys, timePref) => {
        const user = latestUserRef.current;
        if (!user?.name) return;
        const cleanKeys = Array.from(new Set((Array.isArray(dateKeys) ? dateKeys : [dateKeys]).filter(helpers.isDateKey)));
        if (cleanKeys.length === 0) return;
        const memberName = user.name;
        const allowedPresets = new Set(['all', 'morning', 'afternoon', 'evening']);
        const presets = Array.isArray(timePref?.presets)
            ? timePref.presets.filter(p => allowedPresets.has(p))
            : [];
        const custom = security.clampText((timePref?.custom || '').trim(), 30);
        const normalizedPref = (presets.length === 0 && !custom)
            ? { presets: ['all'], custom: '' }
            : { presets, custom };

        updateMemberSchedule(memberName, ({ dates, times }) => {
            const nextDates = new Set(dates);
            const nextTimes = { ...times };
            cleanKeys.forEach(dateKey => {
                nextDates.add(dateKey);
                nextTimes[dateKey] = normalizedPref;
            });
            return { dates: nextDates, times: nextTimes };
        });
    }, [updateMemberSchedule]);

    const handleRemoveSelf = useCallback(() => {
        const user = latestUserRef.current;
        if (!user?.name) return;
        const memberName = user.name;
        updateMemberSchedule(memberName, () => ({ dates: new Set(), times: {} }));
        addToast('내가 체크한 가능 날짜를 모두 초기화했습니다.');
    }, [updateMemberSchedule, addToast]);

    // === 곡 선정 도우미 ===
    const handleAddSong = useCallback((songData) => {
        const user = latestUserRef.current;
        if (!user) {
            addToast('로그인 후 곡을 추천할 수 있습니다.');
            return;
        }
        if (!security.allowRate(`song_add_${serverId}`, 12, 60000)) {
            addToast('잠시 후 다시 시도해 주세요.');
            return;
        }
        const key = helpers.normalizeSongKey(songData.title, songData.artist);
        if (songs.some(s => helpers.normalizeSongKey(s.title, s.artist) === key)) {
            addToast('이미 추천 목록에 등록된 곡입니다.');
            return;
        }
        const newSong = {
            id: helpers.generateId(),
            title: security.clampText(songData.title, 100),
            artist: security.clampText(songData.artist, 100),
            album: security.clampText(songData.album || '', 100),
            artworkUrl: security.sanitizeHttpsUrl(songData.artworkUrl || ''),
            previewUrl: security.sanitizeHttpsUrl(songData.previewUrl || ''),
            trackViewUrl: security.sanitizeHttpsUrl(songData.trackViewUrl || ''),
            recommendedBy: user.name,
            memo: security.clampText(songData.memo || '', 200),
            likes: 0,
            comments: [],
            createdAt: Date.now()
        };
        setSongs(prev => [newSong, ...prev]);
        persistSongRow(newSong);
        trafficTracker.track('song_add', {
            serverId,
            path: '/songs',
            actor: user.name,
            detail: `${newSong.title} - ${newSong.artist}`
        });
        addToast(`'${newSong.title}' 곡이 추천 목록에 등록되었습니다.`);
    }, [songs, serverId, setSongs, persistSongRow, addToast]);

    const handleDeleteSong = useCallback((id) => {
        const target = songs.find(s => String(s.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.recommendedBy, latestUserRef.current) && !isServerOwner) {
            addToast('곡을 추천한 본인 계정만 삭제할 수 있습니다.');
            return;
        }
        setSongs(prev => prev.filter(s => String(s.id) !== String(id)));
        setLikedSongIds(prev => prev.filter(x => String(x) !== String(id)));
        setDislikedSongIds(prev => prev.filter(x => String(x) !== String(id)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('songs').delete().eq('id', String(id)).eq('server_id', String(serverId))
            ).catch(() => {});
            Promise.resolve(
                supabaseClient.from('coordinations').delete().eq('id', `sd:${serverId}:${id}`)
            ).catch(() => {});
        }
        addToast(`'${target.title}' 곡이 삭제되었습니다.`, () => {
            setSongs(prev => [target, ...prev]);
            persistSongRow(target);
        });
    }, [songs, serverId, isServerOwner, setSongs, setLikedSongIds, persistSongRow, addToast]);

    const handleAddSongComment = useCallback((songId, rawText, replyTarget, onSuccess) => {
        const text = security.clampText((rawText || '').trim(), 300);
        if (!text) return;
        requireAuth('곡 댓글 작성', (user) => {
            if (!security.allowRate(`song_comment_${serverId}`, 20, 60000)) {
                addToast('잠시 후 다시 시도해 주세요.');
                return;
            }
            const newComment = {
                id: helpers.generateId(),
                name: user.name,
                text,
                time: Date.now(),
                parentId: replyTarget?.parentId ? String(replyTarget.parentId) : null,
                replyTo: replyTarget?.replyTo ? security.clampText(replyTarget.replyTo, 30) : ''
            };
            const currentSong = (songsRef.current || []).find(s => String(s.id) === String(songId));
            if (!currentSong) return;
            const updatedSong = {
                ...currentSong,
                comments: [...(Array.isArray(currentSong.comments) ? currentSong.comments : []), newComment]
            };
            setSongs(prev => prev.map(s => String(s.id) === String(songId) ? updatedSong : s));
            persistSongRow(updatedSong);
            emitServerNotification({
                id: `sc:${updatedSong.id}:${newComment.id}`,
                serverId,
                serverName: server.name,
                type: replyTarget ? 'song_reply' : 'song_comment',
                actor: user.name,
                targetUser: replyTarget?.replyTo || updatedSong.recommendedBy || '',
                targetView: 'songs',
                targetId: String(updatedSong.id),
                title: updatedSong.artist ? `${updatedSong.title} - ${updatedSong.artist}` : updatedSong.title,
                preview: text,
                createdAt: newComment.time
            });
            if (onMarkNotifsRead) {
                onMarkNotifsRead({ serverId, targetView: 'songs', targetId: String(updatedSong.id) });
            }
            if (typeof onSuccess === 'function') onSuccess();
            addToast(replyTarget ? '답글이 등록되었습니다.' : '곡에 댓글이 등록되었습니다.');
        });
    }, [requireAuth, serverId, server.name, setSongs, persistSongRow, addToast]);

    const handleDeleteSongComment = useCallback((songId, commentId) => {
        const user = latestUserRef.current;
        const target = songs.find(s => String(s.id) === String(songId));
        if (!target) return;
        const comment = (target.comments || []).find(c => String(c.id) === String(commentId));
        if (!comment) return;
        if (!security.isOwner(comment.name, user) && !isServerOwner) {
            addToast('본인이 작성한 댓글만 삭제할 수 있습니다.');
            return;
        }
        const updatedSong = {
            ...target,
            comments: (target.comments || []).filter(c => String(c.id) !== String(commentId) && String(c.parentId || '') !== String(commentId))
        };
        setSongs(prev => prev.map(s => String(s.id) === String(songId) ? updatedSong : s));
        persistSongRow(updatedSong);
        addToast('댓글이 삭제되었습니다.');
    }, [songs, isServerOwner, setSongs, persistSongRow, addToast]);

    const persistSongDislikes = useCallback((songId, nextCount) => {
        if (!supabaseClient) return;
        Promise.resolve(
            supabaseClient.from('coordinations').upsert([{
                id: `sd:${serverId}:${songId}`,
                server_id: '__song_dislikes__',
                name: String(serverId),
                created_by: latestUserRef.current?.name || '',
                members: [],
                slots: { songId: String(songId), dislikes: Math.max(0, Number(nextCount) || 0) }
            }])
        ).catch(() => {});
    }, [serverId]);

    const handleToggleSongLike = useCallback((songId) => {
        if (!security.allowRate(`song_like_${serverId}`, 30, 60000)) return;
        const sid = String(songId);
        const currentLiked = Array.isArray(likedSongIdsRef.current) ? likedSongIdsRef.current : [];
        const alreadyLiked = currentLiked.includes(songId);
        const delta = alreadyLiked ? -1 : 1;
        const nextLiked = alreadyLiked ? currentLiked.filter(id => id !== songId) : [...currentLiked, songId];
        likedSongIdsRef.current = nextLiked;
        setLikedSongIds(nextLiked);

        // 싫어요 상태에서 좋아요를 누르면 싫어요 자동 해제
        if (!alreadyLiked) {
            const currentDisliked = Array.isArray(dislikedSongIdsRef.current) ? dislikedSongIdsRef.current : [];
            if (currentDisliked.includes(songId)) {
                const nextDislikedIds = currentDisliked.filter(id => id !== songId);
                dislikedSongIdsRef.current = nextDislikedIds;
                setDislikedSongIds(nextDislikedIds);
                const nextDislikeCount = Math.max(0, (Number(songDislikesMapRef.current?.[sid]) || 0) - 1);
                songDislikesMapRef.current = { ...(songDislikesMapRef.current || {}), [sid]: nextDislikeCount };
                setSongDislikesMap(songDislikesMapRef.current);
                persistSongDislikes(songId, nextDislikeCount);
            }
        }

        const targetSong = (songsRef.current || []).find(s => String(s.id) === sid);
        const nextLikes = Math.max(0, (Number(targetSong?.likes) || 0) + delta);
        setSongs(prev => prev.map(s => (String(s.id) === sid ? { ...s, likes: nextLikes } : s)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.rpc('adjust_song_likes', {
                    p_song_id: sid,
                    p_server_id: String(serverId),
                    p_delta: delta
                })
            ).then(({ data, error }) => {
                if (!error && typeof data === 'number') {
                    setSongs(prev => prev.map(s => String(s.id) === sid ? { ...s, likes: data } : s));
                } else if (error) {
                    Promise.resolve(
                        supabaseClient.from('songs').update({ likes: nextLikes }).eq('id', sid).eq('server_id', String(serverId))
                    ).catch(() => {});
                }
            }).catch(() => {});
        }
    }, [serverId, setLikedSongIds, setDislikedSongIds, setSongDislikesMap, setSongs, persistSongDislikes]);

    const handleToggleSongDislike = useCallback((songId) => {
        if (!security.allowRate(`song_dislike_${serverId}`, 30, 60000)) return;
        const sid = String(songId);
        const currentDisliked = Array.isArray(dislikedSongIdsRef.current) ? dislikedSongIdsRef.current : [];
        const alreadyDisliked = currentDisliked.includes(songId);
        const delta = alreadyDisliked ? -1 : 1;
        const nextDisliked = alreadyDisliked ? currentDisliked.filter(id => id !== songId) : [...currentDisliked, songId];
        dislikedSongIdsRef.current = nextDisliked;
        setDislikedSongIds(nextDisliked);

        const nextDislikeCount = Math.max(0, (Number(songDislikesMapRef.current?.[sid]) || 0) + delta);
        songDislikesMapRef.current = { ...(songDislikesMapRef.current || {}), [sid]: nextDislikeCount };
        setSongDislikesMap(songDislikesMapRef.current);
        persistSongDislikes(songId, nextDislikeCount);

        // 좋아요 상태에서 싫어요를 누르면 좋아요 자동 해제
        if (!alreadyDisliked) {
            const currentLiked = Array.isArray(likedSongIdsRef.current) ? likedSongIdsRef.current : [];
            if (currentLiked.includes(songId)) {
                const nextLikedIds = currentLiked.filter(id => id !== songId);
                likedSongIdsRef.current = nextLikedIds;
                setLikedSongIds(nextLikedIds);
                const targetSong = (songsRef.current || []).find(s => String(s.id) === sid);
                const nextLikes = Math.max(0, (Number(targetSong?.likes) || 0) - 1);
                setSongs(prev => prev.map(s => (String(s.id) === sid ? { ...s, likes: nextLikes } : s)));
                if (supabaseClient) {
                    Promise.resolve(
                        supabaseClient.rpc('adjust_song_likes', {
                            p_song_id: sid,
                            p_server_id: String(serverId),
                            p_delta: -1
                        })
                    ).then(({ data, error }) => {
                        if (!error && typeof data === 'number') {
                            setSongs(prev => prev.map(s => String(s.id) === sid ? { ...s, likes: data } : s));
                        } else if (error) {
                            Promise.resolve(
                                supabaseClient.from('songs').update({ likes: nextLikes }).eq('id', sid).eq('server_id', String(serverId))
                            ).catch(() => {});
                        }
                    }).catch(() => {});
                }
            }
        }
    }, [serverId, setDislikedSongIds, setSongDislikesMap, setLikedSongIds, setSongs, persistSongDislikes]);

    const handleUpdateSongMeta = useCallback((songId, patch) => {
        const target = (songsRef.current || []).find(s => String(s.id) === String(songId));
        if (!target) return;
        const updatedSong = { ...target, ...patch };
        setSongs(prev => prev.map(s => (String(s.id) === String(songId) ? updatedSong : s)));
        persistSongRow(updatedSong);
    }, [setSongs, persistSongRow]);

    // === 아지트 소식통 ===
    const handleOpenAddNotice = useCallback(() => {
        requireAuth('새 소식 작성', () => setActiveModal('notice'));
    }, [requireAuth]);

    const handleAddNotice = useCallback(({ title, content, pinned = false }) => {
        const user = latestUserRef.current;
        if (!user) return;
        const newNotice = {
            id: helpers.generateId(),
            title,
            pinned: Boolean(pinned),
            content,
            author: user.name,
            createdAt: Date.now(),
            comments: []
        };
        setNotices(prev => [newNotice, ...prev]);
        setActiveModal(null);
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').insert([dbMappers.fromNotice(newNotice, serverId)])
            ).catch(() => {});
        }
        trafficTracker.track('notice_add', {
            serverId,
            path: '/notices',
            actor: user.name,
            detail: title
        });
        emitServerNotification({
            id: `np:${newNotice.id}`,
            serverId,
            serverName: server.name,
            type: 'notice_post',
            actor: user.name,
            targetUser: '',
            targetView: 'notices',
            targetId: String(newNotice.id),
            title,
            preview: content,
            createdAt: newNotice.createdAt
        });
        addToast('새 소식이 등록되었습니다.');
    }, [serverId, server.name, setNotices, addToast]);

    const handleEditNotice = useCallback((id, { title, content, pinned }) => {
        const target = notices.find(n => String(n.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.author, latestUserRef.current) && !isServerOwner) {
            addToast('글을 작성한 본인 계정만 수정할 수 있습니다.');
            return;
        }
        const updated = { ...target, title, content, pinned: pinned !== undefined ? Boolean(pinned) : Boolean(target.pinned) };
        setNotices(prev => prev.map(n => String(n.id) === String(id) ? updated : n));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updated, serverId)])
            ).catch(() => {});
        }
        addToast('게시글이 수정되었습니다.');
    }, [notices, serverId, isServerOwner, setNotices, addToast]);

    const handleTogglePinNotice = useCallback((id) => {
        const target = notices.find(n => String(n.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.author, latestUserRef.current) && !isServerOwner) {
            addToast('글을 작성한 본인 계정만 고정할 수 있습니다.');
            return;
        }
        const updated = { ...target, pinned: !target.pinned };
        setNotices(prev => prev.map(n => String(n.id) === String(id) ? updated : n));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updated, serverId)])
            ).catch(() => {});
        }
        addToast(updated.pinned ? '공지를 상단에 고정했습니다.' : '공지 고정을 해제했습니다.');
    }, [notices, serverId, isServerOwner, setNotices, addToast]);

    const handleDeleteNotice = useCallback((id) => {
        const target = notices.find(n => String(n.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.author, latestUserRef.current) && !isServerOwner) {
            addToast('글을 작성한 본인 계정만 삭제할 수 있습니다.');
            return;
        }
        setNotices(prev => prev.filter(n => String(n.id) !== String(id)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').delete().eq('id', String(id)).eq('server_id', String(serverId))
            ).catch(() => {});
        }
        addToast(`'${target.title}' 소식이 삭제되었습니다.`, () => {
            setNotices(prev => [target, ...prev]);
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('notices').upsert([dbMappers.fromNotice(target, serverId)])
                ).catch(() => {});
            }
        });
    }, [notices, serverId, isServerOwner, setNotices, addToast]);

    const handleAddComment = useCallback((noticeId, rawText, replyTarget, onSuccess) => {
        const text = security.clampText((rawText || '').trim(), 500);
        if (!text) return;
        requireAuth('댓글 작성', (user) => {
            const newComment = {
                id: helpers.generateId(),
                name: user.name,
                text,
                time: Date.now(),
                parentId: replyTarget?.parentId ? String(replyTarget.parentId) : null,
                replyTo: replyTarget?.replyTo ? security.clampText(replyTarget.replyTo, 30) : ''
            };
            const currentNotice = (noticesRef.current || []).find(n => String(n.id) === String(noticeId));
            if (!currentNotice) return;
            const updatedNotice = {
                ...currentNotice,
                comments: [...(Array.isArray(currentNotice.comments) ? currentNotice.comments : []), newComment]
            };
            setNotices(prev => prev.map(n => String(n.id) === String(noticeId) ? updatedNotice : n));
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('notices').upsert([dbMappers.fromNotice(updatedNotice, serverId)])
                ).catch(() => {});
            }
            emitServerNotification({
                id: `nc:${updatedNotice.id}:${newComment.id}`,
                serverId,
                serverName: server.name,
                type: replyTarget ? 'notice_reply' : 'notice_comment',
                actor: user.name,
                targetUser: replyTarget?.replyTo || updatedNotice.author || '',
                targetView: 'notices',
                targetId: String(updatedNotice.id),
                title: updatedNotice.title,
                preview: text,
                createdAt: newComment.time
            });
            if (onMarkNotifsRead) {
                onMarkNotifsRead({ serverId, targetView: 'notices', targetId: String(updatedNotice.id) });
            }
            if (typeof onSuccess === 'function') onSuccess();
            addToast(replyTarget ? '답글이 등록되었습니다.' : '댓글이 등록되었습니다.');
        });
    }, [requireAuth, serverId, server.name, setNotices, addToast]);

    const handleDeleteComment = useCallback((noticeId, commentId) => {
        const user = latestUserRef.current;
        const target = notices.find(n => String(n.id) === String(noticeId));
        if (!target) return;
        const comment = (target.comments || []).find(c => String(c.id) === String(commentId));
        if (!comment) return;
        if (!security.isOwner(comment.name, user) && !isServerOwner) {
            addToast('본인이 작성한 댓글만 삭제할 수 있습니다.');
            return;
        }
        const updatedNotice = {
            ...target,
            comments: (target.comments || []).filter(c => String(c.id) !== String(commentId) && String(c.parentId || '') !== String(commentId))
        };
        setNotices(prev => prev.map(n => String(n.id) === String(noticeId) ? updatedNotice : n));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updatedNotice, serverId)])
            ).catch(() => {});
        }
        addToast('댓글이 삭제되었습니다.');
    }, [notices, serverId, isServerOwner, setNotices, addToast]);

    // === 채팅 ===
    const handleSendMessage = useCallback((rawText) => {
        const user = latestUserRef.current;
        if (!user) {
            requireAuth('메시지 전송', () => {
                addToast('로그인되었습니다. 전송 버튼을 눌러 메시지를 보내세요.');
            });
            return false;
        }
        if (!security.allowRate(`chat_send_${serverId}`, 25, 60000)) {
            addToast('메시지를 너무 빠르게 보내고 있습니다. 잠시 후 시도해 주세요.');
            return false;
        }
        const text = security.clampText(rawText, 500);
        if (!text) return false;
        const newMsg = {
            id: helpers.generateId(),
            sender: user.name,
            text,
            time: Date.now()
        };
        const defaultRoomId = 1;
        setMessages(prev => ({
            ...prev,
            [defaultRoomId]: [...(prev[defaultRoomId] || []), newMsg]
        }));
        markChatRead(newMsg.time);
        if (chatChannelRef.current) {
            Promise.resolve(
                chatChannelRef.current.send({
                    type: 'broadcast',
                    event: 'chat_message',
                    payload: { roomId: defaultRoomId, msg: newMsg }
                })
            ).catch(() => {});
        }
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('messages').insert([{
                    id: newMsg.id,
                    server_id: String(serverId),
                    room_id: defaultRoomId,
                    sender: newMsg.sender,
                    text: newMsg.text,
                    time: newMsg.time
                }])
            ).catch(() => {});
        }
        trafficTracker.track('chat_send', {
            serverId,
            path: helpers.buildServerPath(server, 'chat'),
            actor: user.name,
            detail: text.slice(0, 60)
        });
        return true;
    }, [server, serverId, setMessages, markChatRead, requireAuth, addToast]);

    const handleDeleteMessage = useCallback((msgId) => {
        const user = latestUserRef.current;
        let deletedMsg = null;
        let deletedRoomKey = null;
        Object.entries(messages || {}).forEach(([rk, arr]) => {
            if (!Array.isArray(arr)) return;
            const found = arr.find(m => String(m.id) === String(msgId));
            if (found) {
                deletedMsg = found;
                deletedRoomKey = rk;
            }
        });
        if (!deletedMsg) return;
        if (!security.isOwner(deletedMsg.sender, user) && !isServerOwner) {
            addToast('본인이 보낸 메시지만 삭제할 수 있습니다.');
            return;
        }
        setMessages(prev => {
            const next = {};
            Object.entries(prev || {}).forEach(([rk, arr]) => {
                next[rk] = (arr || []).filter(m => String(m.id) !== String(msgId));
            });
            return next;
        });
        if (chatChannelRef.current) {
            Promise.resolve(
                chatChannelRef.current.send({
                    type: 'broadcast',
                    event: 'chat_delete',
                    payload: { msgId: String(msgId) }
                })
            ).catch(() => {});
        }
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('messages').delete().eq('id', String(msgId)).eq('server_id', String(serverId))
            ).catch(() => {});
        }
        addToast('메시지가 삭제되었습니다.', () => {
            const rk = deletedRoomKey || '1';
            setMessages(prev => ({
                ...prev,
                [rk]: [...(prev[rk] || []), deletedMsg].sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0))
            }));
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('messages').insert([{
                        id: deletedMsg.id,
                        server_id: String(serverId),
                        room_id: Number(rk) || 1,
                        sender: deletedMsg.sender,
                        text: deletedMsg.text,
                        time: deletedMsg.time
                    }])
                ).catch(() => {});
            }
        });
    }, [messages, serverId, isServerOwner, setMessages, addToast]);

    const handleCopyServerLink = useCallback(async () => {
        const url = typeof window !== 'undefined'
            ? `${window.location.origin}${helpers.buildServerPath(server, 'home')}`
            : '';
        const ok = await helpers.copyText(url);
        addToast(ok ? '서버 초대 링크가 복사되었습니다.' : '링크 복사에 실패했습니다.');
    }, [server, addToast]);

    const recommendation = useMemo(() => helpers.getRecommendedDates([primarySchedule]), [primarySchedule]);
    const participantsCount = useMemo(() => {
        const set = new Set();
        Object.entries(primarySchedule.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members)) {
                members.forEach(n => n && set.add(n));
            }
        });
        return set.size;
    }, [primarySchedule]);
    const nextConfirmed = useMemo(() => {
        const today = helpers.getDateOffsetStr(0);
        const upcoming = [...(reservations || [])]
            .filter(r => r.date && r.date >= today)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));
        return upcoming[0] || null;
    }, [reservations]);
    const allChatMessages = useMemo(() => {
        const seen = new Set();
        const combined = [];
        Object.values(messages || {}).forEach(arr => {
            if (!Array.isArray(arr)) return;
            arr.forEach(m => {
                if (!m) return;
                const key = m.id != null ? String(m.id) : null;
                if (key) {
                    if (seen.has(key)) return;
                    seen.add(key);
                }
                combined.push(m);
            });
        });
        return combined.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
    }, [messages]);

    const latestChatTime = useMemo(() => {
        const last = allChatMessages[allChatMessages.length - 1];
        return Number(last?.time) || 0;
    }, [allChatMessages]);
    latestChatTimeRef.current = latestChatTime;

    const effectiveLastReadChatAt = useMemo(() => {
        const localVal = Number(lastReadChatAt) || 0;
        const remoteVal = currentUser?.name ? (Number(chatReadMap?.[currentUser.name]) || 0) : 0;
        return Math.max(localVal, remoteVal);
    }, [lastReadChatAt, chatReadMap, currentUser?.name]);

    const serverMembers = useMemo(() => {
        const seen = new Set();
        const orderedNames = [];
        const addName = (raw) => {
            const clean = security.clampText((raw || '').trim(), 24);
            if (!clean || clean === '익명' || clean === '어드민' || seen.has(clean)) return;
            seen.add(clean);
            orderedNames.push(clean);
        };
        (remoteMembers || []).forEach(m => addName(m?.name));
        Object.keys(guestUsers || {}).forEach(addName);
        if (!isAdminStealth && currentUser?.name) addName(currentUser.name);
        Object.entries(primarySchedule.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members)) members.forEach(addName);
        });
        (reservations || []).forEach(r => addName(r?.createdBy || r?.name));
        (songs || []).forEach(s => addName(s?.recommendedBy));
        (notices || []).forEach(n => addName(n?.author));

        const onlineSet = new Set(onlineMemberNames || []);
        const mapped = orderedNames.map((name, idx) => ({
            name,
            order: idx,
            color: helpers.getColorForKey(name),
            isMe: Boolean(!isAdminStealth && currentUser?.name && currentUser.name === name),
            isOnline: Boolean((!isAdminStealth && currentUser?.name && currentUser.name === name) || onlineSet.has(name))
        }));
        mapped.sort((a, b) => {
            if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
            if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
            return a.order - b.order;
        });
        return mapped;
    }, [remoteMembers, guestUsers, currentUser?.name, isAdminStealth, primarySchedule, reservations, songs, notices, onlineMemberNames]);

    const memberNames = useMemo(() => serverMembers.map(m => m.name).filter(Boolean), [serverMembers]);

    useEffect(() => {
        if (currentView !== 'chat') return;
        handleMarkLatestChatRead();
    }, [currentView, latestChatTime, handleMarkLatestChatRead]);

    const handleOpenNoticeComments = useCallback((noticeId) => {
        if (isAdminStealth || !onMarkNotifsRead) return;
        onMarkNotifsRead({ serverId, targetView: 'notices', targetId: noticeId });
    }, [isAdminStealth, onMarkNotifsRead, serverId]);

    const handleOpenSongComments = useCallback((songId) => {
        if (isAdminStealth || !onMarkNotifsRead) return;
        onMarkNotifsRead({ serverId, targetView: 'songs', targetId: songId });
    }, [isAdminStealth, onMarkNotifsRead, serverId]);

    // 공지사항 화면에 직접 진입해 게시글을 본 경우 새 게시글 알림 자동 읽음 처리
    useEffect(() => {
        if (isAdminStealth || currentView !== 'notices' || !onMarkNotifsRead) return;
        onMarkNotifsRead({ serverId, targetView: 'notices', types: ['notice_post'] });
    }, [isAdminStealth, currentView, serverId, notifications, onMarkNotifsRead]);

    const unreadChatCount = useMemo(() => {
        if (currentView === 'chat') return 0;
        const cutoff = effectiveLastReadChatAt;
        if (cutoff === 0) return 0;
        return allChatMessages.filter(m =>
            (Number(m.time) || 0) > cutoff && (!currentUser?.name || m.sender !== currentUser.name)
        ).length;
    }, [currentView, allChatMessages, effectiveLastReadChatAt, currentUser?.name]);

    const unreadNoticeCount = useMemo(() => {
        return (notifications || []).filter(n =>
            n.isUnread && String(n.serverId) === String(serverId) && n.targetView === 'notices'
        ).length;
    }, [notifications, serverId]);

    const counts = useMemo(() => ({
        reservations: reservations.length,
        participants: participantsCount,
        songs: songs.length,
        notices: notices.length,
        messages: allChatMessages.length,
        unreadChat: unreadChatCount,
        unreadNotice: unreadNoticeCount
    }), [reservations.length, participantsCount, songs.length, notices.length, allChatMessages.length, unreadChatCount, unreadNoticeCount]);

    return (
        <>
        <PullToRefresh onRefresh={handlePullRefresh}>
        <div className="min-h-screen flex flex-col bg-[#F5F5F7]">
            <a href="#main-content" className="skip-link">본문으로 바로가기</a>

            <AppleGlobalNav
                server={server}
                realtimeConnected={realtimeConnected}
                isAdminStealth={isAdminStealth}
                onExitServer={onExitServer}
                currentView={currentView}
                onNavigate={(v) => navigateTo(v)}
                onOpenFeedback={() => onOpenFeedback(effectiveUser?.name || '')}
                currentUser={effectiveUser}
                onLogout={isAdminStealth ? onExitServer : handleLogout}
                onRequestLogin={() => requireAuth('로그인', () => {})}
                members={serverMembers}
                unreadChatCount={unreadChatCount}
                onCopyServerLink={handleCopyServerLink}
                onOpenShareModal={() => setActiveModal('server_share')}
                notifications={notifications}
                unreadNotifCount={unreadNotifCount}
                joinedServers={joinedServers}
                onSelectNotification={onSelectNotification}
                onMarkAllNotifsRead={onMarkAllNotifsRead}
                onToggleMuteServer={onToggleMuteServer}
            />

            <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                <div key={currentView} className={viewAnimClass}>
                {currentView === 'home' && (
                    <HomeView
                        server={server}
                        onNavigate={(v) => navigateTo(v)}
                        onOpenFeedback={() => onOpenFeedback(effectiveUser?.name || '')}
                        onOpenServerSettings={onUpdateServerProfile ? () => setActiveModal('server_profile') : null}
                        onOpenOwnerModal={onUpdateServerMeta ? () => setActiveModal('server_owner') : null}
                        onOpenStudioFinder={() => setActiveModal('studio_finder')}
                        onOpenSettlement={(res) => setSettlementTargetId(res.id)}
                        onOpenShareModal={() => setActiveModal('server_share')}
                        onQuickCopyLink={handleCopyServerLink}
                        onLeaveServer={(!isAdminStealth && effectiveUser && onLeaveServer) ? () => onLeaveServer(server) : null}
                        counts={counts}
                        recommendation={recommendation}
                        nextConfirmed={nextConfirmed}
                        currentUser={effectiveUser}
                        isServerOwner={isServerOwner}
                        isAdminStealth={isAdminStealth}
                        members={serverMembers}
                        onLogin={handleGuestLogin}
                        onAdminAccess={onAdminAccess}
                    />
                )}

                {currentView === 'schedule' && (
                    <ScheduleSection
                        server={server}
                        serverName={server.name}
                        reservations={reservations}
                        schedule={primarySchedule}
                        currentUser={effectiveUser}
                        isServerOwner={isServerOwner}
                        isCheckMode={isScheduleCheckMode}
                        onChangeCheckMode={setIsScheduleCheckMode}
                        finishCheckRef={scheduleFinishCheckRef}
                        selectedDate={selectedResDate}
                        onSelectDate={setSelectedResDate}
                        onConfirmReservation={handleOpenConfirmReservation}
                        onEditReservation={handleOpenEditReservation}
                        onDeleteReservation={handleDeleteReservation}
                        onToggleSlot={handleToggleSlotsBatch}
                        onSetMemberTime={handleSetMemberTimeBatch}
                        onRemoveSelf={handleRemoveSelf}
                        onRequireAuth={requireAuth}
                        onOpenStudioFinder={() => setActiveModal('studio_finder')}
                        onOpenSettlement={(res) => setSettlementTargetId(res.id)}
                        addToast={addToast}
                    />
                )}

                {currentView === 'songs' && (
                    <SongSelectorView
                        songs={songs}
                        likedSongIds={likedSongIds}
                        dislikedSongIds={dislikedSongIds}
                        songDislikesMap={songDislikesMap}
                        currentUser={effectiveUser}
                        isServerOwner={isServerOwner}
                        focusTarget={focusTarget}
                        externalAddTrigger={songAddTrigger}
                        onConsumeAddTrigger={() => setSongAddTrigger(0)}
                        onRequestAddSong={(openFn) => requireAuth('곡 추천 올리기', openFn)}
                        onAddSong={handleAddSong}
                        onDeleteSong={handleDeleteSong}
                        onToggleLike={handleToggleSongLike}
                        onToggleDislike={handleToggleSongDislike}
                        onAddSongComment={handleAddSongComment}
                        onDeleteSongComment={handleDeleteSongComment}
                        onOpenComments={handleOpenSongComments}
                        onUpdateSongMeta={handleUpdateSongMeta}
                        onPlayerOpenChange={setIsPlayerOpen}
                    />
                )}

                {currentView === 'notices' && (
                    <div className="max-w-[1024px] mx-auto px-4 sm:px-6 py-6 md:py-10">
                        <NoticeSection
                            notices={notices}
                            currentUser={effectiveUser}
                            isServerOwner={isServerOwner}
                            ownerName={ownerName}
                            focusTarget={focusTarget}
                            onAddNotice={handleOpenAddNotice}
                            onAddComment={handleAddComment}
                            onDeleteComment={handleDeleteComment}
                            onOpenComments={handleOpenNoticeComments}
                            onDeleteNotice={handleDeleteNotice}
                            onEditNotice={handleEditNotice}
                            onTogglePinNotice={handleTogglePinNotice}
                        />
                    </div>
                )}

                {currentView === 'chat' && (
                    <ChatRoomView
                        serverName={server.name}
                        ownerName={ownerName}
                        isServerOwner={isServerOwner}
                        isLiveConnected={chatLiveConnected || realtimeConnected}
                        messages={allChatMessages}
                        chatReadMap={chatReadMap}
                        memberNames={memberNames}
                        onSendMessage={handleSendMessage}
                        currentUserName={effectiveUser?.name || ''}
                    />
                )}
                </div>
            </main>

            <footer className={`border-t border-[#D2D2D7] bg-[#F5F5F7] py-7 text-center text-[#86868B] ${
                isPlayerOpen ? 'pb-60 sm:pb-48 md:pb-40' : 'pb-24 md:pb-8'
            }`}>
                <div className="max-w-[1024px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px]">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
                        <span>SYNC ON · 모든 뮤지션을 위하여.</span>
                        <span className="text-[#D2D2D7]" aria-hidden="true">|</span>
                        <span className="text-[11px]">made by Lio Yu</span>
                        <a
                            href="https://www.instagram.com/lioyu0927/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] hover:text-[#047857] hover:underline transition-colors"
                        >
                            @lioyu0927
                        </a>
                    </div>
                    <button type="button" onClick={() => onOpenFeedback(currentUser?.name || '')} className="hover:text-[#1D1D1F] transition-colors shrink-0">
                        사용자 의견 보내기
                    </button>
                </div>
            </footer>
        </div>
        </PullToRefresh>

            {!activeModal && !tempRes && !authPrompt && (
                <>
                    {currentView === 'schedule' && (
                        <MobileActionFab
                            label={isScheduleCheckMode ? '체크 완료' : '내 가능일 체크'}
                            icon="check"
                            variant={isScheduleCheckMode ? 'dark' : 'mint'}
                            onClick={() => {
                                if (isScheduleCheckMode) {
                                    if (scheduleFinishCheckRef.current) scheduleFinishCheckRef.current();
                                    else setIsScheduleCheckMode(false);
                                } else {
                                    requireAuth('가능 날짜 체크', () => setIsScheduleCheckMode(true));
                                }
                            }}
                        />
                    )}
                    {currentView === 'songs' && (
                        <MobileActionFab label="곡 추천" onClick={() => setSongAddTrigger(n => n + 1)} lifted={isPlayerOpen} />
                    )}
                    {currentView === 'notices' && (
                        <MobileActionFab label="글쓰기" onClick={handleOpenAddNotice} />
                    )}
                </>
            )}

            <MobileBottomNav server={server} currentView={currentView} onNavigate={(v) => navigateTo(v)} unreadChatCount={unreadChatCount} />

            {/* 페메 스타일 플로팅 실시간 채팅 위젯 */}
            <FloatingChatWidget
                serverName={server.name}
                ownerName={ownerName}
                currentView={currentView}
                selectedDate={selectedResDate}
                messages={allChatMessages}
                chatReadMap={chatReadMap}
                lastReadChatAt={effectiveLastReadChatAt}
                unreadCount={unreadChatCount}
                currentUserName={effectiveUser?.name || ''}
                liftedForFab={currentView === 'schedule' || currentView === 'songs' || currentView === 'notices'}
                liftedForPlayer={isPlayerOpen}
                onSendMessage={handleSendMessage}
                onMarkRead={handleMarkLatestChatRead}
                onOpenFullChat={() => navigateTo('chat')}
            />

            {authPrompt && (
                <AuthRequiredModal
                    actionLabel={authPrompt.label}
                    onLogin={handleGuestLogin}
                    onAdminAccess={onAdminAccess}
                    onClose={(succeeded) => {
                        const cb = authPrompt.callback;
                        setAuthPrompt(null);
                        if (succeeded && typeof cb === 'function' && latestUserRef.current) {
                            cb(latestUserRef.current);
                        }
                    }}
                />
            )}

            {tempRes && (
                <ReservationModal
                    tempData={tempRes}
                    existingReservations={reservations}
                    favoriteStudios={favoriteStudios}
                    isEdit={isEditingRes}
                    lockedUserName={currentUser?.name || tempRes.name || ''}
                    onSave={handleSaveReservation}
                    onClose={() => { setTempRes(null); setIsEditingRes(false); }}
                />
            )}

            {activeModal === 'studio_finder' && (
                <StudioFinderModal
                    favoriteStudios={favoriteStudios}
                    onSaveFavorites={(nextFavs) => {
                        if (onUpdateServerMeta) onUpdateServerMeta(serverId, { favoriteStudios: nextFavs });
                    }}
                    onSelectStudioForReservation={(st) => {
                        handleOpenConfirmReservation({
                            date: selectedResDate,
                            location: st.name,
                            room: st.room || '',
                            mapUrl: st.mapUrl || '',
                            title: server.name ? `${server.name} 합주` : '정기 합주'
                        });
                    }}
                    onClose={() => setActiveModal(null)}
                />
            )}

            {settlementTargetId && (() => {
                const targetRes = reservations.find(r => String(r.id) === String(settlementTargetId));
                if (!targetRes) return null;
                return (
                    <SettlementModal
                        reservation={targetRes}
                        members={serverMembers}
                        favoriteStudios={favoriteStudios}
                        defaultAccount={defaultAccount}
                        currentUserName={currentUser?.name || ''}
                        onSaveSettlement={handleSaveSettlement}
                        onSaveDefaultAccount={onUpdateServerMeta ? (acc) => onUpdateServerMeta(serverId, { defaultAccount: acc }) : null}
                        onClose={() => setSettlementTargetId(null)}
                        addToast={addToast}
                    />
                );
            })()}

            {activeModal === 'server_owner' && onUpdateServerMeta && (
                <ServerOwnerModal
                    server={server}
                    currentUser={currentUser}
                    members={serverMembers}
                    onClaimOwner={() => {
                        requireAuth('서버장 등록', (user) => {
                            onUpdateServerMeta(serverId, { ownerName: user.name });
                            addToast(`${user.name}님이 이 서버의 서버장으로 등록되었습니다.`);
                        });
                    }}
                    onTransferOwner={(nextOwner) => {
                        onUpdateServerMeta(serverId, { ownerName: nextOwner });
                        addToast(`서버장 권한을 ${nextOwner}님에게 위임했습니다.`);
                    }}
                    onKickMember={(memberName) => {
                        const nextKicked = Array.from(new Set([...kickedMembers, memberName]));
                        onUpdateServerMeta(serverId, { kickedMembers: nextKicked });
                        addToast(`${memberName}님을 서버에서 강퇴했습니다.`);
                    }}
                    onUnkickMember={(memberName) => {
                        const nextKicked = kickedMembers.filter(n => n !== memberName);
                        onUpdateServerMeta(serverId, { kickedMembers: nextKicked });
                        addToast(`${memberName}님의 차단을 해제했습니다.`);
                    }}
                    onUpdatePasscode={(pw) => onUpdateServerPasscode ? onUpdateServerPasscode(serverId, pw) : Promise.resolve()}
                    onOpenProfileSettings={onUpdateServerProfile ? () => setActiveModal('server_profile') : null}
                    onDeleteServer={onDeleteServer ? () => onDeleteServer(serverId, server.name) : null}
                    onClose={() => setActiveModal(null)}
                />
            )}

            {activeModal === 'notice' && (
                <NoticeModal onSave={handleAddNotice} onClose={() => setActiveModal(null)} />
            )}

            {activeModal === 'server_profile' && onUpdateServerProfile && (
                <ServerProfileModal
                    server={server}
                    onSave={(payload) => onUpdateServerProfile(serverId, payload)}
                    onClose={() => setActiveModal(null)}
                />
            )}

            {activeModal === 'server_share' && (
                <ServerShareModal
                    server={server}
                    currentView={currentView}
                    onClose={() => setActiveModal(null)}
                    onCopied={(ok, type) => {
                        if (ok) {
                            trafficTracker.track('server_share', {
                                serverId,
                                path: pathname,
                                actor: latestUserRef.current?.name || 'guest',
                                detail: type === 'invite' ? '단톡방 초대 문구 복사' : '서버 링크 복사'
                            });
                            addToast(type === 'invite' ? '단톡방 초대 문구가 복사되었습니다.' : '서버 링크가 복사되었습니다.');
                        } else {
                            addToast('복사에 실패했습니다.');
                        }
                    }}
                />
            )}
        </>
    );
};
