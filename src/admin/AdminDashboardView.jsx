import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ModalLayout } from '../components/Common.jsx';
import { ServerAvatar } from '../components/ServerAvatar.jsx';
import { ServerProfileModal } from '../components/Modals.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { supabaseClient } from '../config/supabase.js';
import { isDbSetupError } from '../utils/mappers.js';
import { trafficTracker, TRAFFIC_STORAGE_KEY } from '../utils/traffic.js';
import { deriveNotificationsFromWorkspace, readLocalNotifications } from '../utils/notifications.js';
import {
    FEEDBACK_CATEGORIES,
    FEEDBACK_MOODS,
    getCategoryMeta,
    readLocalFeedback,
    writeLocalFeedback,
    parseFeedbackFromTrafficLog
} from '../utils/feedback.js';
import {
    ADMIN_TABLES,
    EVENT_TYPE_META,
    LiveTrafficChart,
    HourlyTrafficBarChart,
    DbDistributionDonutChart,
    ServerActivityChart,
    RouteBreakdownBars,
    AllTablesVisualizationBoard
} from './AdminCharts.jsx';

export const AdminDashboardView = ({ servers, onlineCount, onClose, onEnterServer, onCreateServer, onRenameServer, onUpdateServerProfile, onPurgeServer, onRefreshGlobalServers, addToast }) => {
    const [activeTab, setActiveTab] = useState('overview');
    const [selectedTable, setSelectedTable] = useState('servers');
    const [dbViewMode, setDbViewMode] = useState('all'); // 'all' | 'single'
    const [serverFilter, setServerFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [inspectedRow, setInspectedRow] = useState(null);
    const [newServerName, setNewServerName] = useState('');
    const [editingServerId, setEditingServerId] = useState(null);
    const [editingServerName, setEditingServerName] = useState('');
    const [profileEditServer, setProfileEditServer] = useState(null);
    const [isLoadingSnapshot, setIsLoadingSnapshot] = useState(false);
    const [isLive, setIsLive] = useState(true);
    const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
    const [feedbackCatFilter, setFeedbackCatFilter] = useState('all');

    const [tableData, setTableData] = useState({
        servers: [],
        server_members: [],
        reservations: [],
        coordinations: [],
        songs: [],
        notices: [],
        messages: [],
        notifications: [],
        traffic_logs: [],
        feedback: []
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
    const serversRef = useRef(servers);
    serversRef.current = servers;

    useEffect(() => {
        document.title = 'SYNC ON · 관리자 콘솔';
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

    const collectLocalTableData = useCallback((srvList) => {
        const list = srvList || [];
        const server_members = [];
        const reservations = [];
        const coordinations = [];
        const songs = [];
        const notices = [];
        const messages = [];

        const safeRead = (key, fallback) => {
            try {
                const raw = localStorage.getItem(key);
                return raw ? JSON.parse(raw) : fallback;
            } catch {
                return fallback;
            }
        };

        list.forEach(srv => {
            const p = `band_s_${srv.id}_`;
            const guestMap = safeRead(`${p}guest_users`, {});
            if (guestMap && typeof guestMap === 'object') {
                Object.entries(guestMap).forEach(([uname, info]) => {
                    server_members.push({ id: `${srv.id}::${uname}`, server_id: srv.id, name: uname, created_at: info?.createdAt ? new Date(info.createdAt).toISOString() : '' });
                });
            }
            (safeRead(`${p}reservations`, []) || []).forEach(r => reservations.push({ ...r, server_id: srv.id }));
            (safeRead(`${p}coordinations`, []) || [])
                .filter(c => String(c.server_id || srv.id) !== '__server_meta__')
                .forEach(c => coordinations.push({ ...c, server_id: srv.id }));
            (safeRead(`${p}songs`, []) || []).forEach(s => songs.push({ ...s, server_id: srv.id }));
            (safeRead(`${p}notices`, []) || []).forEach(n => notices.push({ ...n, server_id: srv.id }));
            const msgMap = safeRead(`${p}messages`, {});
            if (msgMap && typeof msgMap === 'object') {
                Object.entries(msgMap).forEach(([roomId, arr]) => {
                    (Array.isArray(arr) ? arr : []).forEach(m => messages.push({ ...m, room_id: Number(roomId), server_id: srv.id }));
                });
            }
        });

        const derivedNotifs = [];
        list.forEach(srv => {
            const srvNotices = notices.filter(n => String(n.server_id) === String(srv.id));
            const srvSongs = songs.filter(s => String(s.server_id) === String(srv.id));
            derivedNotifs.push(
                ...deriveNotificationsFromWorkspace({ server: srv, notices: srvNotices, songs: srvSongs }).map(n => ({
                    ...n,
                    server_id: n.serverId,
                    server_name: n.serverName,
                    target_user: n.targetUser,
                    target_view: n.targetView,
                    target_id: n.targetId,
                    created_at: new Date(n.createdAt).toISOString()
                }))
            );
        });
        const localNotifs = readLocalNotifications();
        const notifMap = new Map();
        [...localNotifs, ...derivedNotifs].forEach(n => {
            if (n && n.id && !notifMap.has(String(n.id))) notifMap.set(String(n.id), n);
        });

        return {
            servers: list,
            server_members,
            reservations,
            coordinations,
            songs,
            notices,
            messages,
            notifications: Array.from(notifMap.values()),
            traffic_logs: trafficTracker.getLocalLogs(),
            feedback: readLocalFeedback()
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
                        : tbl.id === 'feedback'
                            ? [...rows, ...localSnap.feedback.filter(f => !rows.some(r => r.id === f.id))].slice(0, 300)
                            : tbl.id === 'coordinations'
                                ? rows.filter(r => String(r.server_id || '') !== '__server_meta__')
                                : tbl.id === 'notifications'
                                    ? [...rows, ...localSnap.notifications.filter(n => !rows.some(r => r.id === n.id))].slice(0, 300)
                                    : rows;
                    nextHealth[tbl.id] = { status: 'connected', count: nextData[tbl.id].length, latency: ms };
                }
            } catch (e) {
                nextHealth[tbl.id] = { status: 'error', count: (localSnap[tbl.id] || []).length, latency: 0, message: e?.message || '연결 오류' };
            }
        }));

        // Supabase notices/songs 기반 notifications 보강
        const srvById = Object.fromEntries((nextData.servers || []).map(s => [String(s.id), s]));
        const derivedRemoteNotifs = [];
        (nextData.servers || []).forEach(srv => {
            const sn = (nextData.notices || []).filter(n => String(n.server_id || '') === String(srv.id));
            const ss = (nextData.songs || []).filter(s => String(s.server_id || '') === String(srv.id));
            derivedRemoteNotifs.push(
                ...deriveNotificationsFromWorkspace({ server: srv, notices: sn, songs: ss }).map(n => ({
                    ...n,
                    server_id: n.serverId,
                    server_name: n.serverName || srvById[n.serverId]?.name || '',
                    target_user: n.targetUser,
                    target_view: n.targetView,
                    target_id: n.targetId,
                    created_at: new Date(n.createdAt).toISOString()
                }))
            );
        });
        const mergedNotifMap = new Map();
        [...(nextData.notifications || []), ...derivedRemoteNotifs].forEach(n => {
            if (n && n.id && !mergedNotifMap.has(String(n.id))) mergedNotifMap.set(String(n.id), n);
        });
        nextData.notifications = Array.from(mergedNotifMap.values())
            .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        if (nextHealth.notifications) {
            nextHealth.notifications = { ...nextHealth.notifications, count: nextData.notifications.length };
        }

        const totalLatency = Math.max(1, Math.round(performance.now() - startAll));
        setTableData(nextData);
        setTableHealth(nextHealth);
        if (!silent) setIsLoadingSnapshot(false);
        return totalLatency;
    }, [collectLocalTableData]);

    useEffect(() => {
        fetchAllTables(false);
    }, [fetchAllTables, servers]);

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
                } catch {
                    latency = Math.max(1, Math.round(performance.now() - t0));
                }
            } else {
                try { localStorage.getItem('band_servers'); } catch {}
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

    const totalDbRecords = useMemo(() => ADMIN_TABLES.reduce((sum, t) => sum + (tableData[t.id] || []).length, 0), [tableData]);

    const todayTrafficCount = useMemo(() => {
        const todayKey = helpers.getDateOffsetStr(0);
        return (tableData.traffic_logs || []).filter(l => l.created_at && helpers.formatDateKey(new Date(l.created_at)) === todayKey).length;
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
        } catch {}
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
        if (supabaseClient && tableHealth[tbl]?.status === 'connected') {
            try { await supabaseClient.from(tbl).delete().eq('id', String(row.id)); } catch {}
        }
        if (tbl === 'traffic_logs') {
            const nextLogs = trafficTracker.getLocalLogs().filter(l => l.id !== row.id);
            try { localStorage.setItem(TRAFFIC_STORAGE_KEY, JSON.stringify(nextLogs)); } catch {}
        } else if (tbl === 'feedback') {
            writeLocalFeedback(readLocalFeedback().filter(f => String(f.id) !== String(row.id)));
        } else if (tbl === 'server_members' && row.server_id && row.name) {
            const key = `band_s_${row.server_id}_guest_users`;
            try {
                const raw = localStorage.getItem(key);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    delete parsed[row.name];
                    localStorage.setItem(key, JSON.stringify(parsed));
                }
            } catch {}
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
            } catch {}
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
                summary: { servers: (tableData.servers || []).length, totalRecords: totalDbRecords },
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
        } catch {
            addToast('백업 내보내기에 실패했습니다.');
        }
    };

    const handleClearTrafficLogs = async () => {
        trafficTracker.clearLocalLogs();
        if (supabaseClient && tableHealth.traffic_logs?.status === 'connected') {
            try { await supabaseClient.from('traffic_logs').delete().neq('id', ''); } catch {}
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

    const mergedFeedback = useMemo(() => {
        const map = new Map();
        (tableData.feedback || []).forEach(f => {
            if (f && f.id) map.set(String(f.id), f);
        });
        // SQL 재실행 전 traffic_logs에 미러링된 의견도 자동으로 합쳐 보여줌
        (tableData.traffic_logs || []).forEach(log => {
            if (log?.event_type !== 'user_feedback') return;
            const parsed = parseFeedbackFromTrafficLog(log);
            if (!parsed) return;
            const duplicate = Array.from(map.values()).some(existing =>
                existing.author === parsed.author &&
                existing.content &&
                parsed.content &&
                existing.content.startsWith(parsed.content.slice(0, 40)) &&
                Math.abs(new Date(existing.created_at).getTime() - new Date(parsed.created_at).getTime()) < 5000
            );
            if (!duplicate && !map.has(String(parsed.id))) {
                map.set(String(parsed.id), parsed);
            }
        });
        return Array.from(map.values()).sort(
            (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        );
    }, [tableData.feedback, tableData.traffic_logs]);

    const openFeedbackCount = useMemo(
        () => mergedFeedback.filter(f => f.status !== 'done').length,
        [mergedFeedback]
    );

    const filteredFeedback = useMemo(() => {
        if (feedbackCatFilter === 'all') return mergedFeedback;
        return mergedFeedback.filter(f => f.category === feedbackCatFilter);
    }, [mergedFeedback, feedbackCatFilter]);

    const handleToggleFeedbackStatus = async (item) => {
        const nextStatus = item.status === 'done' ? 'open' : 'done';
        const localNext = readLocalFeedback().map(f => String(f.id) === String(item.id) ? { ...f, status: nextStatus } : f);
        if (!localNext.some(f => String(f.id) === String(item.id))) {
            localNext.unshift({ ...item, status: nextStatus });
        }
        writeLocalFeedback(localNext);
        setTableData(prev => {
            const exists = (prev.feedback || []).some(f => String(f.id) === String(item.id));
            return {
                ...prev,
                feedback: exists
                    ? (prev.feedback || []).map(f => String(f.id) === String(item.id) ? { ...f, status: nextStatus } : f)
                    : [{ ...item, status: nextStatus }, ...(prev.feedback || [])]
            };
        });
        if (supabaseClient && tableHealth.feedback?.status === 'connected' && !item._fromTraffic) {
            try { await supabaseClient.from('feedback').update({ status: nextStatus }).eq('id', String(item.id)); } catch {}
        }
        addToast(nextStatus === 'done' ? '의견을 반영 완료로 표시했습니다.' : '의견을 대기 중으로 되돌렸습니다.');
    };

    const handleDeleteFeedback = async (item) => {
        writeLocalFeedback(readLocalFeedback().filter(f => String(f.id) !== String(item.id)));
        if (supabaseClient) {
            if (item._fromTraffic) {
                try { await supabaseClient.from('traffic_logs').delete().eq('id', String(item.id)); } catch {}
            } else if (tableHealth.feedback?.status === 'connected') {
                try { await supabaseClient.from('feedback').delete().eq('id', String(item.id)); } catch {}
            }
        }
        setTableData(prev => ({
            ...prev,
            feedback: (prev.feedback || []).filter(f => String(f.id) !== String(item.id)),
            traffic_logs: item._fromTraffic
                ? (prev.traffic_logs || []).filter(l => String(l.id) !== String(item.id))
                : prev.traffic_logs
        }));
        addToast('사용자 의견을 삭제했습니다.');
    };

    const tabs = [
        { id: 'overview', label: '실시간 모니터링', icon: 'activity' },
        { id: 'tables_viz', label: '전체 테이블 시각화', icon: 'bar-chart-3' },
        { id: 'feedback', label: '사용자 의견함', icon: 'inbox', badge: openFeedbackCount },
        { id: 'servers', label: '서버 관리', icon: 'server' },
        { id: 'database', label: 'DB 탐색기', icon: 'database' },
        { id: 'system', label: '시스템 · 진단', icon: 'hard-drive' }
    ];

    return (
        <div className="min-h-screen flex flex-col bg-[#F5F5F7] animate-fade-in">
            <header className="sticky top-0 z-30 apple-globalnav">
                <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-[#6EE7B7] text-[#052E1E] flex items-center justify-center shrink-0">
                            <Icon name="shield" className="w-4 h-4" />
                        </div>
                        <div className="flex items-center space-x-2 min-w-0">
                            <h1 className="text-sm sm:text-base font-semibold text-[#1D1D1F] tracking-tight truncate">관리자 콘솔</h1>
                            <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-[#052E1E] bg-[#6EE7B7] px-2 py-0.5 rounded-full shrink-0">
                                <span>ADMIN</span>
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0">
                        <button type="button" onClick={() => { onRefreshGlobalServers(); fetchAllTables(false); }} disabled={isLoadingSnapshot} className="px-3 py-1.5 rounded-full bg-[#E8E8ED] hover:bg-[#DCDCE2] text-xs font-medium text-[#1D1D1F] flex items-center space-x-1">
                            <Icon name="refresh-cw" className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{isLoadingSnapshot ? '동기화 중' : '새로고침'}</span>
                        </button>
                        <button type="button" onClick={handleExportJson} className="px-3 py-1.5 rounded-full bg-[#E8E8ED] hover:bg-[#DCDCE2] text-xs font-medium text-[#1D1D1F] hidden sm:inline-flex items-center space-x-1">
                            <Icon name="download" className="w-3.5 h-3.5" />
                            <span>백업</span>
                        </button>
                        <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-full bg-[#1D1D1F] hover:bg-[#333336] text-white text-xs font-medium inline-flex items-center space-x-1">
                            <Icon name="log-out" className="w-3.5 h-3.5" />
                            <span>나가기</span>
                        </button>
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex="-1" className="flex-grow max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 outline-none">
                <nav aria-label="어드민 메뉴" className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border border-black/[0.06] w-fit">
                    {tabs.map(t => (
                        <button key={t.id} type="button" onClick={() => setActiveTab(t.id)} className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center space-x-2 transition-all ${activeTab === t.id ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]'}`}>
                            <Icon name={t.icon} className="w-4 h-4" />
                            <span>{t.label}</span>
                            {t.badge > 0 && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${activeTab === t.id ? 'bg-[#052E1E] text-[#6EE7B7]' : 'bg-[#6EE7B7] text-[#052E1E]'}`}>
                                    {t.badge}
                                </span>
                            )}
                        </button>
                    ))}
                </nav>

                {activeTab === 'overview' && (
                    <div className="space-y-6 animate-fade-in">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                            <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-2">
                                    <span>전체 밴드 서버</span>
                                    <Icon name="server" className="w-4 h-4 text-[#047857]" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#1D1D1F] tabular-nums">{(tableData.servers || []).length}</div>
                                <div className="text-[11px] text-[#86868B] mt-1">독립 운영 중인 서버</div>
                            </div>
                            <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-2">
                                    <span>총 DB 레코드</span>
                                    <Icon name="database" className="w-4 h-4 text-indigo-500" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#1D1D1F] tabular-nums">{totalDbRecords}</div>
                                <div className="text-[11px] text-[#86868B] mt-1">{ADMIN_TABLES.length}개 테이블 합계</div>
                            </div>
                            <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-2">
                                    <span>오늘 / 누적 트래픽</span>
                                    <Icon name="activity" className="w-4 h-4 text-pink-500" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#1D1D1F] tabular-nums">
                                    {todayTrafficCount} <span className="text-sm font-normal text-[#86868B]">/ {(tableData.traffic_logs || []).length}</span>
                                </div>
                                <div className="text-[11px] text-[#86868B] mt-1">실시간 집계 이벤트</div>
                            </div>
                            <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                                <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-2">
                                    <span>실시간 접속 · 응답</span>
                                    <Icon name="radio" className="w-4 h-4 text-sky-600" />
                                </div>
                                <div className="text-2xl sm:text-3xl font-semibold text-[#047857] tabular-nums">
                                    {onlineCount}명 <span className="text-sm font-normal text-sky-600">· {currentLatency}ms</span>
                                </div>
                                <div className="text-[11px] text-[#86868B] mt-1">현재 활성 세션 기준</div>
                            </div>
                        </div>

                        <LiveTrafficChart series={liveSeries} isLive={isLive} onToggleLive={() => setIsLive(prev => !prev)} onTestPing={handleTestPing} />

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
                                    <h3 className="text-base font-semibold text-[#1D1D1F] tracking-tight">실시간 이벤트 스트림</h3>
                                    <p className="text-xs text-[#6E6E73] mt-0.5">최근 발생한 사용자 접속 및 DB 활동 로그 (최신 20건)</p>
                                </div>
                                <button type="button" onClick={handleClearTrafficLogs} className="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#FF3B30]/10 text-xs text-[#6E6E73] hover:text-[#FF3B30] transition-colors">
                                    로그 비우기
                                </button>
                            </div>
                            {(tableData.traffic_logs || []).length === 0 ? (
                                <p className="text-xs text-[#86868B] py-8 text-center">아직 기록된 활동 로그가 없습니다.</p>
                            ) : (
                                <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                                    {(tableData.traffic_logs || []).slice(0, 20).map((log, idx) => {
                                        const meta = EVENT_TYPE_META[log.event_type] || { label: log.event_type, color: '#6E6E73' };
                                        const timeStr = log.created_at ? new Date(log.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '';
                                        const srvLabel = log.server_id ? (serverNameMap[log.server_id] || log.server_id) : '로비';
                                        return (
                                            <div key={log.id || idx} className="px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] flex flex-wrap items-center justify-between gap-2 text-xs">
                                                <div className="flex items-center space-x-2.5 min-w-0">
                                                    <span className="text-[11px] font-mono text-[#86868B] tabular-nums shrink-0">{timeStr}</span>
                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0" style={{ backgroundColor: `${meta.color}18`, color: meta.color }}>{meta.label}</span>
                                                    <span className="text-[#6E6E73] shrink-0">[{srvLabel}]</span>
                                                    <span className="text-[#1D1D1F] truncate">{log.detail || log.path}</span>
                                                </div>
                                                <span className="text-[11px] text-[#86868B] shrink-0">{log.actor || 'guest'}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'tables_viz' && (
                    <AllTablesVisualizationBoard
                        tableData={tableData}
                        tableHealth={tableHealth}
                        servers={servers}
                        serverFilter={serverFilter}
                        onChangeServerFilter={setServerFilter}
                        onInspectTable={(tblId) => {
                            setSelectedTable(tblId);
                            setDbViewMode('single');
                            setActiveTab('database');
                        }}
                    />
                )}

                {activeTab === 'feedback' && (
                    <div className="space-y-5 animate-fade-in">
                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h3 className="text-base sm:text-lg font-semibold text-[#1D1D1F]">사용자 의견함 ({mergedFeedback.length}건)</h3>
                                    <p className="text-xs text-[#6E6E73] mt-0.5">미처리 {openFeedbackCount}건 · 사이트 업그레이드 아이디어 및 오류 제보</p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setFeedbackCatFilter('all')}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${feedbackCatFilter === 'all' ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                                    >
                                        전체 ({mergedFeedback.length})
                                    </button>
                                    {FEEDBACK_CATEGORIES.map(c => {
                                        const cnt = mergedFeedback.filter(f => f.category === c.id).length;
                                        const active = feedbackCatFilter === c.id;
                                        return (
                                            <button
                                                key={c.id}
                                                type="button"
                                                onClick={() => setFeedbackCatFilter(c.id)}
                                                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${active ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                                            >
                                                {c.badge} ({cnt})
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {filteredFeedback.length === 0 ? (
                                <div className="py-12 text-center rounded-2xl bg-[#F5F5F7]">
                                    <p className="text-sm text-[#6E6E73]">아직 접수된 사용자 의견이 없습니다.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {filteredFeedback.map(item => {
                                        const cat = getCategoryMeta(item.category);
                                        const moodMeta = FEEDBACK_MOODS.find(m => m.id === item.mood);
                                        const isDone = item.status === 'done';
                                        const srvLabel = item.server_name || (item.server_id ? (serverNameMap[item.server_id] || item.server_id) : '로비');
                                        const timeLabel = item.created_at ? new Date(item.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                                        const delKey = `fb:${item.id}`;
                                        return (
                                            <div key={item.id} className={`p-4 rounded-2xl transition-all ${isDone ? 'bg-[#F5F5F7]/60 opacity-70' : 'bg-[#F5F5F7]'}`}>
                                                <div className="flex flex-wrap items-start justify-between gap-3">
                                                    <div className="space-y-2 min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold" style={{ backgroundColor: `${cat.color}18`, color: cat.color }}>
                                                                {cat.badge}
                                                            </span>
                                                            {moodMeta && <span className="text-xs text-[#1D1D1F]">{moodMeta.emoji} {moodMeta.label}</span>}
                                                            {isDone && (
                                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#6EE7B7] text-[#052E1E]">
                                                                    반영 완료
                                                                </span>
                                                            )}
                                                            <span className="text-[#1D1D1F] font-semibold">{item.author || '익명'}</span>
                                                            <span className="text-[#6E6E73]">· [{srvLabel}]</span>
                                                            {item.page_path && <span className="text-[#86868B] font-mono text-[11px]">{item.page_path}</span>}
                                                            {item.device && <span className="text-[#86868B] text-[11px]">({item.device === 'mobile' ? '모바일' : 'PC'})</span>}
                                                            <span className="text-[#86868B] tabular-nums">{timeLabel}</span>
                                                        </div>
                                                        <p className="text-sm text-[#1D1D1F] whitespace-pre-line leading-relaxed break-words">{item.content}</p>
                                                    </div>
                                                    <div className="flex items-center space-x-1.5 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleFeedbackStatus(item)}
                                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${isDone ? 'bg-white text-[#6E6E73] hover:text-[#1D1D1F]' : 'bg-[#6EE7B7] text-[#052E1E] hover:bg-[#5EEAD4]'}`}
                                                        >
                                                            {isDone ? '대기로 되돌리기' : '반영 완료'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                if (confirmDeleteKey !== delKey) {
                                                                    setConfirmDeleteKey(delKey);
                                                                    return;
                                                                }
                                                                setConfirmDeleteKey(null);
                                                                handleDeleteFeedback(item);
                                                            }}
                                                            className={`px-2.5 py-1.5 rounded-full text-xs transition-colors ${confirmDeleteKey === delKey ? 'bg-[#FF3B30] text-white font-semibold' : 'text-[#86868B] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10'}`}
                                                        >
                                                            {confirmDeleteKey === delKey ? '정말 삭제' : '삭제'}
                                                        </button>
                                                    </div>
                                                </div>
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
                            <h3 className="text-base font-semibold text-[#1D1D1F] mb-3">새 서버 즉시 생성</h3>
                            <form onSubmit={handleAdminCreateServer} className="flex flex-col sm:flex-row gap-3">
                                <input type="text" maxLength={40} className={`${STYLES.input} flex-1`} placeholder="새 서버 제목 입력" value={newServerName} onChange={e => setNewServerName(e.target.value)} />
                                <button type="submit" className={`${STYLES.buttonAccent} px-6 py-3 shrink-0`}>서버 생성</button>
                            </form>
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6`}>
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-base font-semibold text-[#1D1D1F]">전체 서버 관리 ({(tableData.servers || []).length}개)</h3>
                                <span className="text-xs text-[#86868B]">이름 수정 · 바로 입장 · 2단계 안전 삭제</span>
                            </div>
                            {(tableData.servers || []).length === 0 ? (
                                <p className="text-sm text-[#86868B] py-10 text-center">생성된 서버가 없습니다.</p>
                            ) : (
                                <div className="space-y-3">
                                    {(tableData.servers || []).map(srv => {
                                        const countOf = (tbl) => (tableData[tbl] || []).filter(r => String(r.server_id || '') === String(srv.id)).length;
                                        const isEditing = editingServerId === srv.id;
                                        const delKey = `srv:${srv.id}`;
                                        return (
                                            <div key={srv.id} className="p-4 rounded-2xl bg-[#F5F5F7] flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                <div className="min-w-0 flex-1">
                                                    {isEditing ? (
                                                        <div className="flex items-center gap-2">
                                                            <input
                                                                type="text"
                                                                maxLength={40}
                                                                className={`${STYLES.input} bg-white py-2`}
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
                                                            <button type="button" onClick={async () => { if (!editingServerName.trim()) return; await onRenameServer(srv.id, editingServerName.trim()); setEditingServerId(null); fetchAllTables(true); }} className={`${STYLES.buttonAccent} px-4 py-2 text-xs shrink-0`}>저장</button>
                                                            <button type="button" onClick={() => setEditingServerId(null)} className="px-3 py-2 text-xs text-[#6E6E73] hover:text-[#1D1D1F]">취소</button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex items-center gap-3.5 min-w-0">
                                                            <ServerAvatar server={{ ...srv, avatarUrl: srv.avatarUrl || srv.avatar_url }} size="md" />
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center space-x-2">
                                                                    <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0"></span>
                                                                    <span className="text-base font-semibold text-[#1D1D1F] truncate">{srv.name}</span>
                                                                    {(srv.isLocked || srv.passcodeHash || srv.passcode_hash) && (
                                                                        <span className="inline-flex items-center text-[#86868B]" title="비밀번호 보호 서버"><Icon name="lock" className="w-3.5 h-3.5" /></span>
                                                                    )}
                                                                </div>
                                                                {srv.description && (
                                                                    <p className="text-xs text-[#6E6E73] truncate mt-0.5">{srv.description}</p>
                                                                )}
                                                                <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-[#6E6E73] tabular-nums">
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">계정 {countOf('server_members')}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">예약 {countOf('reservations')}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">조율 {countOf('coordinations')}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">추천곡 {countOf('songs')}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">소식 {countOf('notices')}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-white">채팅 {countOf('messages')}</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                {!isEditing && (
                                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                        {onUpdateServerProfile && (
                                                            <button type="button" onClick={() => setProfileEditServer({ ...srv, avatarUrl: srv.avatarUrl || srv.avatar_url })} className="px-3 py-2 rounded-full bg-white hover:bg-[#E8E8ED] text-xs font-medium text-[#1D1D1F] inline-flex items-center space-x-1">
                                                                <Icon name="camera" className="w-3.5 h-3.5" />
                                                                <span>프로필</span>
                                                            </button>
                                                        )}
                                                        <button type="button" onClick={() => { setEditingServerId(srv.id); setEditingServerName(srv.name); }} className="px-3 py-2 rounded-full bg-white hover:bg-[#E8E8ED] text-xs font-medium text-[#1D1D1F] inline-flex items-center space-x-1">
                                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                            <span>이름 변경</span>
                                                        </button>
                                                        <button type="button" onClick={() => { onClose(); onEnterServer(srv, { bypassPasscode: true }); }} className="px-3.5 py-2 rounded-full bg-[#6EE7B7] hover:bg-[#5EEAD4] text-xs font-semibold text-[#052E1E] inline-flex items-center space-x-1">
                                                            <span>입장</span>
                                                            <Icon name="arrow-right" className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                if (confirmDeleteKey !== delKey) {
                                                                    setConfirmDeleteKey(delKey);
                                                                    return;
                                                                }
                                                                setConfirmDeleteKey(null);
                                                                await onPurgeServer(srv.id, srv.name);
                                                                fetchAllTables(true);
                                                            }}
                                                            className={`px-3 py-2 rounded-full text-xs inline-flex items-center space-x-1 transition-colors ${confirmDeleteKey === delKey ? 'bg-[#FF3B30] text-white font-semibold' : 'bg-[#FF3B30]/10 hover:bg-[#FF3B30]/20 text-[#FF3B30]'}`}
                                                        >
                                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                            <span>{confirmDeleteKey === delKey ? '정말 삭제' : '삭제'}</span>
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
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="inline-flex p-1 rounded-full bg-white border border-black/[0.06]">
                                <button
                                    type="button"
                                    onClick={() => setDbViewMode('all')}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center space-x-1.5 transition-all ${dbViewMode === 'all' ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                                >
                                    <Icon name="layout-grid" className="w-3.5 h-3.5" />
                                    <span>전체 테이블 한눈에 보기 ({ADMIN_TABLES.length})</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDbViewMode('single')}
                                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center space-x-1.5 transition-all ${dbViewMode === 'single' ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                                >
                                    <Icon name="table-2" className="w-3.5 h-3.5" />
                                    <span>개별 테이블 상세</span>
                                </button>
                            </div>
                            <select aria-label="서버별 필터" className={`${STYLES.input} sm:w-52 py-2`} value={serverFilter} onChange={e => setServerFilter(e.target.value)}>
                                <option value="all">전체 서버</option>
                                {(tableData.servers || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                        </div>

                        {dbViewMode === 'all' ? (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {ADMIN_TABLES.map(tbl => {
                                    const rawList = tableData[tbl.id] || [];
                                    const scopedList = serverFilter === 'all' || tbl.id === 'servers'
                                        ? (serverFilter !== 'all' && tbl.id === 'servers' ? rawList.filter(r => String(r.id) === String(serverFilter)) : rawList)
                                        : rawList.filter(r => String(r.server_id || '') === String(serverFilter));
                                    return (
                                        <div key={tbl.id} className={`${STYLES.card} p-4 sm:p-5 flex flex-col justify-between`}>
                                            <div>
                                                <div className="flex items-center justify-between gap-2 mb-3">
                                                    <div className="flex items-center space-x-2 min-w-0">
                                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tbl.color }}></span>
                                                        <h4 className="text-sm font-semibold text-[#1D1D1F] truncate">{tbl.label}</h4>
                                                        <code className="text-[10px] font-mono text-[#86868B] bg-[#F5F5F7] px-1.5 py-0.5 rounded">{tbl.id}</code>
                                                    </div>
                                                    <div className="flex items-center space-x-2 shrink-0">
                                                        <span className="text-xs font-semibold text-[#1D1D1F] tabular-nums">{scopedList.length}건</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => { setSelectedTable(tbl.id); setDbViewMode('single'); }}
                                                            className="text-[11px] font-medium text-[#047857] hover:underline"
                                                        >
                                                            전체 보기 →
                                                        </button>
                                                    </div>
                                                </div>

                                                {scopedList.length === 0 ? (
                                                    <p className="text-xs text-[#86868B] py-5 text-center bg-[#F5F5F7] rounded-xl">레코드 없음</p>
                                                ) : (
                                                    <div className="divide-y divide-black/[0.05] rounded-xl bg-[#F5F5F7] px-3">
                                                        {scopedList.slice(0, 4).map((row, rIdx) => {
                                                            const primary = row.title || row.name || row.text || row.event_type || row.content || row.id || '-';
                                                            const secondary = row.server_id ? (serverNameMap[row.server_id] || row.server_id) : (row.code || '');
                                                            return (
                                                                <div key={row.id || rIdx} className="py-2 flex items-center justify-between gap-2 text-xs">
                                                                    <div className="min-w-0 flex items-center gap-2">
                                                                        {secondary && <span className="text-[10px] text-[#86868B] shrink-0">[{secondary}]</span>}
                                                                        <span className="text-[#1D1D1F] font-medium truncate">{String(primary)}</span>
                                                                    </div>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setInspectedRow({ table: tbl.id, row })}
                                                                        className="text-[11px] text-[#6E6E73] hover:text-[#1D1D1F] shrink-0"
                                                                    >
                                                                        상세
                                                                    </button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                        <>
                        <div className="flex flex-wrap gap-2">
                            {ADMIN_TABLES.map(tbl => {
                                const active = selectedTable === tbl.id;
                                const cnt = (tableData[tbl.id] || []).length;
                                return (
                                    <button key={tbl.id} type="button" onClick={() => setSelectedTable(tbl.id)} className={`px-3.5 py-2 rounded-full text-xs font-medium transition-all tabular-nums flex items-center space-x-1.5 ${active ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'bg-white border border-black/[0.06] text-[#6E6E73] hover:text-[#1D1D1F]'}`}>
                                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: tbl.color }}></span>
                                        <span>{tbl.label}</span>
                                        <span className={active ? 'text-[#052E1E]/70' : 'text-[#86868B]'}>({cnt})</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                            <div className="flex flex-col sm:flex-row gap-3 justify-between">
                                <div className="relative flex-1">
                                    <input type="text" className={`${STYLES.input} pl-10`} placeholder={`${selectedTable} 테이블 검색...`} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868B]">
                                        <Icon name="search" className="w-4 h-4" />
                                    </span>
                                </div>
                                {selectedTable === 'traffic_logs' && (
                                    <button type="button" onClick={handleClearTrafficLogs} className="px-4 py-2 rounded-full bg-[#FF3B30]/10 hover:bg-[#FF3B30]/20 text-xs font-medium text-[#FF3B30] shrink-0">
                                        트래픽 로그 비우기
                                    </button>
                                )}
                            </div>

                            <div className="overflow-x-auto custom-scrollbar">
                                {filteredRows.length === 0 ? (
                                    <p className="text-sm text-[#86868B] py-10 text-center">표시할 레코드가 없습니다.</p>
                                ) : (
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr className="border-b border-black/[0.08] text-[#6E6E73]">
                                                <th className="py-2.5 px-3 font-medium">ID</th>
                                                {selectedTable !== 'servers' && <th className="py-2.5 px-3 font-medium">서버</th>}
                                                <th className="py-2.5 px-3 font-medium">주요 내용</th>
                                                <th className="py-2.5 px-3 font-medium">세부 정보</th>
                                                <th className="py-2.5 px-3 font-medium text-right">관리</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-black/[0.05]">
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
                                                    <tr key={row.id || idx} className="hover:bg-[#F5F5F7] transition-colors">
                                                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#86868B] max-w-[120px] truncate">{String(row.id || '-')}</td>
                                                        {selectedTable !== 'servers' && (
                                                            <td className="py-2.5 px-3 text-[#6E6E73] max-w-[130px] truncate">{row.server_id ? (serverNameMap[row.server_id] || row.server_id) : '-'}</td>
                                                        )}
                                                        <td className="py-2.5 px-3 text-[#1D1D1F] font-medium max-w-[220px] truncate">{mainText}</td>
                                                        <td className="py-2.5 px-3 text-[#6E6E73] max-w-[260px] truncate">{subText}</td>
                                                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                            <button type="button" onClick={() => setInspectedRow({ table: selectedTable, row })} className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.06] mr-1" title="JSON 상세 보기" aria-label="JSON 상세 보기">
                                                                <Icon name="eye" className="w-3.5 h-3.5" />
                                                            </button>
                                                            <button type="button" onClick={() => handleDeleteRow(selectedTable, row)} className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10" title="레코드 삭제" aria-label="레코드 삭제">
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
                        </>
                        )}
                    </div>
                )}

                {activeTab === 'system' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-fade-in">
                        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-base font-semibold text-[#1D1D1F]">Supabase 테이블 헬스체크</h3>
                                    <p className="text-xs text-[#6E6E73] mt-0.5">각 테이블의 실시간 DB 연결 및 응답속도</p>
                                </div>
                                <button type="button" onClick={() => fetchAllTables(false)} className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs`}>재검사</button>
                            </div>
                            {Object.values(tableHealth).some(h => h.status === 'setup_needed') && (
                                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                                    일부 테이블/컬럼이 아직 DB에 적용되지 않았습니다. Supabase SQL Editor에서 최신 <code className="px-1 py-0.5 rounded bg-amber-100">supabase_schema.sql</code>을 실행한 뒤 [재검사]를 눌러 주세요.
                                </div>
                            )}
                            <div className="space-y-2">
                                {ADMIN_TABLES.map(tbl => {
                                    const h = tableHealth[tbl.id] || { status: 'local', count: 0, latency: 0 };
                                    const isOk = h.status === 'connected';
                                    const isLocal = h.status === 'local';
                                    return (
                                        <div key={tbl.id} className="p-3.5 rounded-2xl bg-[#F5F5F7] flex items-center justify-between gap-3">
                                            <div className="flex items-center space-x-2.5 min-w-0">
                                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tbl.color }}></span>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-semibold text-[#1D1D1F] font-mono">{tbl.id}</div>
                                                    <div className="text-[11px] text-[#6E6E73]">{tbl.label} · {h.count}건</div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-2 shrink-0">
                                                <span className="text-[11px] font-mono text-[#86868B] tabular-nums">{h.latency}ms</span>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${isOk ? 'bg-[#6EE7B7] text-[#052E1E]' : isLocal ? 'bg-white text-[#6E6E73]' : 'bg-amber-100 text-amber-800'}`}>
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
                                <h3 className="text-base font-semibold text-[#1D1D1F]">브라우저 스토리지 사용량</h3>
                                <p className="text-xs text-[#6E6E73] mt-0.5">localStorage 캐시 점유 현황 ({storageStats.keyCount}개 키)</p>
                            </div>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-xs tabular-nums">
                                    <span className="text-[#1D1D1F] font-semibold">{storageStats.totalKB} KB 사용 중</span>
                                    <span className="text-[#6E6E73]">{storageStats.pct}% / 5,120 KB</span>
                                </div>
                                <div className="w-full h-3 rounded-full bg-[#F5F5F7] overflow-hidden">
                                    <div style={{ width: `${Math.max(2, storageStats.pct)}%` }} className="h-full rounded-full bg-gradient-to-r from-[#6EE7B7] to-[#10B981] transition-all"></div>
                                </div>
                            </div>
                            <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                                {storageStats.topKeys.map(item => (
                                    <div key={item.key} className="px-3 py-2 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-2 text-xs">
                                        <span className="font-mono text-[#6E6E73] truncate">{item.key}</span>
                                        <span className="tabular-nums text-[#1D1D1F] font-medium shrink-0">{(item.bytes / 1024).toFixed(2)} KB</span>
                                    </div>
                                ))}
                            </div>
                            <div className="pt-2 flex flex-wrap gap-2">
                                <button type="button" onClick={handleTestPing} className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}>테스트 트래픽 발생</button>
                                <button type="button" onClick={handleExportJson} className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}>전체 JSON 백업</button>
                                <button type="button" onClick={handleClearTrafficLogs} className="px-4 py-2 rounded-full bg-[#FF3B30]/10 hover:bg-[#FF3B30]/20 text-xs font-medium text-[#FF3B30]">트래픽 로그 비우기</button>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {profileEditServer && onUpdateServerProfile && (
                <ServerProfileModal
                    server={profileEditServer}
                    onSave={async (payload) => {
                        const res = await onUpdateServerProfile(profileEditServer.id, payload);
                        fetchAllTables(true);
                        return res;
                    }}
                    onClose={() => setProfileEditServer(null)}
                />
            )}

            {inspectedRow && (
                <ModalLayout
                    title={`${inspectedRow.table} 레코드 상세`}
                    description={`ID: ${inspectedRow.row?.id || '-'}`}
                    onClose={() => setInspectedRow(null)}
                    footer={<button onClick={() => setInspectedRow(null)} className={`w-full py-3 ${STYLES.buttonPrimary}`}>닫기</button>}
                >
                    <pre className="p-4 rounded-2xl bg-[#F5F5F7] border border-black/[0.06] text-xs font-mono text-[#1D1D1F] overflow-x-auto custom-scrollbar whitespace-pre-wrap break-all">
                        {JSON.stringify(inspectedRow.row, null, 2)}
                    </pre>
                </ModalLayout>
            )}
        </div>
    );
};
