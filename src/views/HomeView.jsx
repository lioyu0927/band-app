import React from 'react';
import { Icon } from '../components/Icon.jsx';
import { GuestLoginCard } from './GuestLoginCard.jsx';
import { helpers } from '../utils/helpers.js';

export const HomeView = React.memo(({ server, onNavigate, onOpenFeedback, counts, recommendation, nextConfirmed, currentUser, onLogin, onLogout, onAdminAccess }) => {
    const scheduleBadge = nextConfirmed
        ? `확정 · ${helpers.formatKoreanDate(nextConfirmed.date)}`
        : recommendation && recommendation.topDates.length > 0
            ? `추천 · ${helpers.formatKoreanDate(recommendation.topDates[0])}`
            : `확정 ${counts.reservations}건 · 참여 ${counts.participants || 0}명`;

    const isScheduleHighlighted = Boolean(nextConfirmed || (recommendation && recommendation.topDates.length > 0));

    const secondaryBlocks = [
        {
            id: 'songs',
            title: '합주곡 추천 · 투표',
            icon: 'music',
            badge: `${counts.songs}곡`
        },
        {
            id: 'notices',
            title: '공지사항 · 게시판',
            icon: 'megaphone',
            badge: `${counts.notices}개`
        },
        {
            id: 'chat_list',
            title: '팀 실시간 채팅',
            icon: 'message-circle',
            badge: `채널 ${counts.joinedRooms}개`
        },
        {
            id: 'feedback',
            title: '사용자 의견함',
            icon: 'message-square-plus',
            badge: '의견 보내기'
        }
    ];

    return (
        <section className="max-w-[1024px] mx-auto px-4 sm:px-6 py-8 sm:py-14 animate-fade-in">
            {/* Apple.com/kr 스타일 심플 센터 헤드라인 */}
            <div className="text-center mb-8 sm:mb-10">
                <h1 className="text-3xl sm:text-5xl font-semibold text-[#1D1D1F] tracking-[-0.03em] leading-tight">
                    {server ? `${server.name}.` : 'SYNC ON.'}
                </h1>
            </div>

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} onAdminAccess={onAdminAccess} />

            {/* Apple Bento 그리드 */}
            <div aria-label="주요 메뉴" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
                <a
                    href={helpers.buildServerPath(server, 'schedule')}
                    onClick={e => {
                        if (!helpers.isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onNavigate('schedule');
                    }}
                    className="group text-left apple-bento-card rounded-[26px] p-6 sm:p-8 flex flex-col justify-between min-h-[150px] sm:min-h-[176px] sm:col-span-2 lg:col-span-12 no-underline"
                >
                    <div className="flex items-start justify-between gap-3 mb-8">
                        <div className="w-12 h-12 bg-[#6EE7B7]/35 group-hover:bg-[#6EE7B7] text-[#052E1E] rounded-2xl flex items-center justify-center transition-colors">
                            <Icon name="calendar-days" className="w-6 h-6" />
                        </div>
                        <span className={`text-xs font-medium px-3 py-1 rounded-full tabular-nums ${
                            isScheduleHighlighted
                                ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold'
                                : 'bg-[#F5F5F7] text-[#6E6E73]'
                        }`}>
                            {scheduleBadge}
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-2xl sm:text-3xl font-semibold text-[#1D1D1F] tracking-[-0.025em]">합주 일정 · 조율</h2>
                        <span className="w-8 h-8 rounded-full bg-[#F5F5F7] group-hover:bg-[#6EE7B7] text-[#6E6E73] group-hover:text-[#052E1E] flex items-center justify-center transition-all shrink-0">
                            <Icon name="arrow-right" className="w-4 h-4" />
                        </span>
                    </div>
                </a>

                {secondaryBlocks.map(block => {
                    const cardInner = (
                        <>
                            <div className="flex items-start justify-between gap-2 mb-6">
                                <div className="w-10 h-10 bg-[#F5F5F7] group-hover:bg-[#6EE7B7] text-[#1D1D1F] group-hover:text-[#052E1E] rounded-xl flex items-center justify-center transition-colors">
                                    <Icon name={block.icon} className="w-5 h-5" />
                                </div>
                                <span className="text-xs font-medium text-[#6E6E73] bg-[#F5F5F7] px-2.5 py-1 rounded-full tabular-nums">
                                    {block.badge}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-base sm:text-lg font-semibold text-[#1D1D1F] tracking-tight">{block.title}</h2>
                                <Icon name="chevron-right" className="w-4 h-4 text-[#86868B] group-hover:text-[#047857] group-hover:translate-x-0.5 transition-all shrink-0" />
                            </div>
                        </>
                    );

                    if (block.id === 'feedback') {
                        return (
                            <button
                                key={block.id}
                                type="button"
                                onClick={onOpenFeedback}
                                className="group text-left apple-bento-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between min-h-[132px] sm:min-h-[148px] lg:col-span-3"
                            >
                                {cardInner}
                            </button>
                        );
                    }

                    return (
                        <a
                            key={block.id}
                            href={helpers.buildServerPath(server, block.id)}
                            onClick={e => {
                                if (!helpers.isPlainLeftClick(e)) return;
                                e.preventDefault();
                                onNavigate(block.id);
                            }}
                            className="group text-left apple-bento-card rounded-[24px] p-5 sm:p-6 flex flex-col justify-between min-h-[132px] sm:min-h-[148px] lg:col-span-3 no-underline"
                        >
                            {cardInner}
                        </a>
                    );
                })}
            </div>
        </section>
    );
});
