import React from 'react';
import { Icon } from '../components/Icon.jsx';
import { GuestLoginCard } from './GuestLoginCard.jsx';
import { helpers } from '../utils/helpers.js';

export const HomeView = React.memo(({ server, realtimeConnected, onExitServer, onNavigate, onOpenHelp, counts, recommendation, currentUser, onLogin, onLogout, onAdminAccess }) => {
    const topRecLabel = recommendation && recommendation.topDates.length > 0
        ? `추천 ${helpers.formatKoreanDate(recommendation.topDates[0])}`
        : `예약 ${counts.reservations}건`;

    const featuredBlocks = [
        {
            id: 'timeline',
            title: '합주실 예약 캘린더',
            desc: '월간 캘린더에서 합주 일정을 기록·수정하고, 시간 겹침 경고와 일정 조율 추천 날짜를 바로 확인합니다.',
            icon: 'calendar-days',
            badge: topRecLabel,
            highlight: Boolean(recommendation && recommendation.topDates.length > 0)
        },
        {
            id: 'coordinate',
            title: '합주 일정 조율',
            desc: '팀원들과 캘린더에서 가능한 날짜를 체크해 가장 많은 인원이 모이는 최적의 합주일을 찾습니다.',
            icon: 'layout-grid',
            badge: `팀 ${counts.coordinations}개`,
            highlight: false
        }
    ];

    const secondaryBlocks = [
        {
            id: 'songs',
            title: '곡 선정 도우미',
            desc: '하고 싶은 곡을 검색해 올리고, 눌러서 바로 들으며 좋아요로 투표하세요.',
            icon: 'music',
            badge: `추천곡 ${counts.songs}곡`
        },
        {
            id: 'notices',
            title: '아지트 소식통',
            desc: '합주실 공지사항과 장비 주의사항을 확인하고 댓글을 남깁니다.',
            icon: 'megaphone',
            badge: `소식 ${counts.notices}개`
        },
        {
            id: 'chat_list',
            title: '메시지',
            desc: '커뮤니티 채널에 참여해 밴드 멤버들과 실시간으로 소통하세요.',
            icon: 'message-circle',
            badge: `참여 ${counts.joinedRooms}개`
        },
        {
            id: 'help',
            title: '사용 가이드',
            desc: '핵심 기능을 10초 만에 빠르게 살펴봅니다.',
            icon: 'help-circle',
            badge: '도움말'
        }
    ];

    return (
        <section className="min-h-screen flex flex-col justify-center max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-16 animate-fade-in">
            <h1 className="sr-only">{server ? `${server.name} 합주실 대시보드` : '합주실 대시보드'}</h1>

            {server && (
                <div className="mb-4 apple-glass rounded-2xl px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5 min-w-0">
                        <span className={`w-2 h-2 rounded-full bg-[#30D158] shrink-0 ${realtimeConnected ? 'animate-pulse' : ''}`} aria-hidden="true"></span>
                        <span className="text-sm font-medium text-[#F5F5F7] truncate">{server.name}</span>
                        {realtimeConnected && (
                            <span className="text-[11px] font-medium text-[#30D158] bg-[#30D158]/12 border border-[#30D158]/25 px-2 py-0.5 rounded-full hidden sm:inline">
                                실시간
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onExitServer}
                        className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0"
                    >
                        <Icon name="log-out" className="w-3.5 h-3.5" />
                        <span>서버 목록</span>
                    </button>
                </div>
            )}

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} onAdminAccess={onAdminAccess} />

            <div aria-label="주요 메뉴" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
                {featuredBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-6 sm:p-8 flex flex-col justify-between min-h-[190px] sm:min-h-[215px] lg:col-span-6"
                    >
                        <div className="flex items-start justify-between gap-3 mb-6">
                            <div className="p-3.5 bg-white/[0.08] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.1] transition-colors">
                                <Icon name={block.icon} className="w-6 h-6" />
                            </div>
                            <span className={`text-xs font-medium px-3 py-1 rounded-full tabular-nums ${block.highlight ? 'bg-[#30D158]/18 text-[#30D158] border border-[#30D158]/35' : 'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.1]'}`}>
                                {block.highlight ? `★ ${block.badge}` : block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <h2 className="text-xl sm:text-2xl font-semibold text-[#F5F5F7] tracking-tight">{block.title}</h2>
                                <Icon name="arrow-right" className="w-5 h-5 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-sm text-[#A1A1A6] font-normal leading-relaxed">{block.desc}</p>
                        </div>
                    </button>
                ))}

                {secondaryBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => block.id === 'help' ? onOpenHelp() : onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between min-h-[168px] lg:col-span-3"
                    >
                        <div className="flex items-start justify-between gap-2 mb-5">
                            <div className="p-3 bg-white/[0.07] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.09] transition-colors">
                                <Icon name={block.icon} className="w-5 h-5" />
                            </div>
                            <span className="text-xs font-medium text-[#A1A1A6] bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 rounded-full tabular-nums">
                                {block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <h2 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tracking-tight">{block.title}</h2>
                                <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal leading-relaxed">{block.desc}</p>
                        </div>
                    </button>
                ))}
            </div>
        </section>
    );
});
