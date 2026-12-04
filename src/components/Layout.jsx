import React, { useEffect } from 'react';
import { Icon } from './Icon.jsx';
import { STYLES } from '../utils/helpers.js';

export const NAV_ITEMS = [
    { id: 'home', label: '시작 홈', shortLabel: '홈', icon: 'home', desc: '전체 메뉴 한눈에 보기' },
    { id: 'schedule', label: '합주 일정 · 조율', shortLabel: '합주일정', icon: 'calendar-days', desc: '팀원 가능 날짜 조율 및 합주 확정' },
    { id: 'songs', label: '합주곡 추천 · 투표', shortLabel: '곡', icon: 'music', desc: '하고 싶은 곡 검색·재생·좋아요 투표' },
    { id: 'notices', label: '공지사항 · 게시판', shortLabel: '공지', icon: 'megaphone', desc: '합주실 공지 및 댓글' },
    { id: 'chat_list', label: '팀 실시간 채팅', shortLabel: '채팅', icon: 'message-circle', desc: '커뮤니티 채널 채팅' }
];

export const Sidebar = React.memo(({ server, realtimeConnected, onExitServer, currentView, onNavigate, onOpenFeedback, isMobileOpen, onCloseMobile, currentUser, onLogout }) => {
    useEffect(() => {
        if (!isMobileOpen) return;
        const handleEsc = (e) => { if (e.key === 'Escape') onCloseMobile(); };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [isMobileOpen, onCloseMobile]);

    const handleSelect = (id) => {
        onNavigate(id);
        onCloseMobile();
    };

    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');
    const primaryNav = NAV_ITEMS.slice(0, 2);
    const communityNav = NAV_ITEMS.slice(2);

    return (
        <>
            {isMobileOpen && (
                <div
                    onClick={onCloseMobile}
                    className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden animate-fade-in"
                    aria-hidden="true"
                />
            )}
            <aside
                aria-label="세로 메뉴바"
                className={`fixed inset-y-0 left-0 z-50 w-[256px] apple-sidebar flex flex-col justify-between p-4 sm:p-5 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shrink-0 ${isMobileOpen ? 'translate-x-0 shadow-2xl shadow-black/70' : '-translate-x-full'}`}
            >
                <div className="space-y-5 overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between px-1.5 pt-1">
                        <div
                            onClick={() => handleSelect('home')}
                            tabIndex="0"
                            role="button"
                            aria-label="시작 페이지로 이동"
                            title="시작 페이지로 이동"
                            onKeyDown={e => e.key === 'Enter' && handleSelect('home')}
                            className="flex items-center space-x-3 cursor-pointer group min-w-0"
                        >
                            <div className="w-9 h-9 bg-[#6EE7B7] rounded-xl flex items-center justify-center shadow-md shadow-[#6EE7B7]/20 transition-transform group-hover:scale-105 shrink-0">
                                <Icon name="mic-2" className="text-[#042117] w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-sm font-medium text-[#F5F5F7] leading-tight tracking-tight truncate">{server?.name || '합주실 대시보드'}</div>
                                <span className="text-[11px] font-medium text-[#A1A1A6]">
                                    {realtimeConnected ? '실시간 동기화 중' : '합주실 대시보드'}
                                </span>
                            </div>
                        </div>
                        <button
                            onClick={onCloseMobile}
                            className="lg:hidden touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                            aria-label="메뉴 닫기"
                        >
                            <Icon name="x" className="w-5 h-5" />
                        </button>
                    </div>

                    {server && (
                        <button
                            type="button"
                            onClick={() => { onCloseMobile(); onExitServer(); }}
                            className="w-full px-3.5 py-2.5 rounded-xl apple-surface-2 hover:bg-white/[0.1] flex items-center justify-between gap-2 text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                        >
                            <span className="flex items-center space-x-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 bg-[#6EE7B7] ${realtimeConnected ? 'animate-pulse' : ''}`} aria-hidden="true"></span>
                                <span className="truncate text-[#F5F5F7]">{server.name}</span>
                            </span>
                            <span className="inline-flex items-center space-x-1 text-[11px] shrink-0">
                                <Icon name="log-out" className="w-3.5 h-3.5" />
                                <span>변경</span>
                            </span>
                        </button>
                    )}

                    <nav className="space-y-5" aria-label="메인 메뉴">
                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">합주실</div>
                            <div className="space-y-1">
                                {primaryNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-[#6EE7B7]/14 text-[#F5F5F7] border border-[#6EE7B7]/25 shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06] border border-transparent'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#6EE7B7]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#6EE7B7] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">커뮤니티</div>
                            <div className="space-y-1">
                                {communityNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-[#6EE7B7]/14 text-[#F5F5F7] border border-[#6EE7B7]/25 shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06] border border-transparent'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#6EE7B7]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#6EE7B7] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </nav>
                </div>

                <div className="pt-4 border-t border-white/[0.08] space-y-2.5 safe-bottom">
                    {currentUser ? (
                        <div className="p-3 rounded-2xl apple-surface-2 flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-[#6EE7B7]/15 border border-[#6EE7B7]/35 text-[#6EE7B7] flex items-center justify-center text-xs font-medium shrink-0" aria-hidden="true">
                                    {(currentUser.name || '?').slice(0, 1)}
                                </div>
                                <div className="min-w-0">
                                    <div className="text-xs font-medium text-[#F5F5F7] truncate">{currentUser.name}</div>
                                    <div className="text-[11px] text-[#A1A1A6]">접속 중</div>
                                </div>
                            </div>
                            <button
                                onClick={() => { onLogout(); onCloseMobile(); }}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors shrink-0"
                                title="로그아웃"
                            >
                                로그아웃
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => handleSelect('home')}
                            className={`w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs ${STYLES.buttonAccent}`}
                        >
                            <Icon name="user-check" className="w-4 h-4" />
                            <span>게스트 로그인</span>
                        </button>
                    )}
                    <button
                        onClick={() => { onOpenFeedback(); onCloseMobile(); }}
                        className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs rounded-full bg-[#6EE7B7]/12 hover:bg-[#6EE7B7]/22 border border-[#6EE7B7]/30 text-[#6EE7B7] font-medium transition-all min-h-[44px]"
                    >
                        <Icon name="message-square-plus" className="w-4 h-4" />
                        <span>사용자 의견함</span>
                    </button>
                </div>
            </aside>
        </>
    );
});

export const MobileTopBar = React.memo(({ currentView, onOpenMenu, onNavigate, onOpenFeedback }) => {
    const currentItem = NAV_ITEMS.find(i => i.id === currentView || (i.id === 'chat_list' && currentView === 'chat_room'));
    return (
        <header className="lg:hidden sticky top-0 z-30 apple-topbar px-4 pb-3 flex items-center justify-between gap-2" role="banner">
            <button
                onClick={onOpenMenu}
                aria-label="메뉴 열기"
                className="touch-target flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-all"
            >
                <Icon name="menu" className="w-4 h-4" />
                <span>메뉴</span>
            </button>
            <button
                onClick={() => onNavigate('home')}
                className="flex items-center space-x-2 text-sm font-medium text-[#F5F5F7] truncate px-2 py-1"
                title="시작 페이지로 이동"
            >
                <span>{currentItem ? currentItem.label : '합주실 대시보드'}</span>
            </button>
            <button
                onClick={onOpenFeedback}
                aria-label="사용자 의견함 열기"
                className="touch-target flex items-center space-x-1 px-3 py-2 rounded-full bg-[#6EE7B7]/14 border border-[#6EE7B7]/35 text-[#6EE7B7] hover:bg-[#6EE7B7]/24 text-xs font-medium transition-all shrink-0"
                title="사용자 의견함"
            >
                <Icon name="message-square-plus" className="w-4 h-4" />
                <span>의견함</span>
            </button>
        </header>
    );
});

export const MobileBottomNav = React.memo(({ currentView, onNavigate }) => {
    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');
    return (
        <nav
            aria-label="하단 빠른 메뉴"
            className="lg:hidden fixed bottom-0 inset-x-0 z-40 apple-bottom-nav"
        >
            <div className="grid grid-cols-5 max-w-xl mx-auto px-1.5 pt-1.5 pb-1">
                {NAV_ITEMS.map(item => {
                    const active = isActive(item.id);
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => onNavigate(item.id)}
                            aria-current={active ? 'page' : undefined}
                            aria-label={item.label}
                            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all min-h-[50px] ${
                                active
                                    ? 'text-[#6EE7B7] bg-[#6EE7B7]/12'
                                    : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                            }`}
                        >
                            <Icon name={item.icon} className="w-5 h-5" />
                            <span className={`text-[10px] mt-0.5 leading-none tracking-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                                {item.shortLabel}
                            </span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
});

export const MobileActionFab = React.memo(({ label, onClick, lifted = false }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`sm:hidden fixed right-4 z-40 flex items-center space-x-1.5 px-4 py-3 rounded-full bg-[#6EE7B7] text-[#042117] font-semibold text-sm shadow-xl shadow-[#6EE7B7]/30 hover:bg-[#A7F3D0] active:scale-95 transition-all ${
            lifted
                ? 'bottom-[calc(14.5rem+env(safe-area-inset-bottom,0px))]'
                : 'bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))]'
        }`}
    >
        <Icon name="plus" className="w-4 h-4" />
        <span>{label}</span>
    </button>
));
