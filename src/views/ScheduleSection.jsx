import React, { useState, useEffect, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { CALENDAR_DAYS, TIME_PRESETS, STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const ScheduleSection = React.memo(({
    reservations,
    coordinations,
    newestGroupId,
    currentUser,
    selectedDate: controlledDate,
    onSelectDate,
    onConfirmReservation,
    onEditReservation,
    onDeleteReservation,
    onAddGroup,
    onDeleteGroup,
    onAddMember,
    onDeleteMember,
    onEnsureSelfInGroup,
    onToggleSlot,
    onSetMemberTime,
    onRequireAuth
}) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [activeGroupId, setActiveGroupId] = useState(() => coordinations[0]?.id || null);
    const [isCheckMode, setIsCheckMode] = useState(false);
    const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState(null);
    const [showPastConfirmed, setShowPastConfirmed] = useState(false);
    const [showCustomInput, setShowCustomInput] = useState(false);
    const [customTimeDraft, setCustomTimeDraft] = useState('');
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

    const activeGroup = useMemo(
        () => coordinations.find(g => g.id === activeGroupId) || null,
        [coordinations, activeGroupId]
    );

    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    useEffect(() => {
        if (newestGroupId && coordinations.some(g => g.id === newestGroupId)) {
            setActiveGroupId(newestGroupId);
        }
    }, [newestGroupId, coordinations]);

    useEffect(() => {
        if (!activeGroupId && coordinations.length > 0) {
            setActiveGroupId(coordinations[0].id);
        } else if (activeGroupId && !coordinations.some(g => g.id === activeGroupId)) {
            setActiveGroupId(coordinations[0]?.id || null);
            setIsCheckMode(false);
        }
    }, [coordinations, activeGroupId]);

    useEffect(() => {
        if (!currentUser && isCheckMode) setIsCheckMode(false);
    }, [currentUser, isCheckMode]);

    useEffect(() => {
        if (!confirmDeleteGroupId) return;
        const t = setTimeout(() => setConfirmDeleteGroupId(null), 4000);
        return () => clearTimeout(t);
    }, [confirmDeleteGroupId]);

    // 전체 확정 합주 일정 (서버 전체 공유)
    const reservationsByDate = useMemo(() => {
        const map = {};
        (reservations || []).forEach(res => {
            if (!res.date) return;
            if (!map[res.date]) map[res.date] = [];
            map[res.date].push(res);
        });
        return map;
    }, [reservations]);

    const { upcomingConfirmed, pastConfirmed } = useMemo(() => {
        const sorted = [...(reservations || [])].sort((a, b) => {
            if (a.date !== b.date) return String(a.date).localeCompare(String(b.date));
            return String(a.time || '').localeCompare(String(b.time || ''));
        });
        return {
            upcomingConfirmed: sorted.filter(r => r.date >= todayKey),
            pastConfirmed: sorted.filter(r => r.date < todayKey).reverse()
        };
    }, [reservations, todayKey]);

    // 선택된 팀의 최다 가능 날짜
    const groupTopInfo = useMemo(() => {
        if (!activeGroup) return { maxCount: 0, topDates: [] };
        let max = 0;
        const counts = {};
        Object.entries(activeGroup.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members) && members.length > 0) {
                counts[k] = members.length;
                if (members.length > max) max = members.length;
            }
        });
        const topDates = max > 0 ? Object.keys(counts).filter(k => counts[k] === max).sort() : [];
        return { maxCount: max, topDates };
    }, [activeGroup]);

    const selectedDateConfirmed = reservationsByDate[selectedDate] || [];
    const selectedDateMembers = useMemo(
        () => (activeGroup && Array.isArray(activeGroup.slots?.[selectedDate]) ? activeGroup.slots[selectedDate] : []),
        [activeGroup, selectedDate]
    );
    const isSelfCheckedOnSelected = Boolean(currentUser?.name && selectedDateMembers.includes(currentUser.name));
    const selfTimePref = useMemo(() => {
        if (!activeGroup || !currentUser?.name || !isSelfCheckedOnSelected) return { presets: ['all'], custom: '' };
        return helpers.getMemberTimePref(activeGroup.slots, selectedDate, currentUser.name);
    }, [activeGroup, currentUser, isSelfCheckedOnSelected, selectedDate]);

    const dateTimeSummary = useMemo(() => {
        if (!activeGroup) return { bestLabel: '', bestCount: 0, suggestedTime: '19:00 ~ 21:00' };
        return helpers.summarizeDateTimes(activeGroup.slots, selectedDate);
    }, [activeGroup, selectedDate]);

    // 선택한 날짜가 바뀌면 직접 입력 드래프트 동기화
    useEffect(() => {
        setCustomTimeDraft(selfTimePref.custom || '');
        setShowCustomInput(Boolean(selfTimePref.custom));
    }, [selectedDate, activeGroupId, selfTimePref.custom]);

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

    const handleEnableCheckMode = () => {
        if (!activeGroup) {
            onAddGroup();
            return;
        }
        if (isCheckMode) {
            setIsCheckMode(false);
            return;
        }
        onRequireAuth('가능 날짜 체크', (user) => {
            onEnsureSelfInGroup(activeGroup.id, user.name);
            setIsCheckMode(true);
        });
    };

    const handleCalendarCellClick = (dateKey) => {
        setSelectedDate(dateKey);
        if (isCheckMode && activeGroup && currentUser?.name) {
            const membersAtDate = Array.isArray(activeGroup.slots?.[dateKey]) ? activeGroup.slots[dateKey] : [];
            const already = membersAtDate.includes(currentUser.name);
            onToggleSlot(activeGroup.id, dateKey, already ? 'remove' : 'add');
        }
    };

    const handleTogglePresetChip = (presetId) => {
        if (!activeGroup || !currentUser?.name) return;
        if (presetId === 'all') {
            setShowCustomInput(false);
            setCustomTimeDraft('');
            onSetMemberTime(activeGroup.id, selectedDate, { presets: ['all'], custom: '' });
            return;
        }
        const currPresets = (selfTimePref.presets || []).filter(p => p !== 'all');
        const nextPresets = currPresets.includes(presetId)
            ? currPresets.filter(p => p !== presetId)
            : [...currPresets, presetId];
        const custom = selfTimePref.custom || '';
        if (nextPresets.length === 0 && !custom) {
            onSetMemberTime(activeGroup.id, selectedDate, { presets: ['all'], custom: '' });
        } else {
            onSetMemberTime(activeGroup.id, selectedDate, { presets: nextPresets, custom });
        }
    };

    const handleApplyCustomTime = () => {
        if (!activeGroup || !currentUser?.name) return;
        const clean = security.clampText(customTimeDraft.trim(), 30);
        const currPresets = (selfTimePref.presets || []).filter(p => p !== 'all');
        if (!clean && currPresets.length === 0) {
            onSetMemberTime(activeGroup.id, selectedDate, { presets: ['all'], custom: '' });
            setShowCustomInput(false);
            return;
        }
        onSetMemberTime(activeGroup.id, selectedDate, { presets: currPresets, custom: clean });
    };

    const handleOpenConfirmForSelected = () => {
        onConfirmReservation({
            date: selectedDate,
            time: dateTimeSummary.suggestedTime || '19:00 ~ 21:00',
            title: activeGroup ? `${activeGroup.name} 합주` : ''
        });
    };

    const isActiveGroupCreator = Boolean(activeGroup && security.isOwner(activeGroup.createdBy, currentUser));
    const memberColorMap = useMemo(() => {
        const map = {};
        (activeGroup?.members || []).forEach(m => { map[m.name] = m.color; });
        return map;
    }, [activeGroup]);

    return (
        <section className="max-w-7xl mx-auto px-4 md:px-8 py-4 md:py-7 animate-fade-in space-y-4">
            <SectionHeader
                title="합주 일정 · 조율"
                icon="calendar-days"
                action={
                    <button
                        type="button"
                        onClick={handleOpenConfirmForSelected}
                        className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}
                    >
                        <Icon name="plus-circle" className="w-4 h-4" />
                        <span>합주 확정</span>
                    </button>
                }
            />

            {/* 1. 상단 고정: 확정된 다가오는 합주 일정 */}
            {(upcomingConfirmed.length > 0 || pastConfirmed.length > 0) && (
                <div className="apple-glass rounded-2xl p-3.5 sm:p-4 border-[#6EE7B7]/25 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                            <span className="w-2 h-2 rounded-full bg-[#6EE7B7] shrink-0" aria-hidden="true"></span>
                            <h3 className="text-xs sm:text-sm font-semibold text-[#F5F5F7]">
                                확정된 합주 일정 ({upcomingConfirmed.length}건)
                            </h3>
                        </div>
                        {pastConfirmed.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setShowPastConfirmed(p => !p)}
                                className="text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                            >
                                {showPastConfirmed ? '지난 합주 접기' : `지난 합주 ${pastConfirmed.length}건 보기`}
                            </button>
                        )}
                    </div>

                    {upcomingConfirmed.length === 0 ? (
                        <p className="text-xs text-[#7A7A80]">다가오는 확정 합주 일정이 없습니다. 달력에서 날짜를 골라 확정해 보세요.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {upcomingConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className={`px-3.5 py-2 rounded-xl border text-left flex items-center space-x-2.5 transition-all ${
                                        selectedDate === res.date
                                            ? 'bg-[#6EE7B7]/16 border-[#6EE7B7]/55 text-[#F5F5F7]'
                                            : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.09] text-[#F5F5F7]'
                                    }`}
                                >
                                    <span className="w-2 h-6 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></span>
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-[#6EE7B7] tabular-nums">
                                            {helpers.formatKoreanDate(res.date)}{res.time ? ` · ${res.time}` : ''}
                                        </div>
                                        <div className="text-xs text-[#F5F5F7] truncate max-w-[200px]">{res.title}</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}

                    {showPastConfirmed && pastConfirmed.length > 0 && (
                        <div className="pt-2 border-t border-white/[0.07] flex flex-wrap gap-2">
                            {pastConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className="px-3 py-1.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] tabular-nums transition-colors"
                                >
                                    {helpers.formatKoreanDate(res.date)} · {res.title}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* 2. 팀 선택 & 내 가능일 체크 모드 바 */}
            <div className="apple-glass rounded-2xl p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {coordinations.length === 0 ? (
                            <span className="text-xs sm:text-sm text-[#A1A1A6]">팀을 만들고 팀원들의 가능 날짜를 맞춰보세요</span>
                        ) : coordinations.map(g => {
                            const isActive = g.id === activeGroupId;
                            const canDeleteTeam = security.isOwner(g.createdBy, currentUser);
                            const confirming = confirmDeleteGroupId === g.id;
                            return (
                                <div key={g.id} className="inline-flex items-center">
                                    <button
                                        type="button"
                                        onClick={() => { setActiveGroupId(g.id); setConfirmDeleteGroupId(null); }}
                                        className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium border transition-all flex items-center space-x-1.5 ${
                                            isActive
                                                ? 'bg-[#6EE7B7]/16 border-[#6EE7B7]/55 text-[#F5F5F7]'
                                                : 'bg-white/[0.05] border-white/[0.1] text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.1]'
                                        }`}
                                    >
                                        <span className="truncate max-w-[140px]">{g.name}</span>
                                        <span className="text-[11px] opacity-75 tabular-nums">{g.members?.length || 0}명</span>
                                    </button>
                                    {isActive && canDeleteTeam && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!confirming) {
                                                    setConfirmDeleteGroupId(g.id);
                                                    return;
                                                }
                                                setConfirmDeleteGroupId(null);
                                                onDeleteGroup(g.id);
                                            }}
                                            aria-label={`${g.name} 팀 삭제`}
                                            className={`ml-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium transition-colors ${
                                                confirming ? 'bg-[#FF453A] text-white' : 'text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10'
                                            }`}
                                        >
                                            {confirming ? '정말 삭제' : '팀 삭제'}
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                        <button
                            type="button"
                            onClick={onAddGroup}
                            className="px-3.5 py-2 rounded-full text-xs font-medium bg-white/[0.07] hover:bg-white/[0.14] border border-dashed border-white/[0.2] text-[#F5F5F7] inline-flex items-center space-x-1 transition-colors"
                        >
                            <Icon name="plus" className="w-3.5 h-3.5 text-[#6EE7B7]" />
                            <span>{coordinations.length === 0 ? '첫 팀 만들기' : '새 팀'}</span>
                        </button>
                    </div>

                    {activeGroup && (
                        <div className="flex p-1 rounded-full bg-white/[0.06] border border-white/[0.1] shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsCheckMode(false)}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all flex items-center space-x-1.5 ${
                                    !isCheckMode ? 'bg-[#F5F5F7] text-black shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                                }`}
                            >
                                <Icon name="eye" className="w-3.5 h-3.5" />
                                <span>전체 현황</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleEnableCheckMode}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center space-x-1.5 ${
                                    isCheckMode ? 'bg-[#6EE7B7] text-[#042117] shadow-sm' : 'text-[#6EE7B7] hover:bg-[#6EE7B7]/12'
                                }`}
                            >
                                <Icon name="check" className="w-3.5 h-3.5" />
                                <span>내 가능일 체크</span>
                            </button>
                        </div>
                    )}
                </div>

                {activeGroup && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.07]">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-[#7A7A80] mr-1">멤버</span>
                            {(activeGroup.members || []).map(m => {
                                const isOwn = security.isOwner(m.name, currentUser);
                                const canRemove = isOwn || isActiveGroupCreator;
                                return (
                                    <span
                                        key={m.name}
                                        className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs border ${
                                            isOwn
                                                ? 'bg-[#6EE7B7]/12 border-[#6EE7B7]/35 text-[#F5F5F7]'
                                                : 'bg-white/[0.04] border-white/[0.08] text-[#A1A1A6]'
                                        }`}
                                    >
                                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(m.color) }}></span>
                                        <span>{m.name}{isOwn ? ' (나)' : ''}</span>
                                        {canRemove && (
                                            <button
                                                type="button"
                                                onClick={() => onDeleteMember(activeGroup.id, m.name)}
                                                aria-label={`${m.name} 멤버 삭제`}
                                                className="text-[#7A7A80] hover:text-[#FF453A] transition-colors ml-0.5"
                                            >
                                                <Icon name="x" className="w-3 h-3" />
                                            </button>
                                        )}
                                    </span>
                                );
                            })}
                            <button
                                type="button"
                                onClick={() => onAddMember(activeGroup.id)}
                                className="px-2.5 py-1 rounded-full text-xs text-[#A1A1A6] hover:text-[#F5F5F7] bg-white/[0.05] hover:bg-white/[0.1] transition-colors"
                            >
                                + 멤버 초대
                            </button>
                        </div>

                        {isCheckMode && currentUser && (
                            <span className="text-xs font-medium text-[#6EE7B7]">
                                달력 날짜를 톡톡 눌러 체크하세요 · 기본 종일 (시간 지정은 선택)
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* 3. 통합 월간 캘린더 + 선택한 날짜 상세 & 확정 패널 */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-8 space-y-3">
                    {activeGroup && groupTopInfo.topDates.length > 0 && (
                        <div className="apple-glass border-[#6EE7B7]/30 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center space-x-2 text-xs sm:text-sm">
                                <Icon name="sparkles" className="w-4 h-4 text-[#6EE7B7] shrink-0" />
                                <span className="text-[#6EE7B7] font-medium">최다 가능 날짜</span>
                                <span className="text-[#A1A1A6] tabular-nums">({groupTopInfo.maxCount}명)</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {groupTopInfo.topDates.map(dk => (
                                    <button
                                        key={dk}
                                        type="button"
                                        onClick={() => jumpToDate(dk)}
                                        className="px-3 py-1 rounded-full bg-[#6EE7B7]/16 hover:bg-[#6EE7B7]/28 border border-[#6EE7B7]/40 text-[#F5F5F7] text-xs font-medium tabular-nums transition-all"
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
                            <div className="flex items-center space-x-3 text-[11px] text-[#A1A1A6]">
                                <span className="inline-flex items-center space-x-1">
                                    <span className="w-2.5 h-2.5 rounded-sm bg-[#6EE7B7]/40 border border-[#6EE7B7]"></span>
                                    <span>가능 인원</span>
                                </span>
                                <span className="inline-flex items-center space-x-1">
                                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500"></span>
                                    <span>확정 합주</span>
                                </span>
                            </div>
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
                                    const membersAtDate = activeGroup && Array.isArray(activeGroup.slots?.[cell.dateKey]) ? activeGroup.slots[cell.dateKey] : [];
                                    const availCount = membersAtDate.length;
                                    const totalMembers = activeGroup?.members?.length || 1;
                                    const isToday = cell.dateKey === todayKey;
                                    const isSelected = cell.dateKey === selectedDate;
                                    const isTopVoted = !isCheckMode && groupTopInfo.topDates.includes(cell.dateKey);
                                    const isCheckedByMe = Boolean(currentUser?.name && membersAtDate.includes(currentUser.name));
                                    const myCellPref = isCheckedByMe && activeGroup
                                        ? helpers.formatMemberTimePref(helpers.getMemberTimePref(activeGroup.slots, cell.dateKey, currentUser.name))
                                        : '';

                                    const heatBg = !isCheckMode && availCount > 0
                                        ? `rgba(110, 231, 183, ${Math.min(0.32, 0.08 + (availCount / totalMembers) * 0.22)})`
                                        : undefined;

                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            onClick={() => handleCalendarCellClick(cell.dateKey)}
                                            aria-pressed={isCheckMode ? isCheckedByMe : isSelected}
                                            aria-label={`${helpers.formatKoreanDate(cell.dateKey)}, 가능 ${availCount}명, 확정 ${dayRes.length}건`}
                                            style={heatBg ? { backgroundColor: heatBg } : undefined}
                                            className={`min-h-[74px] sm:min-h-[96px] p-1 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all touch-manipulation relative overflow-hidden ${
                                                isCheckMode
                                                    ? (isCheckedByMe
                                                        ? 'bg-[#6EE7B7]/22 border-[#6EE7B7] ring-1 ring-[#6EE7B7]/40'
                                                        : isSelected
                                                            ? 'bg-white/[0.09] border-white/45'
                                                            : 'bg-white/[0.03] border-white/[0.08] hover:border-[#6EE7B7]/45')
                                                    : isSelected
                                                        ? 'border-[#6EE7B7] ring-2 ring-[#6EE7B7]/35 shadow-md'
                                                        : isTopVoted
                                                            ? 'border-[#6EE7B7]/60 hover:border-[#6EE7B7]'
                                                            : 'bg-white/[0.025] border-white/[0.07] hover:border-white/[0.2]'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 sm:gap-1 w-full min-w-0">
                                                <span className={`text-[11px] sm:text-xs font-medium tabular-nums w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                                    isToday ? 'bg-[#6EE7B7] text-[#042117] font-semibold' : isTopVoted ? 'text-[#6EE7B7]' : 'text-[#F5F5F7]'
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isCheckMode && isCheckedByMe ? (
                                                    <span className="w-4 h-4 rounded-full bg-[#6EE7B7] text-[#042117] flex items-center justify-center shrink-0">
                                                        <Icon name="check" className="w-2.5 h-2.5" />
                                                    </span>
                                                ) : isTopVoted ? (
                                                    <span className="text-[9px] sm:text-[10px] font-semibold bg-[#6EE7B7] text-[#042117] px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0">
                                                        <span className="sm:hidden">★</span>
                                                        <span className="hidden sm:inline">최다</span>
                                                    </span>
                                                ) : null}
                                            </div>

                                            <div className="space-y-0.5 mt-1 w-full overflow-hidden">
                                                {isCheckMode && isCheckedByMe && (
                                                    <div className="text-[10px] font-semibold text-[#6EE7B7] truncate">
                                                        {myCellPref}
                                                    </div>
                                                )}
                                                {!isCheckMode && availCount > 0 && (
                                                    <div className="text-[10px] sm:text-[11px] font-medium text-[#6EE7B7] tabular-nums truncate">
                                                        {availCount}명 가능
                                                    </div>
                                                )}
                                                {dayRes.slice(0, 1).map(r => (
                                                    <div key={r.id} style={{ backgroundColor: security.sanitizeHexColor(r.color) }} className="text-[9px] sm:text-[10px] font-medium text-white px-1 sm:px-1.5 py-0.5 rounded-md truncate tabular-nums">
                                                        {r.title}
                                                    </div>
                                                ))}
                                                {dayRes.length > 1 && (
                                                    <div className="text-[10px] font-medium text-[#A1A1A6] pl-0.5 tabular-nums">+{dayRes.length - 1}건</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 우측(모바일은 하단): 선택한 날짜 상세 · 시간대 칩(방안 A) · 원클릭 확정 */}
                <div className="xl:col-span-4 xl:sticky xl:top-6 space-y-4">
                    <div className={`${STYLES.card} p-5 space-y-5`}>
                        <div className="flex items-start justify-between gap-2 pb-4 border-b border-white/[0.08]">
                            <div>
                                <div className="text-xs text-[#A1A1A6] mb-0.5">선택한 날짜</div>
                                <h4 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tabular-nums tracking-tight">
                                    {helpers.formatKoreanDate(selectedDate)}
                                </h4>
                            </div>
                            {groupTopInfo.topDates.includes(selectedDate) && (
                                <span className="text-[11px] font-semibold bg-[#6EE7B7] text-[#042117] px-2.5 py-1 rounded-full shrink-0">
                                    ★ 최다 {groupTopInfo.maxCount}명
                                </span>
                            )}
                        </div>

                        {/* 방안 A: 내 가능 체크 + 선택적 시간대 1탭 칩 */}
                        {activeGroup && (
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-medium text-[#A1A1A6]">내 가능 시간 (선택)</span>
                                    {isSelfCheckedOnSelected && (
                                        <button
                                            type="button"
                                            onClick={() => onToggleSlot(activeGroup.id, selectedDate, 'remove')}
                                            className="text-[11px] text-[#A1A1A6] hover:text-[#FF453A] transition-colors"
                                        >
                                            이 날 체크 해제
                                        </button>
                                    )}
                                </div>

                                {!isSelfCheckedOnSelected ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onRequireAuth('가능 날짜 체크', (user) => {
                                                onEnsureSelfInGroup(activeGroup.id, user.name);
                                                onToggleSlot(activeGroup.id, selectedDate, 'add');
                                            });
                                        }}
                                        className="w-full py-2.5 px-4 rounded-xl bg-[#6EE7B7]/14 hover:bg-[#6EE7B7]/24 border border-[#6EE7B7]/35 text-[#6EE7B7] text-xs font-semibold flex items-center justify-center space-x-1.5 transition-all"
                                    >
                                        <Icon name="check" className="w-4 h-4" />
                                        <span>이 날 가능으로 체크 (종일)</span>
                                    </button>
                                ) : (
                                    <div className="space-y-2.5 animate-fade-in">
                                        <div className="flex flex-wrap gap-1.5">
                                            {TIME_PRESETS.map(tp => {
                                                const active = (selfTimePref.presets || []).includes(tp.id);
                                                return (
                                                    <button
                                                        key={tp.id}
                                                        type="button"
                                                        onClick={() => handleTogglePresetChip(tp.id)}
                                                        aria-pressed={active}
                                                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                                            active
                                                                ? 'bg-[#6EE7B7] text-[#042117] border-[#6EE7B7] font-semibold'
                                                                : 'bg-white/[0.05] text-[#A1A1A6] border-white/[0.1] hover:text-[#F5F5F7] hover:bg-white/[0.1]'
                                                        }`}
                                                    >
                                                        {tp.label}
                                                        {tp.id !== 'all' && <span className={`ml-1 text-[10px] ${active ? 'text-[#042117]/75' : 'text-[#7A7A80]'}`}>{tp.range}</span>}
                                                    </button>
                                                );
                                            })}
                                            <button
                                                type="button"
                                                onClick={() => setShowCustomInput(p => !p)}
                                                aria-pressed={showCustomInput || Boolean(selfTimePref.custom)}
                                                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                                    showCustomInput || selfTimePref.custom
                                                        ? 'bg-[#6EE7B7]/20 text-[#6EE7B7] border-[#6EE7B7]/50'
                                                        : 'bg-white/[0.05] text-[#A1A1A6] border-white/[0.1] hover:text-[#F5F5F7] hover:bg-white/[0.1]'
                                                }`}
                                            >
                                                직접 입력
                                            </button>
                                        </div>

                                        {showCustomInput && (
                                            <div className="flex items-center space-x-2 animate-fade-in">
                                                <input
                                                    type="text"
                                                    maxLength={30}
                                                    className={`${STYLES.input} py-2 text-xs min-h-[38px]`}
                                                    placeholder="예: 19:30 ~ 22:00"
                                                    value={customTimeDraft}
                                                    onChange={e => setCustomTimeDraft(e.target.value)}
                                                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleApplyCustomTime(); } }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={handleApplyCustomTime}
                                                    className="px-3.5 py-2 rounded-xl bg-[#6EE7B7] text-[#042117] text-xs font-semibold shrink-0 hover:bg-[#A7F3D0] transition-colors"
                                                >
                                                    적용
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 가능 멤버 목록 & 공통 추천 시간 */}
                        {activeGroup && (
                            <div className="space-y-2.5 pt-4 border-t border-white/[0.08]">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-[#A1A1A6]">가능한 팀원 ({selectedDateMembers.length}명)</span>
                                    {dateTimeSummary.bestLabel && (
                                        <span className="text-[11px] font-medium text-[#6EE7B7]">
                                            추천 · {dateTimeSummary.bestLabel}
                                        </span>
                                    )}
                                </div>

                                {selectedDateMembers.length === 0 ? (
                                    <p className="text-xs text-[#7A7A80] py-2">이 날짜에 가능으로 체크한 멤버가 없습니다.</p>
                                ) : (
                                    <div className="space-y-1.5">
                                        {selectedDateMembers.map(memberName => {
                                            const pref = helpers.getMemberTimePref(activeGroup.slots, selectedDate, memberName);
                                            const timeText = helpers.formatMemberTimePref(pref);
                                            const color = memberColorMap[memberName] || helpers.getColorForKey(memberName);
                                            return (
                                                <div key={memberName} className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-between gap-2 text-xs">
                                                    <span className="flex items-center space-x-2 min-w-0">
                                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(color) }}></span>
                                                        <span className="font-medium text-[#F5F5F7] truncate">{memberName}</span>
                                                    </span>
                                                    <span className="text-[11px] font-medium text-[#6EE7B7] bg-[#6EE7B7]/12 px-2 py-0.5 rounded-full shrink-0">
                                                        {timeText}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 선택한 날짜의 확정된 합주 & 원클릭 확정 버튼 */}
                        <div className="space-y-3 pt-4 border-t border-white/[0.08]">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-[#A1A1A6]">이 날 확정된 합주 ({selectedDateConfirmed.length}건)</span>
                            </div>

                            {selectedDateConfirmed.length > 0 && (
                                <div className="space-y-2">
                                    {selectedDateConfirmed.map(res => {
                                        const canManage = security.isOwner(res.createdBy || res.name, currentUser);
                                        return (
                                            <div key={res.id} className="p-3 rounded-xl apple-surface-2 flex items-center justify-between gap-2">
                                                <div className="flex items-center space-x-2.5 min-w-0">
                                                    <div className="w-2 h-8 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></div>
                                                    <div className="min-w-0">
                                                        <div className="text-xs sm:text-sm font-medium text-[#F5F5F7] truncate">{res.title}</div>
                                                        <div className="text-[11px] text-[#A1A1A6] tabular-nums">
                                                            {res.time ? `${res.time} · ` : ''}{res.name}
                                                        </div>
                                                    </div>
                                                </div>
                                                {canManage ? (
                                                    <div className="flex items-center space-x-1 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => onEditReservation(res)}
                                                            aria-label="일정 수정"
                                                            className="p-1.5 rounded-lg text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors"
                                                        >
                                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onDeleteReservation(res.id)}
                                                            aria-label="일정 삭제"
                                                            className="p-1.5 rounded-lg text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors"
                                                        >
                                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-[#7A7A80] px-2 py-0.5 rounded-full bg-white/[0.04] shrink-0">작성자 전용</span>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={handleOpenConfirmForSelected}
                                className={`w-full py-3 ${STYLES.buttonAccent} flex items-center justify-center space-x-1.5`}
                            >
                                <Icon name="calendar-days" className="w-4 h-4" />
                                <span>이 날짜로 합주 확정</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
});
