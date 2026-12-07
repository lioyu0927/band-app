import React, { useState, useEffect, useRef } from 'react';
import { Icon } from './Icon.jsx';
import { SyncOnMark } from './BrandLogo.jsx';
import { ServerAvatar } from './ServerAvatar.jsx';
import { NotificationCenter } from './NotificationCenter.jsx';
import { helpers } from '../utils/helpers.js';

export const NAV_ITEMS = [
    { id: 'home', label: '홈', shortLabel: '홈', icon: 'home', desc: '전체 메뉴 한눈에 보기' },
    { id: 'schedule', label: '합주 일정', shortLabel: '합주일정', icon: 'calendar-days', desc: '팀원 가능 날짜 조율 및 합주 확정' },
    { id: 'songs', label: '곡 추천', shortLabel: '곡', icon: 'music', desc: '하고 싶은 곡 검색·재생·좋아요 투표' },
    { id: 'notices', label: '공지', shortLabel: '공지', icon: 'megaphone', desc: '합주실 공지 및 댓글' },
    { id: 'chat', label: '채팅', shortLabel: '채팅', icon: 'message-circle', desc: '팀 실시간 채팅' }
];

export const AppleGlobalNav = React.memo(({
    server,
    realtimeConnected,
    isAdminStealth = false,
    onExitServer,
    currentView,
    onNavigate,
    onOpenFeedback,
    currentUser,
    onLogout,
    onRequestLogin,
    members = [],
    unreadChatCount = 0,
    onCopyServerLink,
    onOpenShareModal,
    notifications = [],
    unreadNotifCount = 0,
    joinedServers = [],
    onSelectNotification,
    onMarkAllNotifsRead,
    onToggleMuteServer
}) => {
    const isActive = (id) => currentView === id;
    const isHomeView = currentView === 'home';
    const backHref = isHomeView ? '/' : helpers.buildServerPath(server, 'home');
    const [openPopover, setOpenPopover] = useState(null);
    const popoverRef = useRef(null);

    useEffect(() => {
        setOpenPopover(null);
    }, [currentView, currentUser?.name]);

    useEffect(() => {
        if (!openPopover) return;
        const onPointerDown = (e) => {
            if (popoverRef.current && !popoverRef.current.contains(e.target)) {
                setOpenPopover(null);
            }
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setOpenPopover(null);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [openPopover]);

    return (
        <header className="sticky top-0 z-40 apple-globalnav" role="banner">
            <div className="max-w-[1024px] mx-auto px-3.5 sm:px-6 h-12 flex items-center justify-between gap-2">
                {/* 좌측: 서버 목록으로 나가기 & 서버 타이틀 */}
                <div className="flex items-center gap-1 sm:gap-2 min-w-0">
                    {server && (
                        <a
                            href={backHref}
                            onClick={e => {
                                if (!helpers.isPlainLeftClick(e)) return;
                                e.preventDefault();
                                if (isHomeView) onExitServer();
                                else onNavigate('home');
                            }}
                            className="inline-flex items-center justify-center w-7 h-7 sm:w-auto sm:h-auto sm:px-2 sm:py-1 rounded-lg text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors shrink-0 no-underline"
                            title={isHomeView ? (isAdminStealth ? '어드민 콘솔로 돌아가기' : '서버 선택 페이지로 이동') : '서버 홈으로 이동'}
                            aria-label={isHomeView ? (isAdminStealth ? '어드민 콘솔로 돌아가기' : '서버 목록으로 이동') : '서버 홈으로 이동'}
                        >
                            <Icon name="chevron-left" className="w-4 h-4 sm:w-3 sm:h-3" />
                            {isHomeView && !isAdminStealth ? (
                                <span className="hidden sm:inline-flex items-center gap-1 ml-1">
                                    <SyncOnMark className="w-4 h-4" />
                                    <span className="font-bold tracking-[0.04em] text-[#1D1D1F]">SYNC <span className="text-[#047857]">ON</span></span>
                                </span>
                            ) : (
                                <span className="hidden sm:inline ml-0.5">{isHomeView ? '어드민' : '서버 홈'}</span>
                            )}
                        </a>
                    )}

                    <a
                        href={helpers.buildServerPath(server, 'home')}
                        onClick={e => {
                            if (!helpers.isPlainLeftClick(e)) return;
                            e.preventDefault();
                            onNavigate('home');
                        }}
                        className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 group no-underline"
                        title="서버 홈으로 이동"
                    >
                        <span className="hidden sm:inline-flex shrink-0 transition-transform group-hover:scale-105">
                            <ServerAvatar server={server} size="xs" />
                        </span>
                        <span className="text-[13px] font-semibold text-[#1D1D1F] tracking-tight truncate max-w-[92px] sm:max-w-[150px]">
                            {server?.name || 'SYNC ON'}
                        </span>
                        {realtimeConnected && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" title="실시간 동기화 중" aria-hidden="true"></span>
                        )}
                    </a>
                </div>

                {/* 중앙(PC/태블릿): apple.com/kr 스타일 심플 가로 네비게이션 */}
                <nav aria-label="주요 메뉴" className="hidden md:flex items-center space-x-5 lg:space-x-7 h-full">
                    {NAV_ITEMS.map(item => {
                        const active = isActive(item.id);
                        return (
                            <a
                                key={item.id}
                                href={helpers.buildServerPath(server, item.id)}
                                onClick={e => {
                                    if (!helpers.isPlainLeftClick(e)) return;
                                    e.preventDefault();
                                    onNavigate(item.id);
                                }}
                                aria-current={active ? 'page' : undefined}
                                className={`relative h-full inline-flex items-center text-[13px] tracking-tight transition-colors no-underline ${
                                    active
                                        ? 'text-[#1D1D1F] font-semibold'
                                        : 'text-[#6E6E73] hover:text-[#1D1D1F] font-normal'
                                }`}
                            >
                                <span>{item.label}</span>
                                {item.id === 'chat' && unreadChatCount > 0 && (
                                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#10B981] text-white text-[10px] font-semibold tabular-nums leading-none">
                                        {unreadChatCount > 99 ? '99+' : unreadChatCount}
                                    </span>
                                )}
                                {active && (
                                    <span className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                )}
                            </a>
                        );
                    })}
                </nav>

                {/* 우측: 알림, 링크 공유, 참여자 목록, 내 아이디, 의견함 */}
                <div className="relative flex items-center gap-1 sm:gap-1.5 shrink-0">
                    <div onClick={() => setOpenPopover(null)}>
                        <NotificationCenter
                            notifications={notifications}
                            unreadCount={unreadNotifCount}
                            joinedServers={joinedServers}
                            onSelectNotification={onSelectNotification}
                            onMarkAllRead={onMarkAllNotifsRead}
                            onToggleMuteServer={onToggleMuteServer}
                        />
                    </div>
                    <div ref={popoverRef} className="relative flex items-center gap-1 sm:gap-1.5 shrink-0">

                    {onOpenShareModal && (
                        <button
                            type="button"
                            onClick={onOpenShareModal}
                            aria-label="서버 링크 공유"
                            title="서버 링크 공유"
                            className="inline-flex items-center justify-center w-8 h-8 sm:w-auto sm:px-2.5 sm:py-1 rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors active:scale-95"
                        >
                            <Icon name="share-2" className="w-3.5 h-3.5" />
                            <span className="hidden lg:inline ml-1">공유</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setOpenPopover(p => (p === 'members' ? null : 'members'))}
                        aria-expanded={openPopover === 'members'}
                        aria-label="서버 참여자 목록"
                        title="서버 참여자 목록"
                        className="inline-flex items-center space-x-1 px-2 py-1 h-8 rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                    >
                        <Icon name="users" className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{members.length}</span>
                    </button>

                    {isAdminStealth ? (
                        <button
                            type="button"
                            onClick={() => setOpenPopover(p => (p === 'account' ? null : 'account'))}
                            aria-expanded={openPopover === 'account'}
                            aria-label="어드민 비공개 열람 중"
                            title="어드민 계정 (다른 멤버에게 보이지 않음)"
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#1D1D1F] hover:bg-black text-[#6EE7B7] text-[12px] font-semibold transition-colors shrink-0"
                        >
                            <Icon name="shield" className="w-3.5 h-3.5 shrink-0" />
                            <span className="hidden sm:inline">어드민</span>
                        </button>
                    ) : currentUser ? (
                        <button
                            type="button"
                            onClick={() => setOpenPopover(p => (p === 'account' ? null : 'account'))}
                            aria-expanded={openPopover === 'account'}
                            aria-label={`내 아이디: ${currentUser.name}`}
                            title={`${currentUser.name} (눌러서 로그아웃)`}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#6EE7B7]/30 hover:bg-[#6EE7B7]/45 text-[#052E1E] text-[12px] font-semibold transition-colors max-w-[96px] sm:max-w-[136px]"
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                            <span className="truncate">{currentUser.name}</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onRequestLogin || (() => onNavigate('home'))}
                            className="inline-flex items-center px-2.5 py-1 rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[12px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                        >
                            로그인
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onOpenFeedback}
                        aria-label="사용자 의견함 열기"
                        title="사용자 의견함"
                        className="inline-flex items-center justify-center w-7 h-7 sm:w-auto sm:h-auto sm:space-x-1 sm:px-3 sm:py-1.5 rounded-lg bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[12px] font-semibold transition-all shrink-0"
                    >
                        <Icon name="message-square-plus" className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">의견함</span>
                    </button>

                    {openPopover === 'members' && (
                        <div className="absolute right-0 top-[calc(100%+8px)] w-56 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.08] shadow-xl shadow-black/[0.08] p-3 z-50 animate-zoom-in">
                            <div className="flex items-center justify-between pb-2 border-b border-black/[0.06]">
                                <span className="text-[11px] font-semibold text-[#6E6E73]">참여자</span>
                                <span className="text-[11px] text-[#86868B] tabular-nums">{members.length}명</span>
                            </div>
                            {members.length === 0 ? (
                                <p className="text-xs text-[#86868B] py-3 text-center">아직 등록된 참여자가 없습니다.</p>
                            ) : (
                                <ul className="mt-2 max-h-56 overflow-y-auto custom-scrollbar space-y-1">
                                    {members.map(m => (
                                        <li key={m.name} className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-black/[0.03]">
                                            <div className="flex items-center space-x-2 min-w-0">
                                                <span
                                                    className="w-5 h-5 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0"
                                                    style={{ backgroundColor: m.color }}
                                                    aria-hidden="true"
                                                >
                                                    {m.name.slice(0, 1)}
                                                </span>
                                                <span className="text-xs font-medium text-[#1D1D1F] truncate">{m.name}</span>
                                                {m.isMe && (
                                                    <span className="text-[10px] font-semibold text-[#047857] bg-[#6EE7B7]/30 px-1.5 py-0.5 rounded-full shrink-0">나</span>
                                                )}
                                            </div>
                                            {m.isOnline && (
                                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" title="접속 중" aria-label="접속 중"></span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {onCopyServerLink && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOpenPopover(null);
                                        onCopyServerLink();
                                    }}
                                    className="w-full mt-2.5 pt-2.5 border-t border-black/[0.06] flex items-center justify-center space-x-1.5 text-xs font-medium text-[#047857] hover:text-[#052E1E] transition-colors"
                                >
                                    <Icon name="copy" className="w-3.5 h-3.5" />
                                    <span>서버 초대 링크 복사</span>
                                </button>
                            )}
                        </div>
                    )}

                    {openPopover === 'account' && currentUser && (
                        <div className="absolute right-0 top-[calc(100%+8px)] w-52 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.08] shadow-xl shadow-black/[0.08] p-3 z-50 animate-zoom-in">
                            <p className="text-[10px] text-[#86868B]">{isAdminStealth ? '어드민 비공개 세션' : '내 아이디'}</p>
                            <p className="text-sm font-semibold text-[#1D1D1F] truncate mt-0.5">{currentUser.name}</p>
                            {isAdminStealth && (
                                <p className="text-[11px] text-[#6E6E73] mt-1 leading-snug">
                                    참여자 목록·접속자·로그에 기록되지 않습니다.
                                </p>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setOpenPopover(null);
                                    onLogout();
                                }}
                                className="w-full mt-2.5 py-1.5 px-3 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                            >
                                {isAdminStealth ? '어드민 콘솔로 돌아가기' : '로그아웃'}
                            </button>
                        </div>
                    )}
                    </div>
                </div>
            </div>
        </header>
    );
});

export const MobileBottomNav = React.memo(({ server, currentView, onNavigate, unreadChatCount = 0 }) => {
    const isActive = (id) => currentView === id;
    return (
        <nav
            aria-label="하단 빠른 메뉴"
            className="md:hidden fixed bottom-0 inset-x-0 z-40 apple-bottom-nav"
        >
            <div className="grid grid-cols-5 max-w-xl mx-auto px-1.5 pt-1.5 pb-1">
                {NAV_ITEMS.map(item => {
                    const active = isActive(item.id);
                    return (
                        <a
                            key={item.id}
                            href={helpers.buildServerPath(server, item.id)}
                            onClick={e => {
                                if (!helpers.isPlainLeftClick(e)) return;
                                e.preventDefault();
                                onNavigate(item.id);
                            }}
                            aria-current={active ? 'page' : undefined}
                            aria-label={item.label}
                            className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all min-h-[50px] no-underline ${
                                active
                                    ? 'text-[#047857] bg-[#6EE7B7]/28'
                                    : 'text-[#86868B] hover:text-[#1D1D1F]'
                            }`}
                        >
                            <span className="relative">
                                <Icon name={item.icon} className="w-5 h-5" />
                                {item.id === 'chat' && unreadChatCount > 0 && (
                                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#10B981] ring-2 ring-white" aria-label={`안 읽은 메시지 ${unreadChatCount}개`}></span>
                                )}
                            </span>
                            <span className={`text-[10px] mt-0.5 leading-none tracking-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                                {item.shortLabel}
                            </span>
                        </a>
                    );
                })}
            </div>
        </nav>
    );
});

export const MobileActionFab = React.memo(({ label, onClick, lifted = false, icon = 'plus', variant = 'mint' }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`sm:hidden fixed right-4 z-40 flex items-center space-x-1.5 px-4 py-3 rounded-xl font-semibold text-sm shadow-lg shadow-black/10 active:scale-95 transition-all ${
            variant === 'dark'
                ? 'bg-[#052E1E] text-[#6EE7B7] hover:bg-black'
                : 'bg-[#6EE7B7] text-[#052E1E] hover:bg-[#5EEAD4]'
        } ${
            lifted
                ? 'bottom-[calc(14.5rem+env(safe-area-inset-bottom,0px))]'
                : 'bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))]'
        }`}
    >
        <Icon name={icon} className="w-4 h-4" />
        <span>{label}</span>
    </button>
));
