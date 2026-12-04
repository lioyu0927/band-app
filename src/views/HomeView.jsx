import React from 'react';
import { Icon } from '../components/Icon.jsx';
import { GuestLoginCard } from './GuestLoginCard.jsx';
import { helpers } from '../utils/helpers.js';

export const HomeView = React.memo(({ server, realtimeConnected, onExitServer, onNavigate, onOpenFeedback, counts, recommendation, nextConfirmed, currentUser, onLogin, onLogout, onAdminAccess }) => {
    const scheduleBadge = nextConfirmed
        ? `확정 · ${helpers.formatKoreanDate(nextConfirmed.date)}`
        : recommendation && recommendation.topDates.length > 0
            ? `★ 추천 ${helpers.formatKoreanDate(recommendation.topDates[0])}`
            : `확정 ${counts.reservations}건 · 참여 ${counts.participants || 0}명`;

    const isScheduleHighlighted = Boolean(nextConfirmed || (recommendation && recommendation.topDates.length > 0));

    const secondaryBlocks = [
        {
            id: 'songs',
            title: '합주곡 추천 · 투표',
            icon: 'music',
            badge: `추천곡 ${counts.songs}곡`
        },
        {
            id: 'notices',
            title: '공지사항 · 게시판',
            icon: 'megaphone',
            badge: `소식 ${counts.notices}개`
        },
        {
            id: 'chat_list',
            title: '팀 실시간 채팅',
            icon: 'message-circle',
            badge: `참여 ${counts.joinedRooms}개`
        },
        {
            id: 'feedback',
            title: '사용자 의견함',
            icon: 'message-square-plus',
            badge: '의견 보내기'
        }
    ];

    return (
        <section className="max-w-6xl mx-auto px-4 sm:px-8 py-5 sm:py-10 animate-fade-in">
            <h1 className="sr-only">{server ? `${server.name} 합주실 대시보드` : '합주실 대시보드'}</h1>

            {server && (
                <div className="mb-4 apple-glass rounded-2xl px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5 min-w-0">
                        <span className={`w-2 h-2 rounded-full bg-[#6EE7B7] shrink-0 ${realtimeConnected ? 'animate-pulse' : ''}`} aria-hidden="true"></span>
                        <span className="text-sm font-medium text-[#F5F5F7] truncate">{server.name}</span>
                        {realtimeConnected && (
                            <span className="text-[11px] font-medium text-[#6EE7B7] bg-[#6EE7B7]/12 border border-[#6EE7B7]/25 px-2 py-0.5 rounded-full hidden sm:inline">
                                실시간
                            </span>
                        )}
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                        <button
                            type="button"
                            onClick={onOpenFeedback}
                            className="hidden lg:inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-[#6EE7B7]/14 hover:bg-[#6EE7B7]/24 border border-[#6EE7B7]/35 text-xs font-medium text-[#6EE7B7] transition-colors shrink-0"
                        >
                            <Icon name="message-square-plus" className="w-3.5 h-3.5" />
                            <span>의견함</span>
                        </button>
                        <button
                            type="button"
                            onClick={onExitServer}
                            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0"
                        >
                            <Icon name="log-out" className="w-3.5 h-3.5" />
                            <span>서버 목록</span>
                        </button>
                    </div>
                </div>
            )}

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} onAdminAccess={onAdminAccess} />

            <div aria-label="주요 메뉴" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
                <button
                    type="button"
                    onClick={() => onNavigate('schedule')}
                    className="group text-left apple-bento-card rounded-[1.75rem] p-6 sm:p-8 flex flex-col justify-between min-h-[144px] sm:min-h-[164px] sm:col-span-2 lg:col-span-12"
                >
                    <div className="flex items-start justify-between gap-3 mb-7">
                        <div className="p-3.5 bg-[#6EE7B7]/14 group-hover:bg-[#6EE7B7] text-[#6EE7B7] group-hover:text-[#042117] rounded-2xl border border-[#6EE7B7]/30 transition-colors">
                            <Icon name="calendar-days" className="w-6 h-6" />
                        </div>
                        <span className={`text-xs font-medium px-3 py-1 rounded-full tabular-nums ${isScheduleHighlighted ? 'bg-[#6EE7B7]/18 text-[#6EE7B7] border border-[#6EE7B7]/35' : 'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.1]'}`}>
                            {scheduleBadge}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xl sm:text-2xl font-semibold text-[#F5F5F7] tracking-tight">합주 일정 · 조율</h2>
                        <Icon name="arrow-right" className="w-5 h-5 text-[#7A7A80] group-hover:text-[#6EE7B7] group-hover:translate-x-1 transition-all shrink-0" />
                    </div>
                </button>

                {secondaryBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => block.id === 'feedback' ? onOpenFeedback() : onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between min-h-[124px] sm:min-h-[136px] lg:col-span-3"
                    >
                        <div className="flex items-start justify-between gap-2 mb-6">
                            <div className="p-3 bg-[#6EE7B7]/10 group-hover:bg-[#6EE7B7] text-[#6EE7B7] group-hover:text-[#042117] rounded-2xl border border-[#6EE7B7]/20 transition-colors">
                                <Icon name={block.icon} className="w-5 h-5" />
                            </div>
                            <span className="text-xs font-medium text-[#A1A1A6] bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 rounded-full tabular-nums">
                                {block.badge}
                            </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tracking-tight">{block.title}</h2>
                            <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#6EE7B7] group-hover:translate-x-1 transition-all shrink-0" />
                        </div>
                    </button>
                ))}
            </div>
        </section>
    );
});
