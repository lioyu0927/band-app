import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ServerAvatar } from '../components/ServerAvatar.jsx';
import { GuestLoginCard } from './GuestLoginCard.jsx';
import { helpers } from '../utils/helpers.js';

export const HomeView = React.memo(({
    server,
    onNavigate,
    onOpenFeedback,
    onOpenServerSettings,
    onOpenShareModal,
    onQuickCopyLink,
    counts,
    recommendation,
    nextConfirmed,
    currentUser,
    members = [],
    onLogin,
    onAdminAccess
}) => {
    const [showAllMembers, setShowAllMembers] = useState(false);
    const [copiedQuick, setCopiedQuick] = useState(false);
    const visibleMembers = showAllMembers ? members : members.slice(0, 5);
    const isLocked = Boolean(server?.isLocked || server?.passcodeHash);
    const createdLabel = server?.createdAt
        ? new Date(server.createdAt).toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' })
        : '';

    const scheduleBadge = nextConfirmed
        ? `확정 · ${helpers.formatKoreanDate(nextConfirmed.date)}`
        : recommendation && recommendation.topDates.length > 0
            ? `추천 · ${helpers.formatKoreanDate(recommendation.topDates[0])}`
            : `확정 ${counts.reservations}건 · 참여 ${counts.participants || 0}명`;

    const isScheduleHighlighted = Boolean(nextConfirmed || (recommendation && recommendation.topDates.length > 0));

    const handleQuickCopy = async () => {
        if (onQuickCopyLink) {
            await onQuickCopyLink();
        }
        setCopiedQuick(true);
        setTimeout(() => setCopiedQuick(false), 1600);
    };

    const handleCardMove = (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
    };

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
            badge: counts.unreadNotice > 0 ? `새 소식 ${counts.unreadNotice}개` : `${counts.notices}개`,
            hasUnread: counts.unreadNotice > 0
        },
        {
            id: 'chat',
            title: '팀 실시간 채팅',
            icon: 'message-circle',
            badge: counts.unreadChat > 0 ? `새 대화 ${counts.unreadChat}개` : (counts.messages > 0 ? `대화 ${counts.messages}개` : '바로 대화'),
            hasUnread: counts.unreadChat > 0
        },
        {
            id: 'feedback',
            title: '사용자 의견함',
            icon: 'message-square-plus',
            badge: '의견 보내기'
        }
    ];

    return (
        <section className="max-w-[1024px] mx-auto px-4 sm:px-6 py-5 sm:py-10 animate-fade-in">
            {/* 좌측 정렬 서버 프로필 헤더 (사진 먼저 + 왼쪽에 딱 붙은 서버명과 기타 정보) */}
            <div className="flex items-start gap-3.5 sm:gap-5 mb-5 sm:mb-7 text-left">
                <ServerAvatar
                    server={server}
                    size="xl"
                    editable={Boolean(onOpenServerSettings)}
                    onClick={onOpenServerSettings}
                />

                <div className="min-w-0 flex-1 flex flex-col items-start text-left">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 w-full">
                        <h1 className="text-2xl sm:text-4xl font-bold text-[#1D1D1F] tracking-[-0.03em] leading-tight truncate max-w-full">
                            {server ? server.name : 'SYNC ON'}
                        </h1>
                        {isLocked && (
                            <span
                                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-black/[0.06] text-[11px] font-medium text-[#6E6E73] shrink-0"
                                title="비밀번호 보호 서버"
                            >
                                <Icon name="lock" className="w-3 h-3" />
                                <span>잠금</span>
                            </span>
                        )}
                    </div>

                    {server?.description ? (
                        <p className="text-xs sm:text-sm text-[#6E6E73] mt-1 leading-relaxed break-words">
                            {server.description}
                        </p>
                    ) : onOpenServerSettings ? (
                        <button
                            type="button"
                            onClick={onOpenServerSettings}
                            className="text-xs text-[#86868B] hover:text-[#047857] mt-1 transition-colors text-left"
                        >
                            + 서버 사진과 한 줄 소개를 설정해 보세요
                        </button>
                    ) : null}

                    {/* 메타 정보 (코드 · 개설일 · 멤버/일정/곡 수) */}
                    <div className="mt-2 flex flex-wrap items-center justify-start gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#86868B] tabular-nums">
                        {server?.code && <span className="font-mono font-medium text-[#6E6E73]">#{server.code}</span>}
                        {createdLabel && (
                            <>
                                <span aria-hidden="true">·</span>
                                <span>{createdLabel} 개설</span>
                            </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>멤버 {members.length}명</span>
                        <span aria-hidden="true">·</span>
                        <span>합주 {counts.reservations}건</span>
                        <span aria-hidden="true">·</span>
                        <span>추천곡 {counts.songs}곡</span>
                    </div>

                    {/* 액션 버튼 줄 (링크 공유 · 복사 · 프로필 설정) */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-start gap-1.5">
                        {onOpenShareModal && (
                            <button
                                type="button"
                                onClick={onOpenShareModal}
                                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[11px] font-semibold transition-all active:scale-95"
                            >
                                <Icon name="share-2" className="w-3 h-3" />
                                <span>링크 공유</span>
                            </button>
                        )}
                        {onQuickCopyLink && (
                            <button
                                type="button"
                                onClick={handleQuickCopy}
                                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all active:scale-95 ${
                                    copiedQuick
                                        ? 'bg-[#052E1E] text-[#6EE7B7] animate-copy-pop'
                                        : 'bg-white border border-black/[0.08] text-[#6E6E73] hover:text-[#1D1D1F]'
                                }`}
                            >
                                <Icon name={copiedQuick ? 'check' : 'link-2'} className="w-3 h-3" />
                                <span>{copiedQuick ? '복사됨' : '주소 복사'}</span>
                            </button>
                        )}
                        {onOpenServerSettings && (
                            <button
                                type="button"
                                onClick={onOpenServerSettings}
                                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-white border border-black/[0.08] text-[#6E6E73] hover:text-[#1D1D1F] text-[11px] font-medium transition-all active:scale-95"
                            >
                                <Icon name="camera" className="w-3 h-3" />
                                <span>프로필 설정</span>
                            </button>
                        )}
                    </div>

                    {/* 참여자 스트립 (좌측 정렬) */}
                    {members.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-start gap-x-2.5 gap-y-1 text-xs text-[#6E6E73]" aria-label="서버 참여자">
                            {visibleMembers.map(m => (
                                <span key={m.name} className="inline-flex items-center gap-1">
                                    <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ backgroundColor: m.isOnline ? '#10B981' : m.color }}
                                        aria-hidden="true"
                                    ></span>
                                    <span className={`truncate max-w-[84px] ${m.isMe ? 'font-semibold text-[#1D1D1F]' : ''}`}>
                                        {m.name}
                                    </span>
                                </span>
                            ))}
                            {members.length > 5 && (
                                <button
                                    type="button"
                                    onClick={() => setShowAllMembers(p => !p)}
                                    className="text-xs text-[#86868B] hover:text-[#1D1D1F] transition-colors"
                                >
                                    {showAllMembers ? '접기' : `+${members.length - 5}명`}
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onAdminAccess={onAdminAccess} />

            {/* Apple Bento 그리드 */}
            <div aria-label="주요 메뉴" className="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4">
                <a
                    href={helpers.buildServerPath(server, 'schedule')}
                    style={{ '--stagger': 0 }}
                    onMouseMove={handleCardMove}
                    onClick={e => {
                        if (!helpers.isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onNavigate('schedule');
                    }}
                    className="group text-left apple-bento-card interactive-card stagger-item rounded-2xl p-5 sm:p-8 flex flex-col justify-between min-h-[136px] sm:min-h-[176px] col-span-2 lg:col-span-12 no-underline"
                >
                    <div className="flex items-start justify-between gap-3 mb-6 sm:mb-8">
                        <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#6EE7B7]/35 group-hover:bg-[#6EE7B7] text-[#052E1E] rounded-xl flex items-center justify-center transition-colors">
                            <Icon name="calendar-days" className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] tabular-nums">
                            {isScheduleHighlighted && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                            )}
                            <span>{scheduleBadge}</span>
                        </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xl sm:text-3xl font-semibold text-[#1D1D1F] tracking-[-0.025em]">합주 일정 · 조율</h2>
                        <Icon name="arrow-right" className="w-4 h-4 text-[#86868B] group-hover:text-[#047857] group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                </a>

                {secondaryBlocks.map((block, idx) => {
                    const cardInner = (
                        <>
                            <div className="flex items-start justify-between gap-2 mb-4 sm:mb-6">
                                <div className="w-9 h-9 sm:w-10 sm:h-10 bg-[#F5F5F7] group-hover:bg-[#6EE7B7] text-[#1D1D1F] group-hover:text-[#052E1E] rounded-xl flex items-center justify-center transition-colors">
                                    <Icon name={block.icon} className="w-4 h-4 sm:w-5 sm:h-5" />
                                </div>
                                <span className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${block.hasUnread ? 'text-[#047857] font-semibold' : 'text-[#86868B]'}`}>
                                    {block.hasUnread && <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>}
                                    <span>{block.badge}</span>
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
                                style={{ '--stagger': idx + 1 }}
                                onMouseMove={handleCardMove}
                                onClick={onOpenFeedback}
                                className="group text-left apple-bento-card interactive-card stagger-item rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-h-[112px] sm:min-h-[148px] lg:col-span-3"
                            >
                                {cardInner}
                            </button>
                        );
                    }

                    return (
                        <a
                            key={block.id}
                            href={helpers.buildServerPath(server, block.id)}
                            style={{ '--stagger': idx + 1 }}
                            onMouseMove={handleCardMove}
                            onClick={e => {
                                if (!helpers.isPlainLeftClick(e)) return;
                                e.preventDefault();
                                onNavigate(block.id);
                            }}
                            className="group text-left apple-bento-card interactive-card stagger-item rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-h-[112px] sm:min-h-[148px] lg:col-span-3 no-underline"
                        >
                            {cardInner}
                        </a>
                    );
                })}
            </div>
        </section>
    );
});
