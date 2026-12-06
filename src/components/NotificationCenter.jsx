import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from './Icon.jsx';
import { ServerAvatar } from './ServerAvatar.jsx';
import { helpers } from '../utils/helpers.js';
import { getNotificationMeta, getBrowserNotifEnabled, setBrowserNotifEnabled } from '../utils/notifications.js';

export const NotificationCenter = React.memo(({
    notifications = [],
    unreadCount = 0,
    joinedServers = [],
    onSelectNotification,
    onMarkAllRead,
    onToggleMuteServer
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [filterTab, setFilterTab] = useState('all'); // 'all' | 'for_me' | 'posts' | 'comments'
    const [showSettings, setShowSettings] = useState(false);
    const [browserNotif, setBrowserNotif] = useState(() => getBrowserNotifEnabled());
    const [browserNotifMsg, setBrowserNotifMsg] = useState('');
    const containerRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setIsOpen(false);
            }
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [isOpen]);

    const filtered = useMemo(() => {
        if (filterTab === 'for_me') return notifications.filter(n => n.isForMe);
        if (filterTab === 'posts') return notifications.filter(n => n.type === 'notice_post');
        if (filterTab === 'comments') return notifications.filter(n => n.type !== 'notice_post');
        return notifications;
    }, [notifications, filterTab]);

    const handleToggleBrowserNotif = async () => {
        setBrowserNotifMsg('');
        if (browserNotif) {
            setBrowserNotifEnabled(false);
            setBrowserNotif(false);
            return;
        }
        if (typeof window === 'undefined' || !('Notification' in window)) {
            setBrowserNotifMsg('현재 브라우저에서는 푸시 알림을 지원하지 않습니다.');
            return;
        }
        if (Notification.permission === 'denied') {
            setBrowserNotifMsg('브라우저 설정에서 이 사이트의 알림 권한을 허용해 주세요.');
            return;
        }
        if (Notification.permission === 'granted') {
            setBrowserNotifEnabled(true);
            setBrowserNotif(true);
            return;
        }
        try {
            const perm = await Notification.requestPermission();
            const ok = perm === 'granted';
            setBrowserNotifEnabled(ok);
            setBrowserNotif(ok);
            if (!ok) setBrowserNotifMsg('알림 권한이 거부되었습니다.');
        } catch {
            setBrowserNotifMsg('알림 권한 요청에 실패했습니다.');
        }
    };

    const filterTabs = [
        { id: 'all', label: '전체' },
        { id: 'for_me', label: '내게 온 알림' },
        { id: 'posts', label: '게시글' },
        { id: 'comments', label: '댓글·답글' }
    ];

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setIsOpen(p => !p)}
                aria-expanded={isOpen}
                aria-label={`참여 서버 알림 ${unreadCount > 0 ? `(${unreadCount}개 안 읽음)` : ''}`}
                title="참여 서버 알림"
                className={`relative inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
                    isOpen
                        ? 'bg-[#6EE7B7]/35 text-[#052E1E]'
                        : 'bg-black/[0.04] hover:bg-black/[0.08] text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
            >
                <Icon
                    name={unreadCount > 0 ? 'bell-ring' : 'bell'}
                    className={`w-4 h-4 ${unreadCount > 0 ? 'text-[#047857] animate-bell-ring' : ''}`}
                />
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#10B981] text-white text-[10px] font-semibold tabular-nums flex items-center justify-center ring-2 ring-[#FBFBFD] leading-none">
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className="fixed inset-x-3 top-14 sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-96 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.08] shadow-2xl shadow-black/[0.12] z-[90] animate-zoom-in overflow-hidden">
                    <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                            <span className="text-sm font-semibold text-[#1D1D1F]">참여 서버 알림</span>
                            {unreadCount > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-[#6EE7B7]/35 text-[#047857] text-[10px] font-semibold tabular-nums">
                                    {unreadCount} 새 알림
                                </span>
                            )}
                        </div>
                        <div className="flex items-center space-x-1.5">
                            {unreadCount > 0 && (
                                <button
                                    type="button"
                                    onClick={onMarkAllRead}
                                    className="px-2 py-1 rounded-lg text-[11px] font-medium text-[#047857] hover:bg-[#6EE7B7]/25 transition-colors"
                                >
                                    모두 읽음
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowSettings(p => !p)}
                                aria-label="알림 설정"
                                title="참여 서버 알림 설정"
                                className={`p-1.5 rounded-lg transition-colors ${showSettings ? 'bg-[#1D1D1F] text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05]'}`}
                            >
                                <Icon name="settings" className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>

                    {showSettings ? (
                        <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto custom-scrollbar">
                            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F5F5F7]">
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[#1D1D1F]">브라우저 푸시 알림</div>
                                    <div className="text-[11px] text-[#6E6E73]">다른 탭을 볼 때도 새 댓글·게시글 알림</div>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleToggleBrowserNotif}
                                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors shrink-0 ${
                                        browserNotif ? 'bg-[#6EE7B7] text-[#052E1E]' : 'bg-white text-[#6E6E73] border border-black/[0.08]'
                                    }`}
                                >
                                    {browserNotif ? '켜짐' : '꺼짐'}
                                </button>
                            </div>
                            {browserNotifMsg && (
                                <p className="text-[11px] text-[#FF3B30] px-1">{browserNotifMsg}</p>
                            )}

                            <div className="space-y-1.5">
                                <div className="text-[11px] font-semibold text-[#6E6E73] px-1">
                                    참여 중인 서버 ({joinedServers.length})
                                </div>
                                {joinedServers.length === 0 ? (
                                    <p className="text-xs text-[#86868B] py-4 text-center">
                                        서버에 입장하면 자동으로 알림이 연결됩니다.
                                    </p>
                                ) : (
                                    joinedServers.map(js => (
                                        <div key={js.serverId} className="px-3 py-2 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-[#1D1D1F] truncate">{js.serverName || js.serverId}</div>
                                                {js.userName && <div className="text-[10px] text-[#86868B] truncate">내 계정: {js.userName}</div>}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => onToggleMuteServer(js.serverId)}
                                                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors shrink-0 ${
                                                    js.muted
                                                        ? 'bg-white text-[#86868B] border border-black/[0.08]'
                                                        : 'bg-[#6EE7B7]/40 text-[#047857] font-semibold'
                                                }`}
                                            >
                                                <Icon name={js.muted ? 'bell-off' : 'bell'} className="w-3 h-3" />
                                                <span>{js.muted ? '끔' : '받기'}</span>
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="px-3 py-2 border-b border-black/[0.05] flex items-center gap-1 overflow-x-auto custom-scrollbar">
                                {filterTabs.map(tab => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setFilterTab(tab.id)}
                                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors ${
                                            filterTab === tab.id
                                                ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold'
                                                : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.04]'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="max-h-[58vh] overflow-y-auto custom-scrollbar divide-y divide-black/[0.05]">
                                {filtered.length === 0 ? (
                                    <div className="py-10 px-4 text-center space-y-1.5">
                                        <Icon name="bell" className="w-6 h-6 text-[#D2D2D7] mx-auto" />
                                        <p className="text-xs font-medium text-[#6E6E73]">아직 새 알림이 없습니다</p>
                                        <p className="text-[11px] text-[#86868B]">참여한 서버에 새 게시글, 댓글, 답글이 달리면 여기에 표시됩니다.</p>
                                    </div>
                                ) : (
                                    filtered.slice(0, 40).map(item => {
                                        const meta = getNotificationMeta(item.type);
                                        const timeStr = helpers.formatRelativeTime(item.createdAt);
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={() => {
                                                    setIsOpen(false);
                                                    onSelectNotification(item);
                                                }}
                                                className={`w-full px-4 py-3 text-left flex items-start gap-3 transition-colors hover:bg-[#F5F5F7] ${
                                                    item.isUnread ? 'bg-[#6EE7B7]/12' : ''
                                                }`}
                                            >
                                                <ServerAvatar
                                                    server={{ id: item.serverId, name: item.serverName, avatarUrl: item.serverAvatarUrl }}
                                                    size="sm"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-[11px] font-semibold text-[#1D1D1F] truncate">{item.serverName}</span>
                                                            <span
                                                                className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                                                                style={{ backgroundColor: `${meta.badgeColor}18`, color: meta.badgeColor }}
                                                            >
                                                                {meta.label}
                                                            </span>
                                                            {item.isForMe && (
                                                                <span className="px-1.5 py-0.5 rounded-full bg-[#052E1E] text-[#6EE7B7] text-[9px] font-semibold shrink-0">
                                                                    내 글·답글
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            {timeStr && <span className="text-[10px] text-[#86868B] tabular-nums">{timeStr}</span>}
                                                            {item.isUnread && <span className="w-2 h-2 rounded-full bg-[#10B981]" aria-hidden="true"></span>}
                                                        </div>
                                                    </div>
                                                    <p className="text-xs font-medium text-[#1D1D1F] truncate mt-0.5">
                                                        {item.actor ? `${item.actor} · ` : ''}{item.title}
                                                    </p>
                                                    {item.preview && (
                                                        <p className="text-[11px] text-[#6E6E73] truncate mt-0.5">
                                                            {item.preview}
                                                        </p>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    );
});
