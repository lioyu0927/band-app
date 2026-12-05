import React from 'react';
import { Icon } from './Icon.jsx';
import { helpers } from '../utils/helpers.js';

export const NAV_ITEMS = [
    { id: 'home', label: '홈', shortLabel: '홈', icon: 'home', desc: '전체 메뉴 한눈에 보기' },
    { id: 'schedule', label: '합주 일정', shortLabel: '합주일정', icon: 'calendar-days', desc: '팀원 가능 날짜 조율 및 합주 확정' },
    { id: 'songs', label: '곡 추천', shortLabel: '곡', icon: 'music', desc: '하고 싶은 곡 검색·재생·좋아요 투표' },
    { id: 'notices', label: '공지', shortLabel: '공지', icon: 'megaphone', desc: '합주실 공지 및 댓글' },
    { id: 'chat_list', label: '채팅', shortLabel: '채팅', icon: 'message-circle', desc: '커뮤니티 채널 채팅' }
];

export const AppleGlobalNav = React.memo(({
    server,
    realtimeConnected,
    onExitServer,
    currentView,
    onNavigate,
    onOpenFeedback,
    currentUser,
    onLogout
}) => {
    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');

    return (
        <header className="sticky top-0 z-40 apple-globalnav" role="banner">
            <div className="max-w-[1024px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
                {/* 좌측: 서버 타이틀 & 서버 목록 */}
                <div className="flex items-center space-x-2 min-w-0">
                    <a
                        href={helpers.buildServerPath(server, 'home')}
                        onClick={e => {
                            if (!helpers.isPlainLeftClick(e)) return;
                            e.preventDefault();
                            onNavigate('home');
                        }}
                        className="flex items-center space-x-2 min-w-0 group no-underline"
                        title="서버 홈으로 이동"
                    >
                        <span className="w-6 h-6 rounded-lg bg-[#6EE7B7] text-[#052E1E] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                            <Icon name="mic-2" className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[13px] font-semibold text-[#1D1D1F] tracking-tight truncate max-w-[120px] sm:max-w-[180px]">
                            {server?.name || 'SYNC ON'}
                        </span>
                        {realtimeConnected && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" title="실시간 동기화 중" aria-hidden="true"></span>
                        )}
                    </a>

                    {server && (
                        <a
                            href="/"
                            onClick={e => {
                                if (!helpers.isPlainLeftClick(e)) return;
                                e.preventDefault();
                                onExitServer();
                            }}
                            className="inline-flex items-center space-x-0.5 px-2.5 py-1 rounded-full text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors shrink-0 no-underline"
                            title="서버 선택 페이지로 이동"
                        >
                            <Icon name="chevron-left" className="w-3 h-3" />
                            <span>서버 목록</span>
                        </a>
                    )}
                </div>

                {/* 중앙(PC/태블릿): apple.com/kr 스타일 심플 가로 네비게이션 */}
                <nav aria-label="주요 메뉴" className="hidden md:flex items-center space-x-7 h-full">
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
                                {active && (
                                    <span className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                )}
                            </a>
                        );
                    })}
                </nav>

                {/* 우측: 계정 상태 & 사용자 의견함 */}
                <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
                    {currentUser ? (
                        <div className="hidden sm:inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-black/[0.04] text-[12px]">
                            <span className="font-medium text-[#1D1D1F] max-w-[80px] truncate">{currentUser.name}</span>
                            <span className="text-[#D2D2D7]" aria-hidden="true">|</span>
                            <button
                                type="button"
                                onClick={onLogout}
                                className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                            >
                                로그아웃
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => onNavigate('home')}
                            className="hidden sm:inline-flex px-2.5 py-1 rounded-full text-[12px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                        >
                            로그인
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onOpenFeedback}
                        aria-label="사용자 의견함 열기"
                        className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-full bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[12px] font-semibold transition-all"
                    >
                        <Icon name="message-square-plus" className="w-3.5 h-3.5" />
                        <span>의견함</span>
                    </button>
                </div>
            </div>
        </header>
    );
});

export const MobileBottomNav = React.memo(({ server, currentView, onNavigate }) => {
    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');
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
                            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition-all min-h-[50px] no-underline ${
                                active
                                    ? 'text-[#047857] bg-[#6EE7B7]/28'
                                    : 'text-[#86868B] hover:text-[#1D1D1F]'
                            }`}
                        >
                            <Icon name={item.icon} className="w-5 h-5" />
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

export const MobileActionFab = React.memo(({ label, onClick, lifted = false }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={`sm:hidden fixed right-4 z-40 flex items-center space-x-1.5 px-4 py-3 rounded-full bg-[#6EE7B7] text-[#052E1E] font-semibold text-sm shadow-lg shadow-black/10 hover:bg-[#5EEAD4] active:scale-95 transition-all ${
            lifted
                ? 'bottom-[calc(14.5rem+env(safe-area-inset-bottom,0px))]'
                : 'bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))]'
        }`}
    >
        <Icon name="plus" className="w-4 h-4" />
        <span>{label}</span>
    </button>
));
