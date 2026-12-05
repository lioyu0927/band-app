import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { GuestLoginCard } from './GuestLoginCard.jsx';
import { helpers } from '../utils/helpers.js';

export const HomeView = React.memo(({ server, onNavigate, onOpenFeedback, counts, recommendation, nextConfirmed, currentUser, members = [], onLogin, onLogout, onAdminAccess }) => {
    const [showAllMembers, setShowAllMembers] = useState(false);
    const visibleMembers = showAllMembers ? members : members.slice(0, 5);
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
            id: 'chat',
            title: '팀 실시간 채팅',
            icon: 'message-circle',
            badge: counts.messages > 0 ? `대화 ${counts.messages}개` : '바로 대화'
        },
        {
            id: 'feedback',
            title: '사용자 의견함',
            icon: 'message-square-plus',
            badge: '의견 보내기'
        }
    ];

    return (
        <section className="max-w-[1024px] mx-auto px-4 sm:px-6 py-6 sm:py-12 animate-fade-in">
            {/* Apple.com/kr 스타일 심플 센터 헤드라인 + 미니멀 참여자 스트립 */}
            <div className="text-center mb-6 sm:mb-9">
                <h1 className="text-3xl sm:text-5xl font-semibold text-[#1D1D1F] tracking-[-0.03em] leading-tight">
                    {server ? server.name : 'SYNC ON'}
                </h1>
                {members.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 max-w-lg mx-auto" aria-label="서버 참여자">
                        {visibleMembers.map(m => (
                            <span
                                key={m.name}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                                    m.isMe
                                        ? 'bg-[#6EE7B7]/25 border-[#10B981]/30 text-[#052E1E] font-semibold'
                                        : 'bg-white/80 border-black/[0.05] text-[#6E6E73]'
                                }`}
                            >
                                <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: m.isOnline ? '#10B981' : m.color }}
                                    aria-hidden="true"
                                ></span>
                                <span className="truncate max-w-[76px]">{m.name}</span>
                            </span>
                        ))}
                        {members.length > 5 && (
                            <button
                                type="button"
                                onClick={() => setShowAllMembers(p => !p)}
                                className="text-[11px] text-[#86868B] hover:text-[#1D1D1F] px-1.5 py-0.5 transition-colors"
                            >
                                {showAllMembers ? '접기' : `+${members.length - 5}명`}
                            </button>
                        )}
                    </div>
                )}
            </div>

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} onAdminAccess={onAdminAccess} />

            {/* Apple Bento 그리드 */}
            <div aria-label="주요 메뉴" className="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4">
                <a
                    href={helpers.buildServerPath(server, 'schedule')}
                    onClick={e => {
                        if (!helpers.isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onNavigate('schedule');
                    }}
                    className="group text-left apple-bento-card rounded-[24px] sm:rounded-[26px] p-5 sm:p-8 flex flex-col justify-between min-h-[136px] sm:min-h-[176px] col-span-2 lg:col-span-12 no-underline"
                >
                    <div className="flex items-start justify-between gap-3 mb-6 sm:mb-8">
                        <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#6EE7B7]/35 group-hover:bg-[#6EE7B7] text-[#052E1E] rounded-2xl flex items-center justify-center transition-colors">
                            <Icon name="calendar-days" className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full tabular-nums bg-[#F5F5F7] text-[#6E6E73]">
                            {isScheduleHighlighted && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                            )}
                            <span>{scheduleBadge}</span>
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xl sm:text-3xl font-semibold text-[#1D1D1F] tracking-[-0.025em]">합주 일정 · 조율</h2>
                        <span className="w-8 h-8 rounded-full bg-[#F5F5F7] group-hover:bg-[#6EE7B7] text-[#6E6E73] group-hover:text-[#052E1E] flex items-center justify-center transition-all shrink-0">
                            <Icon name="arrow-right" className="w-4 h-4" />
                        </span>
                    </div>
                </a>

                {secondaryBlocks.map(block => {
                    const cardInner = (
                        <>
                            <div className="flex items-start justify-between gap-2 mb-4 sm:mb-6">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 bg-[#F5F5F7] group-hover:bg-[#6EE7B7] text-[#1D1D1F] group-hover:text-[#052E1E] rounded-xl flex items-center justify-center transition-colors">
                                    <Icon name={block.icon} className="w-4 h-4 sm:w-5 sm:h-5" />
                                </div>
                                <span className="text-[11px] sm:text-xs font-medium text-[#6E6E73] bg-[#F5F5F7] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full tabular-nums">
                                    {block.badge}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-1.5">
                                <h2 className="text-sm sm:text-lg font-semibold text-[#1D1D1F] tracking-tight truncate">{block.title}</h2>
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
                                className="group text-left apple-bento-card rounded-[22px] sm:rounded-[24px] p-4 sm:p-6 flex flex-col justify-between min-h-[112px] sm:min-h-[148px] lg:col-span-3"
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
                            className="group text-left apple-bento-card rounded-[22px] sm:rounded-[24px] p-4 sm:p-6 flex flex-col justify-between min-h-[112px] sm:min-h-[148px] lg:col-span-3 no-underline"
                        >
                            {cardInner}
                        </a>
                    );
                })}
            </div>
        </section>
    );
});
