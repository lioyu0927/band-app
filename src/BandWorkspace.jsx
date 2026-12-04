import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabaseClient } from './config/supabase.js';
import { security } from './utils/security.js';
import { helpers, STYLES } from './utils/helpers.js';
import { isDbSetupError, dbMappers } from './utils/mappers.js';
import { trafficTracker } from './utils/traffic.js';
import { useStorage } from './utils/useStorage.js';
import { Icon } from './components/Icon.jsx';
import { SectionHeader } from './components/Common.jsx';
import { Sidebar, MobileTopBar, MobileBottomNav, MobileActionFab } from './components/Layout.jsx';
import {
    AuthRequiredModal,
    GroupModal,
    MemberModal,
    NoticeModal,
    CommentModal,
    ReservationModal,
    HelpModal
} from './components/Modals.jsx';
import { HomeView } from './views/HomeView.jsx';
import { ScheduleSection } from './views/ScheduleSection.jsx';
import { SongSelectorView } from './views/SongSelectorView.jsx';
import { NoticeSection } from './views/NoticeSection.jsx';
import { ChatMainView, ChatRoomView } from './views/ChatViews.jsx';

const CHAT_ROOMS = [
    { id: 1, name: '전체 공지 및 잡담', description: '우리 밴드 멤버 누구나 자유롭게 이야기하는 공간' },
    { id: 2, name: '합주 및 세션 조율', description: '일정 변경이나 파트별 연습 조율 소통 방' },
    { id: 3, name: '장비 및 음향 공유', description: '이펙터, 앰프, 악기 세팅 팁을 나누는 채널' }
];

const VIEW_LABELS = {
    home: '시작 홈',
    schedule: '합주 일정 · 조율',
    songs: '합주곡 추천 · 투표',
    notices: '공지사항 · 게시판',
    chat_list: '팀 실시간 채팅',
    chat_room: '팀 실시간 채팅'
};

export const BandWorkspace = ({ server, onExitServer, onAdminAccess, addToast }) => {
    const serverId = server.id;
    const prefix = `band_s_${serverId}_`;

    const [guestUsers, setGuestUsers] = useStorage(`${prefix}guest_users`, {});
    const [currentUser, setCurrentUser] = useStorage(`${prefix}current_user`, null, { syncTabs: false });
    const [reservations, setReservations] = useStorage(`${prefix}reservations`, []);
    const [songs, setSongs] = useStorage(`${prefix}songs`, []);
    const [likedSongIds, setLikedSongIds] = useStorage(`${prefix}liked_songs`, [], { syncTabs: false });
    const [notices, setNotices] = useStorage(`${prefix}notices`, []);
    const [coordinations, setCoordinations] = useStorage(`${prefix}coordinations`, []);
    const [joinedRooms, setJoinedRooms] = useStorage(`${prefix}joined_rooms`, [1, 2], { syncTabs: false });
    const [messages, setMessages] = useStorage(`${prefix}messages`, {});

    const initialRoute = useMemo(() => helpers.parseRouteFromPath(window.location.pathname, CHAT_ROOMS), []);
    const [currentView, setCurrentView] = useState(initialRoute.view);
    const [activeChatId, setActiveChatId] = useState(initialRoute.activeChatId);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const [realtimeConnected, setRealtimeConnected] = useState(false);
    const [selectedResDate, setSelectedResDate] = useState(() => helpers.getDateOffsetStr(0));
    const [songAddTrigger, setSongAddTrigger] = useState(0);

    const [activeModal, setActiveModal] = useState(null);
    const [targetGroupId, setTargetGroupId] = useState(null);
    const [newestGroupId, setNewestGroupId] = useState(null);
    const [targetNoticeId, setTargetNoticeId] = useState(null);
    const [tempRes, setTempRes] = useState(null);
    const [isEditingRes, setIsEditingRes] = useState(false);
    const [authPrompt, setAuthPrompt] = useState(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);

    const latestUserRef = useRef(currentUser);
    latestUserRef.current = currentUser;
    const guestUsersRef = useRef(guestUsers);
    guestUsersRef.current = guestUsers;
    const membersDbDisabledRef = useRef(false);
    const prevViewRef = useRef(null);

    const navigateTo = useCallback((view, chatId = null, replace = false) => {
        setCurrentView(view);
        setActiveChatId(view === 'chat_room' ? chatId : null);
        const nextPath = helpers.buildPathFromRoute(view, chatId);
        try {
            if (window.location.pathname !== nextPath) {
                if (replace) window.history.replaceState({ view, chatId }, '', nextPath);
                else window.history.pushState({ view, chatId }, '', nextPath);
            }
        } catch {}
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, []);

    useEffect(() => {
        const onPopState = () => {
            const parsed = helpers.parseRouteFromPath(window.location.pathname, CHAT_ROOMS);
            setCurrentView(parsed.view);
            setActiveChatId(parsed.activeChatId);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    useEffect(() => {
        const label = VIEW_LABELS[currentView] || '합주실 대시보드';
        document.title = `${server.name} · ${label}`;
        if (prevViewRef.current !== currentView) {
            prevViewRef.current = currentView;
            trafficTracker.track('page_view', {
                serverId,
                path: helpers.buildPathFromRoute(currentView, activeChatId),
                actor: latestUserRef.current?.name || 'guest',
                detail: `${label} 조회`
            });
        }
    }, [currentView, activeChatId, server.name, serverId]);

    // 초기 DB 동기화 (5개 워크스페이스 테이블)
    useEffect(() => {
        if (!supabaseClient) return;
        let cancelled = false;
        const loadWorkspaceData = async () => {
            try {
                const [resQ, coordQ, songQ, noticeQ, msgQ] = await Promise.all([
                    supabaseClient.from('reservations').select('*').eq('server_id', String(serverId)),
                    supabaseClient.from('coordinations').select('*').eq('server_id', String(serverId)),
                    supabaseClient.from('songs').select('*').eq('server_id', String(serverId)),
                    supabaseClient.from('notices').select('*').eq('server_id', String(serverId)).order('created_at', { ascending: false }),
                    supabaseClient.from('messages').select('*').eq('server_id', String(serverId)).order('time', { ascending: true })
                ]);
                if (cancelled) return;
                if (!resQ.error && Array.isArray(resQ.data)) {
                    setReservations(resQ.data.map(dbMappers.toReservation));
                }
                if (!coordQ.error && Array.isArray(coordQ.data)) {
                    setCoordinations(coordQ.data.map(dbMappers.toCoordination));
                }
                if (!songQ.error && Array.isArray(songQ.data)) {
                    setSongs(songQ.data.map(dbMappers.toSong));
                }
                if (!noticeQ.error && Array.isArray(noticeQ.data)) {
                    setNotices(noticeQ.data.map(dbMappers.toNotice));
                }
                if (!msgQ.error && Array.isArray(msgQ.data)) {
                    setMessages(dbMappers.toMessagesMap(msgQ.data));
                }
            } catch {}
        };
        loadWorkspaceData();
        return () => { cancelled = true; };
    }, [serverId]);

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
                    if (delId) setCoordinations(prev => prev.filter(c => String(c.id) !== String(delId)));
                    return;
                }
                if (payload.new) {
                    const mapped = dbMappers.toCoordination(payload.new);
                    setCoordinations(prev => upsertById(prev, mapped));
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
                    setSongs(prev => upsertById(prev, mapped));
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
            .subscribe((status) => {
                setRealtimeConnected(status === 'SUBSCRIBED');
            });

        return () => {
            setRealtimeConnected(false);
            supabaseClient.removeChannel(channel);
        };
    }, [serverId]);

    // 다중 기기 동기화 게스트 로그인 (public.server_members + localStorage 폴백)
    const handleGuestLogin = useCallback(async (rawName, password) => {
        const name = security.clampText((rawName || '').trim(), 24);
        if (!name) return { error: '사용할 이름(닉네임)을 입력해 주세요.' };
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
                    }
                } else if (data) {
                    remoteFound = { salt: data.salt, hash: data.password_hash };
                }
            } catch {
                dbAvailable = false;
            }
        }

        const finishLogin = (userObj, isNew) => {
            latestUserRef.current = userObj;
            setCurrentUser(userObj);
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
            return finishLogin({ name }, false);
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
            if (dbAvailable && supabaseClient) {
                Promise.resolve(supabaseClient.from('server_members').upsert([{
                    id: `${serverId}::${name}`,
                    server_id: String(serverId),
                    name,
                    salt,
                    password_hash: hash
                }])).catch(() => {});
            }
            return finishLogin({ name }, false);
        }

        // 3) 신규 계정 생성
        const salt = security.createSalt();
        const hash = await security.hashGuestPassword(password, salt);
        setGuestUsers(prev => ({ ...prev, [name]: { salt, hash, createdAt: Date.now() } }));
        if (dbAvailable && supabaseClient) {
            try {
                const { error } = await supabaseClient.from('server_members').insert([{
                    id: `${serverId}::${name}`,
                    server_id: String(serverId),
                    name,
                    salt,
                    password_hash: hash
                }]);
                if (error && isDbSetupError(error)) {
                    membersDbDisabledRef.current = true;
                }
            } catch {}
        }
        return finishLogin({ name }, true);
    }, [serverId, setGuestUsers, setCurrentUser, addToast]);

    const handleLogout = useCallback(() => {
        const prevName = latestUserRef.current?.name;
        latestUserRef.current = null;
        setCurrentUser(null);
        if (prevName) addToast(`${prevName}님, 로그아웃되었습니다.`);
    }, [setCurrentUser, addToast]);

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
                name: user.name,
                createdBy: user.name
            });
        });
    }, [requireAuth, selectedResDate]);

    const handleOpenEditReservation = useCallback((res) => {
        if (!security.isOwner(res.createdBy || res.name, latestUserRef.current)) {
            addToast('본인이 작성한 합주 일정만 수정할 수 있습니다.');
            return;
        }
        setIsEditingRes(true);
        setTempRes({ ...res });
    }, [addToast]);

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
            if (!existing || !security.isOwner(existing.createdBy || existing.name, user)) {
                addToast('본인이 작성한 합주 일정만 수정할 수 있습니다.');
                setTempRes(null);
                return;
            }
            const updated = {
                ...existing,
                date: data.date,
                time: data.time,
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
    }, [isEditingRes, reservations, serverId, setReservations, addToast]);

    const handleDeleteReservation = useCallback((id) => {
        const target = reservations.find(r => String(r.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.createdBy || target.name, latestUserRef.current)) {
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
    }, [reservations, serverId, setReservations, addToast]);

    // === 합주 일정 조율 ===
    const handleOpenAddGroup = useCallback(() => {
        requireAuth('새 팀 만들기', () => setActiveModal('group'));
    }, [requireAuth]);

    const handleAddGroup = useCallback((name) => {
        const user = latestUserRef.current;
        if (!user) return;
        const newGroup = {
            id: helpers.generateId(),
            name,
            createdBy: user.name,
            members: [{ name: user.name, color: helpers.getColorForKey(user.name) }],
            slots: {}
        };
        setCoordinations(prev => [...prev, newGroup]);
        setNewestGroupId(newGroup.id);
        setActiveModal(null);
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').insert([dbMappers.fromCoordination(newGroup, serverId)])
            ).catch(() => {});
        }
        trafficTracker.track('coordination_update', {
            serverId,
            path: '/schedule',
            actor: user.name,
            detail: `팀 생성: ${name}`
        });
        addToast(`'${name}' 팀이 생성되었습니다.`);
    }, [serverId, setCoordinations, addToast]);

    const handleDeleteGroup = useCallback((groupId) => {
        const target = coordinations.find(g => String(g.id) === String(groupId));
        if (!target) return;
        if (!security.isOwner(target.createdBy, latestUserRef.current)) {
            addToast('팀을 생성한 본인 계정만 팀을 삭제할 수 있습니다.');
            return;
        }
        setCoordinations(prev => prev.filter(g => String(g.id) !== String(groupId)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').delete().eq('id', String(groupId)).eq('server_id', String(serverId))
            ).catch(() => {});
        }
        addToast(`'${target.name}' 팀이 삭제되었습니다.`, () => {
            setCoordinations(prev => [...prev, target]);
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(target, serverId)])
                ).catch(() => {});
            }
        });
    }, [coordinations, serverId, setCoordinations, addToast]);

    const handleOpenAddMember = useCallback((groupId) => {
        requireAuth('멤버 초대', () => {
            setTargetGroupId(groupId);
            setActiveModal('member');
        });
    }, [requireAuth]);

    const handleAddMemberToGroup = useCallback((groupId, memberName) => {
        const clean = security.clampText((memberName || '').trim(), 24);
        if (!clean) return;
        let updatedGroup = null;
        let duplicate = false;
        setCoordinations(prev => prev.map(g => {
            if (String(g.id) !== String(groupId)) return g;
            if ((g.members || []).some(m => m.name === clean)) {
                duplicate = true;
                return g;
            }
            updatedGroup = {
                ...g,
                members: [...(g.members || []), { name: clean, color: helpers.getColorForKey(clean) }]
            };
            return updatedGroup;
        }));
        if (duplicate) {
            addToast(`'${clean}'님은 이미 이 팀에 참여 중입니다.`);
            return;
        }
        if (updatedGroup && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(updatedGroup, serverId)])
            ).catch(() => {});
        }
        addToast(`'${clean}'님이 팀에 추가되었습니다.`);
    }, [serverId, setCoordinations, addToast]);

    const handleEnsureSelfInGroup = useCallback((groupId, memberName) => {
        const clean = security.clampText((memberName || '').trim(), 24);
        if (!clean) return;
        let updatedGroup = null;
        setCoordinations(prev => prev.map(g => {
            if (String(g.id) !== String(groupId)) return g;
            if ((g.members || []).some(m => m.name === clean)) return g;
            updatedGroup = {
                ...g,
                members: [...(g.members || []), { name: clean, color: helpers.getColorForKey(clean) }]
            };
            return updatedGroup;
        }));
        if (updatedGroup && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(updatedGroup, serverId)])
            ).catch(() => {});
        }
    }, [serverId, setCoordinations]);

    const handleDeleteMember = useCallback((groupId, memberName) => {
        const user = latestUserRef.current;
        const targetGroup = coordinations.find(g => String(g.id) === String(groupId));
        if (!targetGroup) return;
        const allowed = security.isOwner(memberName, user) || security.isOwner(targetGroup.createdBy, user);
        if (!allowed) {
            addToast('본인 또는 팀 생성자만 멤버를 삭제할 수 있습니다.');
            return;
        }
        const nextSlots = {};
        const prevTimes = targetGroup.slots?.__times || {};
        const nextTimes = {};
        Object.entries(targetGroup.slots || {}).forEach(([dk, list]) => {
            if (dk === '__times') return;
            const filtered = (Array.isArray(list) ? list : []).filter(n => n !== memberName);
            if (filtered.length > 0) nextSlots[dk] = filtered;
        });
        Object.entries(prevTimes).forEach(([dk, perMember]) => {
            if (!perMember || typeof perMember !== 'object') return;
            const copy = { ...perMember };
            delete copy[memberName];
            if (Object.keys(copy).length > 0) nextTimes[dk] = copy;
        });
        if (Object.keys(nextTimes).length > 0) nextSlots.__times = nextTimes;

        const updatedGroup = {
            ...targetGroup,
            members: (targetGroup.members || []).filter(m => m.name !== memberName),
            slots: nextSlots
        };
        setCoordinations(prev => prev.map(g => String(g.id) === String(groupId) ? updatedGroup : g));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(updatedGroup, serverId)])
            ).catch(() => {});
        }
        addToast(`'${memberName}' 멤버와 체크한 날짜가 삭제되었습니다.`);
    }, [coordinations, serverId, setCoordinations, addToast]);

    const handleToggleSlot = useCallback((groupId, dateKey, action) => {
        const user = latestUserRef.current;
        if (!user?.name) return;
        const memberName = user.name;
        let updatedGroup = null;
        setCoordinations(prev => prev.map(g => {
            if (String(g.id) !== String(groupId)) return g;
            const current = Array.isArray(g.slots?.[dateKey]) ? g.slots[dateKey] : [];
            const nextList = action === 'add'
                ? (current.includes(memberName) ? current : [...current, memberName])
                : current.filter(n => n !== memberName);
            const nextSlots = { ...(g.slots || {}) };
            if (nextList.length > 0) nextSlots[dateKey] = nextList;
            else delete nextSlots[dateKey];

            if (action === 'remove' && nextSlots.__times?.[dateKey]) {
                const nextTimes = { ...nextSlots.__times };
                const dayTimes = { ...nextTimes[dateKey] };
                delete dayTimes[memberName];
                if (Object.keys(dayTimes).length > 0) nextTimes[dateKey] = dayTimes;
                else delete nextTimes[dateKey];
                if (Object.keys(nextTimes).length > 0) nextSlots.__times = nextTimes;
                else delete nextSlots.__times;
            }

            const hasMember = (g.members || []).some(m => m.name === memberName);
            const nextMembers = (action === 'add' && !hasMember)
                ? [...(g.members || []), { name: memberName, color: helpers.getColorForKey(memberName) }]
                : (g.members || []);

            updatedGroup = { ...g, members: nextMembers, slots: nextSlots };
            return updatedGroup;
        }));
        if (updatedGroup && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(updatedGroup, serverId)])
            ).catch(() => {});
        }
        trafficTracker.track('coordination_update', {
            serverId,
            path: '/schedule',
            actor: memberName,
            detail: `${dateKey} ${action === 'add' ? '가능 체크' : '체크 해제'}`
        });
    }, [serverId, setCoordinations]);

    const handleSetMemberTime = useCallback((groupId, dateKey, timePref) => {
        const user = latestUserRef.current;
        if (!user?.name) return;
        const memberName = user.name;
        const allowedPresets = new Set(['all', 'morning', 'afternoon', 'evening']);
        const presets = Array.isArray(timePref?.presets)
            ? timePref.presets.filter(p => allowedPresets.has(p))
            : [];
        const custom = security.clampText((timePref?.custom || '').trim(), 30);
        const normalizedPref = (presets.length === 0 && !custom)
            ? { presets: ['all'], custom: '' }
            : { presets, custom };

        let updatedGroup = null;
        setCoordinations(prev => prev.map(g => {
            if (String(g.id) !== String(groupId)) return g;
            const current = Array.isArray(g.slots?.[dateKey]) ? g.slots[dateKey] : [];
            const nextList = current.includes(memberName) ? current : [...current, memberName];
            const nextTimes = { ...(g.slots?.__times || {}) };
            nextTimes[dateKey] = { ...(nextTimes[dateKey] || {}), [memberName]: normalizedPref };
            const nextSlots = { ...(g.slots || {}), [dateKey]: nextList, __times: nextTimes };
            const hasMember = (g.members || []).some(m => m.name === memberName);
            const nextMembers = hasMember
                ? (g.members || [])
                : [...(g.members || []), { name: memberName, color: helpers.getColorForKey(memberName) }];
            updatedGroup = { ...g, members: nextMembers, slots: nextSlots };
            return updatedGroup;
        }));
        if (updatedGroup && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('coordinations').upsert([dbMappers.fromCoordination(updatedGroup, serverId)])
            ).catch(() => {});
        }
    }, [serverId, setCoordinations]);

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
            createdAt: Date.now()
        };
        setSongs(prev => [newSong, ...prev]);
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('songs').insert([dbMappers.fromSong(newSong, serverId)])
            ).catch(() => {});
        }
        trafficTracker.track('song_add', {
            serverId,
            path: '/songs',
            actor: user.name,
            detail: `${newSong.title} - ${newSong.artist}`
        });
        addToast(`'${newSong.title}' 곡이 추천 목록에 등록되었습니다.`);
    }, [songs, serverId, setSongs, addToast]);

    const handleDeleteSong = useCallback((id) => {
        const target = songs.find(s => String(s.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.recommendedBy, latestUserRef.current)) {
            addToast('곡을 추천한 본인 계정만 삭제할 수 있습니다.');
            return;
        }
        setSongs(prev => prev.filter(s => String(s.id) !== String(id)));
        setLikedSongIds(prev => prev.filter(x => String(x) !== String(id)));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('songs').delete().eq('id', String(id)).eq('server_id', String(serverId))
            ).catch(() => {});
        }
        addToast(`'${target.title}' 곡이 삭제되었습니다.`, () => {
            setSongs(prev => [target, ...prev]);
            if (supabaseClient) {
                Promise.resolve(
                    supabaseClient.from('songs').upsert([dbMappers.fromSong(target, serverId)])
                ).catch(() => {});
            }
        });
    }, [songs, serverId, setSongs, setLikedSongIds, addToast]);

    const handleToggleSongLike = useCallback((songId) => {
        if (!security.allowRate(`song_like_${serverId}`, 30, 60000)) return;
        const alreadyLiked = likedSongIds.includes(songId);
        const delta = alreadyLiked ? -1 : 1;
        setLikedSongIds(prev => alreadyLiked ? prev.filter(id => id !== songId) : [...prev, songId]);
        let nextLikes = 0;
        setSongs(prev => prev.map(s => {
            if (String(s.id) !== String(songId)) return s;
            nextLikes = Math.max(0, (Number(s.likes) || 0) + delta);
            return { ...s, likes: nextLikes };
        }));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.rpc('adjust_song_likes', {
                    p_song_id: String(songId),
                    p_server_id: String(serverId),
                    p_delta: delta
                })
            ).then(({ data, error }) => {
                if (!error && typeof data === 'number') {
                    setSongs(prev => prev.map(s => String(s.id) === String(songId) ? { ...s, likes: data } : s));
                } else if (error) {
                    Promise.resolve(
                        supabaseClient.from('songs').update({ likes: nextLikes }).eq('id', String(songId)).eq('server_id', String(serverId))
                    ).catch(() => {});
                }
            }).catch(() => {});
        }
    }, [likedSongIds, serverId, setLikedSongIds, setSongs]);

    const handleUpdateSongMeta = useCallback((songId, patch) => {
        let updatedSong = null;
        setSongs(prev => prev.map(s => {
            if (String(s.id) !== String(songId)) return s;
            updatedSong = { ...s, ...patch };
            return updatedSong;
        }));
        if (updatedSong && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('songs').upsert([dbMappers.fromSong(updatedSong, serverId)])
            ).catch(() => {});
        }
    }, [serverId, setSongs]);

    // === 아지트 소식통 ===
    const handleOpenAddNotice = useCallback(() => {
        requireAuth('새 소식 작성', () => setActiveModal('notice'));
    }, [requireAuth]);

    const handleAddNotice = useCallback(({ title, content }) => {
        const user = latestUserRef.current;
        if (!user) return;
        const newNotice = {
            id: helpers.generateId(),
            title,
            content,
            author: user.name,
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
        addToast('새 소식이 등록되었습니다.');
    }, [serverId, setNotices, addToast]);

    const handleEditNotice = useCallback((id, { title, content }) => {
        const target = notices.find(n => String(n.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.author, latestUserRef.current)) {
            addToast('글을 작성한 본인 계정만 수정할 수 있습니다.');
            return;
        }
        const updated = { ...target, title, content };
        setNotices(prev => prev.map(n => String(n.id) === String(id) ? updated : n));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updated, serverId)])
            ).catch(() => {});
        }
        addToast('게시글이 수정되었습니다.');
    }, [notices, serverId, setNotices, addToast]);

    const handleDeleteNotice = useCallback((id) => {
        const target = notices.find(n => String(n.id) === String(id));
        if (!target) return;
        if (!security.isOwner(target.author, latestUserRef.current)) {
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
    }, [notices, serverId, setNotices, addToast]);

    const handleOpenAddComment = useCallback((noticeId) => {
        requireAuth('댓글 작성', () => {
            setTargetNoticeId(noticeId);
            setActiveModal('comment');
        });
    }, [requireAuth]);

    const handleAddComment = useCallback((text) => {
        const user = latestUserRef.current;
        if (!user || !targetNoticeId) return;
        let updatedNotice = null;
        setNotices(prev => prev.map(n => {
            if (String(n.id) !== String(targetNoticeId)) return n;
            const nextComments = [...(n.comments || []), { id: helpers.generateId(), name: user.name, text, time: Date.now() }];
            updatedNotice = { ...n, comments: nextComments };
            return updatedNotice;
        }));
        setActiveModal(null);
        setTargetNoticeId(null);
        if (updatedNotice && supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updatedNotice, serverId)])
            ).catch(() => {});
        }
        addToast('댓글이 등록되었습니다.');
    }, [targetNoticeId, serverId, setNotices, addToast]);

    const handleDeleteComment = useCallback((noticeId, commentIdx) => {
        const user = latestUserRef.current;
        const target = notices.find(n => String(n.id) === String(noticeId));
        if (!target) return;
        const comment = (target.comments || [])[commentIdx];
        if (!comment) return;
        if (!security.isOwner(comment.name, user)) {
            addToast('본인이 작성한 댓글만 삭제할 수 있습니다.');
            return;
        }
        const updatedNotice = {
            ...target,
            comments: (target.comments || []).filter((_, i) => i !== commentIdx)
        };
        setNotices(prev => prev.map(n => String(n.id) === String(noticeId) ? updatedNotice : n));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('notices').upsert([dbMappers.fromNotice(updatedNotice, serverId)])
            ).catch(() => {});
        }
        addToast('댓글이 삭제되었습니다.');
    }, [notices, serverId, setNotices, addToast]);

    // === 채팅 ===
    const handleJoinRoom = useCallback((roomId) => {
        setJoinedRooms(prev => prev.includes(roomId) ? prev : [...prev, roomId]);
        navigateTo('chat_room', roomId);
    }, [setJoinedRooms, navigateTo]);

    const handleSendMessage = useCallback((roomId, rawText) => {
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
        setMessages(prev => ({
            ...prev,
            [roomId]: [...(prev[roomId] || []), newMsg]
        }));
        if (supabaseClient) {
            Promise.resolve(
                supabaseClient.from('messages').insert([{
                    id: newMsg.id,
                    server_id: String(serverId),
                    room_id: Number(roomId),
                    sender: newMsg.sender,
                    text: newMsg.text,
                    time: newMsg.time
                }])
            ).catch(() => {});
        }
        trafficTracker.track('chat_send', {
            serverId,
            path: `/chat/${roomId}`,
            actor: user.name,
            detail: text.slice(0, 60)
        });
        return true;
    }, [serverId, setMessages, requireAuth, addToast]);

    const recommendation = useMemo(() => helpers.getRecommendedDates(coordinations), [coordinations]);
    const nextConfirmed = useMemo(() => {
        const today = helpers.getDateOffsetStr(0);
        const upcoming = [...(reservations || [])]
            .filter(r => r.date && r.date >= today)
            .sort((a, b) => String(a.date).localeCompare(String(b.date)));
        return upcoming[0] || null;
    }, [reservations]);
    const activeChatRoom = useMemo(() => CHAT_ROOMS.find(r => r.id === activeChatId) || null, [activeChatId]);

    const counts = useMemo(() => ({
        reservations: reservations.length,
        coordinations: coordinations.length,
        songs: songs.length,
        notices: notices.length,
        joinedRooms: joinedRooms.length
    }), [reservations.length, coordinations.length, songs.length, notices.length, joinedRooms.length]);

    return (
        <div className="min-h-screen flex flex-col lg:flex-row">
            <a href="#main-content" className="skip-link">본문으로 바로가기</a>

            <Sidebar
                server={server}
                realtimeConnected={realtimeConnected}
                onExitServer={onExitServer}
                currentView={currentView}
                onNavigate={(v) => navigateTo(v)}
                onOpenHelp={() => setIsHelpOpen(true)}
                isMobileOpen={isMobileMenuOpen}
                onCloseMobile={() => setIsMobileMenuOpen(false)}
                currentUser={currentUser}
                onLogout={handleLogout}
            />

            <div className="flex-1 min-w-0 flex flex-col">
                <MobileTopBar
                    currentView={currentView}
                    onOpenMenu={() => setIsMobileMenuOpen(true)}
                    onNavigate={(v) => navigateTo(v)}
                    onOpenHelp={() => setIsHelpOpen(true)}
                />

                <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                    {currentView === 'home' && (
                        <HomeView
                            server={server}
                            realtimeConnected={realtimeConnected}
                            onExitServer={onExitServer}
                            onNavigate={(v) => navigateTo(v)}
                            onOpenHelp={() => setIsHelpOpen(true)}
                            counts={counts}
                            recommendation={recommendation}
                            nextConfirmed={nextConfirmed}
                            currentUser={currentUser}
                            onLogin={handleGuestLogin}
                            onLogout={handleLogout}
                            onAdminAccess={onAdminAccess}
                        />
                    )}

                    {currentView === 'schedule' && (
                        <ScheduleSection
                            reservations={reservations}
                            coordinations={coordinations}
                            newestGroupId={newestGroupId}
                            currentUser={currentUser}
                            selectedDate={selectedResDate}
                            onSelectDate={setSelectedResDate}
                            onConfirmReservation={handleOpenConfirmReservation}
                            onEditReservation={handleOpenEditReservation}
                            onDeleteReservation={handleDeleteReservation}
                            onAddGroup={handleOpenAddGroup}
                            onDeleteGroup={handleDeleteGroup}
                            onAddMember={handleOpenAddMember}
                            onDeleteMember={handleDeleteMember}
                            onEnsureSelfInGroup={handleEnsureSelfInGroup}
                            onToggleSlot={handleToggleSlot}
                            onSetMemberTime={handleSetMemberTime}
                            onRequireAuth={requireAuth}
                        />
                    )}

                    {currentView === 'songs' && (
                        <SongSelectorView
                            songs={songs}
                            likedSongIds={likedSongIds}
                            currentUser={currentUser}
                            externalAddTrigger={songAddTrigger}
                            onRequestAddSong={(openFn) => requireAuth('곡 추천 올리기', openFn)}
                            onAddSong={handleAddSong}
                            onDeleteSong={handleDeleteSong}
                            onToggleLike={handleToggleSongLike}
                            onUpdateSongMeta={handleUpdateSongMeta}
                            onPlayerOpenChange={setIsPlayerOpen}
                        />
                    )}

                    {currentView === 'notices' && (
                        <div className="max-w-7xl mx-auto px-4 md:px-8 py-4 md:py-7">
                            <NoticeSection
                                notices={notices}
                                currentUser={currentUser}
                                onAddNotice={handleOpenAddNotice}
                                onAddComment={handleOpenAddComment}
                                onDeleteComment={handleDeleteComment}
                                onDeleteNotice={handleDeleteNotice}
                                onEditNotice={handleEditNotice}
                            />
                        </div>
                    )}

                    {currentView === 'chat_list' && (
                        <ChatMainView
                            rooms={CHAT_ROOMS}
                            joinedIds={joinedRooms}
                            onJoin={handleJoinRoom}
                            onEnter={(rid) => navigateTo('chat_room', rid)}
                        />
                    )}

                    {currentView === 'chat_room' && (
                        <ChatRoomView
                            room={activeChatRoom}
                            messages={messages[activeChatId] || []}
                            onSendMessage={handleSendMessage}
                            onBack={() => navigateTo('chat_list')}
                            currentUserName={currentUser?.name || ''}
                        />
                    )}
                </main>

                <footer className={`border-t border-white/[0.07] py-6 text-center text-[#7A7A80] ${
                    isPlayerOpen ? 'pb-60 sm:pb-48 lg:pb-40' : 'pb-24 lg:pb-8'
                }`}>
                    <p className="text-xs font-medium tracking-tight">모든 뮤지션을 위하여.</p>
                </footer>
            </div>

            {!activeModal && !tempRes && !authPrompt && !isHelpOpen && !isMobileMenuOpen && (
                <>
                    {currentView === 'schedule' && (
                        <MobileActionFab label="합주 확정" onClick={() => handleOpenConfirmReservation({ date: selectedResDate })} />
                    )}
                    {currentView === 'songs' && (
                        <MobileActionFab label="곡 추천" onClick={() => setSongAddTrigger(n => n + 1)} lifted={isPlayerOpen} />
                    )}
                    {currentView === 'notices' && (
                        <MobileActionFab label="글쓰기" onClick={handleOpenAddNotice} />
                    )}
                </>
            )}

            <MobileBottomNav currentView={currentView} onNavigate={(v) => navigateTo(v)} />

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
                    isEdit={isEditingRes}
                    lockedUserName={currentUser?.name || tempRes.name || ''}
                    onSave={handleSaveReservation}
                    onClose={() => { setTempRes(null); setIsEditingRes(false); }}
                />
            )}

            {activeModal === 'group' && (
                <GroupModal onSave={handleAddGroup} onClose={() => setActiveModal(null)} />
            )}

            {activeModal === 'member' && targetGroupId && (
                <MemberModal
                    onSave={(memberName) => {
                        handleAddMemberToGroup(targetGroupId, memberName);
                        setActiveModal(null);
                    }}
                    onClose={() => setActiveModal(null)}
                />
            )}

            {activeModal === 'notice' && (
                <NoticeModal onSave={handleAddNotice} onClose={() => setActiveModal(null)} />
            )}

            {activeModal === 'comment' && targetNoticeId && (
                <CommentModal onSave={handleAddComment} onClose={() => { setActiveModal(null); setTargetNoticeId(null); }} />
            )}

            {isHelpOpen && <HelpModal onClose={() => setIsHelpOpen(false)} />}
        </div>
    );
};
