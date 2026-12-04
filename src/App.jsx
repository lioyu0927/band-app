import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { supabaseClient } from './config/supabase.js';
import { security } from './utils/security.js';
import { helpers } from './utils/helpers.js';
import { isDbSetupError, dbMappers } from './utils/mappers.js';
import { trafficTracker } from './utils/traffic.js';
import { submitUserFeedback } from './utils/feedback.js';
import { useStorage } from './utils/useStorage.js';
import { ServerPasscodeModal, FeedbackModal } from './components/Modals.jsx';
import { ServerLobbyView } from './views/ServerLobbyView.jsx';
import { BandWorkspace } from './BandWorkspace.jsx';
import { AdminDashboardView } from './admin/AdminDashboardView.jsx';

const UNLOCKED_SERVERS_KEY = 'band_unlocked_servers';

const readUnlockedServerIds = () => {
    try {
        const raw = sessionStorage.getItem(UNLOCKED_SERVERS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

const markServerUnlocked = (serverId) => {
    try {
        const prev = readUnlockedServerIds();
        const idStr = String(serverId);
        if (!prev.includes(idStr)) {
            sessionStorage.setItem(UNLOCKED_SERVERS_KEY, JSON.stringify([...prev, idStr]));
        }
    } catch {}
};

const isServerUnlocked = (serverId) => readUnlockedServerIds().includes(String(serverId));

const clearServerUnlocked = (serverId) => {
    try {
        const next = readUnlockedServerIds().filter(id => id !== String(serverId));
        sessionStorage.setItem(UNLOCKED_SERVERS_KEY, JSON.stringify(next));
    } catch {}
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
    const [activeServerId, setActiveServerId] = useStorage('band_active_server_id', null, { syncTabs: false });
    const [isAdminOpen, setIsAdminOpen] = useState(false);
    const [onlineCount, setOnlineCount] = useState(1);
    const [serverDbStatus, setServerDbStatus] = useState(supabaseClient ? 'loading' : 'local');
    const [isRefreshingServers, setIsRefreshingServers] = useState(false);
    const [pendingPasscodeServer, setPendingPasscodeServer] = useState(null);
    const [feedbackModalUser, setFeedbackModalUser] = useState(null); // null = closed, string = default author name
    const [toasts, setToasts] = useState([]);

    const toastTimersRef = useRef({});
    const serversRef = useRef(servers);
    serversRef.current = servers;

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
            const { data, error } = await supabaseClient
                .from('servers')
                .select('*')
                .order('created_at', { ascending: false });
            if (error) {
                setServerDbStatus(isDbSetupError(error) ? 'setup_needed' : 'error');
            } else {
                const remote = (Array.isArray(data) ? data : []).map(dbMappers.toServer);
                setServers(remote);
                setServerDbStatus('connected');
            }
        } catch {
            setServerDbStatus('error');
        } finally {
            if (!silent) setIsRefreshingServers(false);
        }
    }, [setServers]);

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
                    const mapped = dbMappers.toServer(payload.new);
                    setServers(prev => {
                        const filtered = prev.filter(s => String(s.id) !== String(mapped.id));
                        return [mapped, ...filtered].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
                    });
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
    }, [setServers]);

    const activeServer = useMemo(
        () => servers.find(s => String(s.id) === String(activeServerId)) || null,
        [servers, activeServerId]
    );

    useEffect(() => {
        if (!isAdminOpen && !activeServer) {
            document.title = '합주실 대시보드 · 서버 선택';
        }
    }, [isAdminOpen, activeServer]);

    const handleCreateServer = useCallback(async (rawName, { passcode = '', stayInAdmin = false } = {}) => {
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

        const newServer = {
            id: helpers.generateId(),
            code: Math.random().toString(36).slice(2, 8).toUpperCase(),
            name,
            passcodeSalt,
            passcodeHash,
            isLocked: Boolean(passcodeHash),
            createdAt: Date.now()
        };

        setServers(prev => mergeServerLists([newServer], prev));
        if (newServer.isLocked) markServerUnlocked(newServer.id);

        if (supabaseClient) {
            try {
                const { error } = await supabaseClient.from('servers').insert([dbMappers.fromServer(newServer)]);
                if (!error) setServerDbStatus('connected');
                else if (isDbSetupError(error)) setServerDbStatus('setup_needed');
            } catch {}
        }

        trafficTracker.track('server_create', {
            serverId: newServer.id,
            path: '/',
            actor: stayInAdmin ? 'admin' : 'user',
            detail: `${newServer.name} 서버 생성${newServer.isLocked ? ' (잠금)' : ''}`
        });

        if (!stayInAdmin) {
            setActiveServerId(newServer.id);
            addToast(`'${newServer.name}' 서버가 생성되었습니다.`);
        } else {
            addToast(`어드민에서 '${newServer.name}' 서버를 생성했습니다.`);
        }
        return { ok: true, server: newServer };
    }, [setServers, setActiveServerId, addToast]);

    const handleEnterServer = useCallback((srv, { bypassPasscode = false } = {}) => {
        if (!srv) return;
        const locked = Boolean(srv.isLocked || srv.passcodeHash);
        if (locked && !bypassPasscode && !isServerUnlocked(srv.id)) {
            setPendingPasscodeServer(srv);
            return;
        }
        if (locked && bypassPasscode) {
            markServerUnlocked(srv.id);
        }
        setActiveServerId(srv.id);
        trafficTracker.track('server_enter', {
            serverId: srv.id,
            path: '/',
            actor: bypassPasscode ? 'admin' : 'guest',
            detail: `${srv.name} 입장`
        });
    }, [setActiveServerId]);

    const handleVerifyServerPasscode = useCallback(async (srv, rawPasscode) => {
        if (!security.allowRate(`server_lock_${srv.id}`, 6, 60000)) {
            return { error: '비밀번호 시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.' };
        }
        const computed = await security.hashServerPasscode(rawPasscode, srv.passcodeSalt || '');
        if (!security.timingSafeEqual(computed, srv.passcodeHash || '')) {
            return { error: '서버 입장 비밀번호가 일치하지 않습니다.' };
        }
        markServerUnlocked(srv.id);
        setPendingPasscodeServer(null);
        setActiveServerId(srv.id);
        trafficTracker.track('server_enter', {
            serverId: srv.id,
            path: '/',
            actor: 'guest',
            detail: `${srv.name} 비밀번호 인증 입장`
        });
        addToast(`'${srv.name}' 서버에 입장했습니다.`);
        return { ok: true };
    }, [setActiveServerId, addToast]);

    const handleExitServer = useCallback(() => {
        if (activeServerId) clearServerUnlocked(activeServerId);
        setActiveServerId(null);
        try {
            if (window.location.pathname !== '/') {
                window.history.replaceState({}, '', '/');
            }
        } catch {}
    }, [activeServerId, setActiveServerId]);

    const handleRenameServer = useCallback(async (serverId, rawName) => {
        const name = security.clampText((rawName || '').trim(), 40);
        if (!name) return;
        setServers(prev => prev.map(s => String(s.id) === String(serverId) ? { ...s, name } : s));
        if (supabaseClient) {
            try { await supabaseClient.from('servers').update({ name }).eq('id', String(serverId)); } catch {}
        }
        addToast(`서버 이름이 '${name}'으로 변경되었습니다.`);
    }, [setServers, addToast]);

    const handlePurgeServer = useCallback(async (serverId, serverName = '') => {
        setServers(prev => prev.filter(s => String(s.id) !== String(serverId)));
        if (String(activeServerId) === String(serverId)) setActiveServerId(null);

        try {
            const p = `band_s_${serverId}_`;
            const keysToRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(p)) keysToRemove.push(k);
            }
            keysToRemove.forEach(k => localStorage.removeItem(k));
        } catch {}

        if (supabaseClient) {
            const sid = String(serverId);
            await Promise.allSettled([
                supabaseClient.from('servers').delete().eq('id', sid),
                supabaseClient.from('server_members').delete().eq('server_id', sid),
                supabaseClient.from('reservations').delete().eq('server_id', sid),
                supabaseClient.from('coordinations').delete().eq('server_id', sid),
                supabaseClient.from('songs').delete().eq('server_id', sid),
                supabaseClient.from('notices').delete().eq('server_id', sid),
                supabaseClient.from('messages').delete().eq('server_id', sid)
            ]);
        }
        addToast(`'${serverName || serverId}' 서버와 관련 데이터가 삭제되었습니다.`);
    }, [activeServerId, setServers, setActiveServerId, addToast]);

    const handleOpenAdmin = useCallback(() => {
        setIsAdminOpen(true);
        trafficTracker.track('admin_open', {
            serverId: activeServer?.id || '',
            path: '/admin',
            actor: 'admin',
            detail: '관리자 콘솔 접속'
        });
        addToast('관리자 콘솔로 이동했습니다.');
    }, [activeServer, addToast]);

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

    return (
        <>
            {isAdminOpen ? (
                <AdminDashboardView
                    servers={servers}
                    onlineCount={onlineCount}
                    onClose={() => setIsAdminOpen(false)}
                    onEnterServer={handleEnterServer}
                    onCreateServer={handleCreateServer}
                    onRenameServer={handleRenameServer}
                    onPurgeServer={handlePurgeServer}
                    onRefreshGlobalServers={() => fetchGlobalServers(false)}
                    addToast={addToast}
                />
            ) : activeServer ? (
                <BandWorkspace
                    key={activeServer.id}
                    server={activeServer}
                    onExitServer={handleExitServer}
                    onAdminAccess={handleOpenAdmin}
                    onOpenFeedback={handleOpenFeedback}
                    addToast={addToast}
                />
            ) : (
                <ServerLobbyView
                    servers={servers}
                    dbStatus={serverDbStatus}
                    isRefreshing={isRefreshingServers}
                    onRefresh={() => fetchGlobalServers(false)}
                    onEnterServer={handleEnterServer}
                    onCreateServer={handleCreateServer}
                    onOpenFeedback={() => handleOpenFeedback('')}
                />
            )}

            {pendingPasscodeServer && (
                <ServerPasscodeModal
                    server={pendingPasscodeServer}
                    onVerify={handleVerifyServerPasscode}
                    onClose={() => setPendingPasscodeServer(null)}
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
