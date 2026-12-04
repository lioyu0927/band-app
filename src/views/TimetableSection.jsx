import React, { useState, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { CALENDAR_DAYS, STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const TimetableSection = React.memo(({ reservations, recommendation, currentUser, selectedDate: controlledDate, onSelectDate, onAddReservationForDate, onEditReservation, onDeleteReservation }) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [internalDate, setInternalDate] = useState(todayKey);
    const selectedDate = controlledDate || internalDate;
    const setSelectedDate = (dk) => {
        setInternalDate(dk);
        if (onSelectDate) onSelectDate(dk);
    };

    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    const reservationsByDate = useMemo(() => {
        const map = {};
        (reservations || []).forEach(res => {
            if (!res.date) return;
            if (!map[res.date]) map[res.date] = [];
            map[res.date].push(res);
        });
        return map;
    }, [reservations]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    const jumpToDate = (dateKey) => {
        if (!helpers.isDateKey(dateKey)) return;
        const [y, m] = dateKey.split('-').map(Number);
        setViewDate({ year: y, month: m - 1 });
        setSelectedDate(dateKey);
    };

    const selectedList = reservationsByDate[selectedDate] || [];
    const selectedRecInfo = recommendation?.dateStats?.[selectedDate];
    const isSelectedTopRec = Boolean(recommendation?.topDates?.includes(selectedDate));

    return (
        <div className="space-y-4">
            {recommendation && recommendation.topDates.length > 0 && (
                <div className="apple-glass border-[#6EE7B7]/35 rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
                    <div className="flex items-start sm:items-center space-x-2.5">
                        <Icon name="sparkles" className="w-4 h-4 text-[#6EE7B7] shrink-0 mt-0.5 sm:mt-0" />
                        <div className="text-xs sm:text-sm font-medium text-[#F5F5F7]">
                            <span className="text-[#6EE7B7] font-medium">일정 조율 추천 날짜</span> <span className="text-[#A1A1A6] tabular-nums">(최다 {recommendation.maxCount}명 가능)</span>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {recommendation.topDates.map(dk => (
                            <button
                                key={dk}
                                type="button"
                                onClick={() => jumpToDate(dk)}
                                className="touch-target px-3.5 py-1.5 rounded-full bg-[#6EE7B7]/16 hover:bg-[#6EE7B7]/28 border border-[#6EE7B7]/40 text-[#F5F5F7] text-xs font-medium tabular-nums transition-all"
                            >
                                ★ {helpers.formatKoreanDate(dk)}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className={STYLES.card}>
                <div className="p-3.5 sm:p-5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                        <button onClick={() => moveMonth(-1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="이전 달">
                            <Icon name="chevron-left" className="w-4 h-4" />
                        </button>
                        <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] min-w-[120px] text-center tabular-nums tracking-tight">
                            {viewDate.year}년 {viewDate.month + 1}월
                        </h3>
                        <button onClick={() => moveMonth(1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="다음 달">
                            <Icon name="chevron-right" className="w-4 h-4" />
                        </button>
                        <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-colors">
                            오늘
                        </button>
                    </div>
                    <span className="text-xs text-[#7A7A80] hidden sm:inline tabular-nums">선택: {helpers.formatKoreanDate(selectedDate)}</span>
                </div>

                <div className="p-3 sm:p-5">
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
                        {CALENDAR_DAYS.map((d, i) => (
                            <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-[#FF453A]/85' : 'text-[#A1A1A6]'}`}>
                                {d}
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                        {cells.map((cell, idx) => {
                            if (!cell) return <div key={`empty-${idx}`} className="min-h-[72px] sm:min-h-[96px] rounded-2xl bg-white/[0.015]"></div>;
                            const dayRes = reservationsByDate[cell.dateKey] || [];
                            const isToday = cell.dateKey === todayKey;
                            const isSelected = cell.dateKey === selectedDate;
                            const isTopRec = Boolean(recommendation?.topDates?.includes(cell.dateKey));
                            const recCount = recommendation?.dateStats?.[cell.dateKey]?.count || 0;

                            return (
                                <button
                                    key={cell.dateKey}
                                    type="button"
                                    onClick={() => setSelectedDate(cell.dateKey)}
                                    onDoubleClick={() => onAddReservationForDate(cell.dateKey)}
                                    aria-label={`${helpers.formatKoreanDate(cell.dateKey)}, 일정 ${dayRes.length}건${isTopRec ? `, 추천 날짜 ${recCount}명 가능` : ''}`}
                                    aria-pressed={isSelected}
                                    className={`min-h-[72px] sm:min-h-[96px] p-1 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all touch-manipulation relative overflow-hidden ${
                                        isTopRec
                                            ? (isSelected ? 'bg-[#6EE7B7]/20 border-[#6EE7B7] ring-2 ring-[#6EE7B7]/40 shadow-lg shadow-[#6EE7B7]/15' : 'bg-[#6EE7B7]/10 border-[#6EE7B7]/55 hover:bg-[#6EE7B7]/18')
                                            : (isSelected ? 'bg-white/[0.12] border-[#6EE7B7]/60 shadow-md' : 'bg-white/[0.03] border-white/[0.07] hover:border-white/[0.18] hover:bg-white/[0.06]')
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-0.5 sm:gap-1 w-full min-w-0">
                                        <span className={`text-[11px] sm:text-xs font-medium tabular-nums w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                            isToday ? 'bg-[#6EE7B7] text-[#042117] font-semibold' : isTopRec ? 'text-[#6EE7B7]' : 'text-[#F5F5F7]'
                                        }`}>
                                            {cell.day}
                                        </span>
                                        {isTopRec && (
                                            <span className="text-[9px] sm:text-[11px] font-semibold bg-[#6EE7B7] text-[#042117] px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0" aria-label="추천 날짜">
                                                <span className="sm:hidden">★</span>
                                                <span className="hidden sm:inline">추천</span>
                                            </span>
                                        )}
                                    </div>
                                    <div className="space-y-1 mt-1 w-full overflow-hidden">
                                        {dayRes.slice(0, 2).map(r => (
                                            <div key={r.id} style={{ backgroundColor: security.sanitizeHexColor(r.color) }} className="text-[10px] sm:text-[11px] font-medium text-white px-1 sm:px-1.5 py-0.5 rounded-md truncate tabular-nums">
                                                {r.time && <span className="hidden sm:inline">{r.time.split('~')[0].trim()} </span>}{r.title}
                                            </div>
                                        ))}
                                        {dayRes.length > 2 && (
                                            <div className="text-[11px] font-medium text-[#A1A1A6] pl-1 tabular-nums">+{dayRes.length - 2}건</div>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className={`${STYLES.card} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-base sm:text-lg font-medium text-[#F5F5F7] tabular-nums tracking-tight">{helpers.formatKoreanDate(selectedDate)}</h4>
                            {isSelectedTopRec && selectedRecInfo && (
                                <span className="text-xs font-semibold bg-[#6EE7B7] text-[#042117] px-2.5 py-0.5 rounded-full tabular-nums">
                                    ★ 추천 ({selectedRecInfo.count}명 가능)
                                </span>
                            )}
                        </div>
                        {selectedRecInfo && (
                            <p className="text-xs sm:text-sm text-[#6EE7B7]/90 font-medium mt-1">
                                일정 조율 가능 멤버: {selectedRecInfo.teams.map(t => `${t.teamName}(${t.members.join(', ')})`).join(' · ')}
                            </p>
                        )}
                    </div>
                    <button
                        onClick={() => onAddReservationForDate(selectedDate)}
                        className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}
                    >
                        + 이 날짜에 일정 적기
                    </button>
                </div>

                {selectedList.length === 0 ? (
                    <div className="py-8 text-center rounded-2xl bg-white/[0.025] border border-dashed border-white/[0.1]">
                        <p className="text-sm font-medium text-[#A1A1A6]">이 날짜에 등록된 합주 일정이 없습니다.</p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {selectedList.map(res => {
                            const canManage = security.isOwner(res.createdBy || res.name, currentUser);
                            return (
                                <div key={res.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-4 rounded-2xl apple-surface-2">
                                    <div className="flex items-center space-x-3.5 min-w-0">
                                        <div className="w-2.5 h-10 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></div>
                                        <div className="min-w-0">
                                            <div className="text-sm font-medium text-[#F5F5F7] truncate">{res.title}</div>
                                            <div className="text-xs font-normal text-[#A1A1A6] mt-0.5 tabular-nums">
                                                {res.time ? `${res.time} · ` : ''}예약자 {res.name}
                                            </div>
                                        </div>
                                    </div>
                                    {canManage ? (
                                        <div className="flex items-center space-x-1 shrink-0">
                                            <button
                                                onClick={() => onEditReservation(res)}
                                                className="touch-target flex items-center space-x-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors"
                                            >
                                                <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                <span>수정</span>
                                            </button>
                                            <button
                                                onClick={() => onDeleteReservation(res.id)}
                                                className="touch-target flex items-center space-x-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors"
                                            >
                                                <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                <span>삭제</span>
                                            </button>
                                        </div>
                                    ) : (
                                        <span className="text-[11px] text-[#7A7A80] px-2.5 py-1 rounded-full bg-white/[0.04] shrink-0">
                                            작성자 전용 편집
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
});
