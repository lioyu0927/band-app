import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { CALENDAR_DAYS, TIME_PRESETS, STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const ScheduleSection = React.memo(({
    serverName,
    reservations,
    schedule,
    currentUser,
    selectedDate: controlledDate,
    onSelectDate,
    onConfirmReservation,
    onEditReservation,
    onDeleteReservation,
    onToggleSlot,
    onSetMemberTime,
    onRemoveSelf,
    onRequireAuth
}) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [isCheckMode, setIsCheckMode] = useState(false);
    const [filterMember, setFilterMember] = useState(null);
    const [showPastConfirmed, setShowPastConfirmed] = useState(false);
    const [confirmClearSelf, setConfirmClearSelf] = useState(false);
    const [showCustomInput, setShowCustomInput] = useState(false);
    const [customTimeDraft, setCustomTimeDraft] = useState('');
    const [dragPreview, setDragPreview] = useState(null); // { action: 'add' | 'remove', dates: string[] }
    const [batchTimeDates, setBatchTimeDates] = useState([]); // 방금 드래그로 선택한 여러 날짜 (시간 일괄 적용용)
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [internalDate, setInternalDate] = useState(todayKey);

    const dragRef = useRef({ active: false, pointerId: null, action: 'add', dates: [], set: new Set(), lastX: 0, lastY: 0 });
    const skipNextClickRef = useRef(false);
    const skipTimerRef = useRef(null);
    const onToggleSlotRef = useRef(onToggleSlot);
    onToggleSlotRef.current = onToggleSlot;

    const selectedDate = controlledDate || internalDate;
    const setSelectedDate = (dk) => {
        setInternalDate(dk);
        if (onSelectDate) onSelectDate(dk);
    };

    const slots = schedule?.slots || {};
    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    useEffect(() => {
        if (!currentUser && isCheckMode) setIsCheckMode(false);
    }, [currentUser, isCheckMode]);

    useEffect(() => {
        if (!isCheckMode) {
            setBatchTimeDates([]);
            setDragPreview(null);
            dragRef.current.active = false;
        }
    }, [isCheckMode]);

    // 손가락 / 마우스 드래그 궤적 추적 (빠른 스와이프 보간 포함 · 모바일 터치 및 PC 마우스 공통)
    useEffect(() => {
        const visitPoint = (x, y, st) => {
            const el = document.elementFromPoint(x, y);
            const cellBtn = el && el.closest ? el.closest('[data-date-key]') : null;
            const dk = cellBtn ? cellBtn.getAttribute('data-date-key') : null;
            if (!dk || st.set.has(dk)) return false;
            st.set.add(dk);
            st.dates.push(dk);
            return dk;
        };

        const handlePointerMove = (e) => {
            const st = dragRef.current;
            if (!st.active) return;
            if (st.pointerId !== null && e.pointerId !== st.pointerId) return;
            const dx = e.clientX - st.lastX;
            const dy = e.clientY - st.lastY;
            const dist = Math.hypot(dx, dy);
            const steps = Math.max(1, Math.min(24, Math.ceil(dist / 20)));
            let lastAdded = null;
            for (let i = 1; i <= steps; i++) {
                const px = st.lastX + (dx * i) / steps;
                const py = st.lastY + (dy * i) / steps;
                const added = visitPoint(px, py, st);
                if (added) lastAdded = added;
            }
            st.lastX = e.clientX;
            st.lastY = e.clientY;
            if (lastAdded) {
                setSelectedDate(lastAdded);
                setDragPreview({ action: st.action, dates: [...st.dates] });
            }
        };

        const finishDrag = (e) => {
            const st = dragRef.current;
            if (!st.active) return;
            if (e && st.pointerId !== null && e.pointerId !== st.pointerId) return;
            const finalDates = [...st.dates];
            const action = st.action;
            st.active = false;
            st.pointerId = null;
            st.dates = [];
            st.set = new Set();
            setDragPreview(null);

            if (finalDates.length > 0) {
                skipNextClickRef.current = true;
                if (skipTimerRef.current) clearTimeout(skipTimerRef.current);
                skipTimerRef.current = setTimeout(() => { skipNextClickRef.current = false; }, 350);
                onToggleSlotRef.current(finalDates, action);
                if (action === 'add' && finalDates.length > 1) {
                    setBatchTimeDates(finalDates);
                } else {
                    setBatchTimeDates([]);
                }
            }
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', finishDrag);
        window.addEventListener('pointercancel', finishDrag);
        return () => {
            if (skipTimerRef.current) clearTimeout(skipTimerRef.current);
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', finishDrag);
            window.removeEventListener('pointercancel', finishDrag);
        };
    }, []);

    useEffect(() => {
        if (!confirmClearSelf) return;
        const t = setTimeout(() => setConfirmClearSelf(false), 4000);
        return () => clearTimeout(t);
    }, [confirmClearSelf]);

    // 참여 인원 목록 + 각 인원이 체크한 날짜 수 (별도 팀/초대 없이 자동 집계)
    const { participants, memberColorMap } = useMemo(() => {
        const dayCounts = {};
        Object.entries(slots).forEach(([k, members]) => {
            if (!helpers.isDateKey(k) || !Array.isArray(members)) return;
            members.forEach(name => {
                if (!name) return;
                dayCounts[name] = (dayCounts[name] || 0) + 1;
            });
        });

        const colorMap = {};
        const namesSet = new Set();
        (schedule?.members || []).forEach(m => {
            if (!m?.name) return;
            colorMap[m.name] = security.sanitizeHexColor(m.color, helpers.getColorForKey(m.name));
            if (dayCounts[m.name] > 0) namesSet.add(m.name);
        });
        Object.keys(dayCounts).forEach(name => {
            namesSet.add(name);
            if (!colorMap[name]) colorMap[name] = helpers.getColorForKey(name);
        });

        const list = Array.from(namesSet)
            .map(name => ({ name, color: colorMap[name], count: dayCounts[name] || 0 }))
            .sort((a, b) => {
                if (currentUser?.name && a.name === currentUser.name) return -1;
                if (currentUser?.name && b.name === currentUser.name) return 1;
                return b.count - a.count;
            });

        return { participants: list, memberColorMap: colorMap };
    }, [schedule, slots, currentUser]);

    useEffect(() => {
        if (filterMember && !participants.some(p => p.name === filterMember)) {
            setFilterMember(null);
        }
    }, [filterMember, participants]);

    // 전체 확정 합주 일정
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

    // 최다 가능 날짜 계산
    const topInfo = useMemo(() => {
        let max = 0;
        const counts = {};
        Object.entries(slots).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members) && members.length > 0) {
                counts[k] = members.length;
                if (members.length > max) max = members.length;
            }
        });
        const topDates = max > 0 ? Object.keys(counts).filter(k => counts[k] === max).sort() : [];
        return { maxCount: max, topDates };
    }, [slots]);

    const selectedDateConfirmed = reservationsByDate[selectedDate] || [];
    const selectedDateMembers = useMemo(
        () => (Array.isArray(slots[selectedDate]) ? slots[selectedDate] : []),
        [slots, selectedDate]
    );
    const isSelfCheckedOnSelected = Boolean(currentUser?.name && selectedDateMembers.includes(currentUser.name));
    const selfTimePref = useMemo(() => {
        if (!currentUser?.name || !isSelfCheckedOnSelected) return { presets: ['all'], custom: '' };
        return helpers.getMemberTimePref(slots, selectedDate, currentUser.name);
    }, [slots, currentUser, isSelfCheckedOnSelected, selectedDate]);

    const dateTimeSummary = useMemo(
        () => helpers.summarizeDateTimes(slots, selectedDate),
        [slots, selectedDate]
    );

    useEffect(() => {
        setCustomTimeDraft(selfTimePref.custom || '');
        setShowCustomInput(Boolean(selfTimePref.custom));
    }, [selectedDate, selfTimePref.custom]);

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
        if (isCheckMode) {
            setIsCheckMode(false);
            return;
        }
        onRequireAuth('가능 날짜 체크', () => {
            setFilterMember(null);
            setIsCheckMode(true);
        });
    };

    const handleCellPointerDown = (e, dateKey) => {
        if (!isCheckMode || !currentUser?.name) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (dragRef.current.active) return;
        const membersAtDate = Array.isArray(slots[dateKey]) ? slots[dateKey] : [];
        const already = membersAtDate.includes(currentUser.name);
        const action = already ? 'remove' : 'add';
        dragRef.current = {
            active: true,
            pointerId: e.pointerId,
            action,
            dates: [dateKey],
            set: new Set([dateKey]),
            lastX: e.clientX,
            lastY: e.clientY
        };
        setSelectedDate(dateKey);
        setBatchTimeDates([]);
        setDragPreview({ action, dates: [dateKey] });
    };

    const handleCalendarCellClick = (dateKey) => {
        if (skipNextClickRef.current) {
            skipNextClickRef.current = false;
            return;
        }
        setSelectedDate(dateKey);
        setBatchTimeDates([]);
        if (isCheckMode && currentUser?.name) {
            const membersAtDate = Array.isArray(slots[dateKey]) ? slots[dateKey] : [];
            const already = membersAtDate.includes(currentUser.name);
            onToggleSlot([dateKey], already ? 'remove' : 'add');
        }
    };

    // 방금 드래그로 선택한 여러 날짜가 있으면 시간대 칩을 그 궤적 전체에 일괄 적용!
    const activeTimeTargets = useMemo(() => {
        if (isCheckMode && batchTimeDates.length > 1 && currentUser?.name) {
            const stillChecked = batchTimeDates.filter(dk => Array.isArray(slots[dk]) && slots[dk].includes(currentUser.name));
            if (stillChecked.length > 1) return stillChecked;
        }
        return [selectedDate];
    }, [isCheckMode, batchTimeDates, currentUser, slots, selectedDate]);

    const handleTogglePresetChip = (presetId) => {
        if (!currentUser?.name) return;
        if (presetId === 'all') {
            setShowCustomInput(false);
            setCustomTimeDraft('');
            onSetMemberTime(activeTimeTargets, { presets: ['all'], custom: '' });
            return;
        }
        const currPresets = (selfTimePref.presets || []).filter(p => p !== 'all');
        const nextPresets = currPresets.includes(presetId)
            ? currPresets.filter(p => p !== presetId)
            : [...currPresets, presetId];
        const custom = selfTimePref.custom || '';
        if (nextPresets.length === 0 && !custom) {
            onSetMemberTime(activeTimeTargets, { presets: ['all'], custom: '' });
        } else {
            onSetMemberTime(activeTimeTargets, { presets: nextPresets, custom });
        }
    };

    const handleApplyCustomTime = () => {
        if (!currentUser?.name) return;
        const clean = security.clampText(customTimeDraft.trim(), 30);
        const currPresets = (selfTimePref.presets || []).filter(p => p !== 'all');
        if (!clean && currPresets.length === 0) {
            onSetMemberTime(activeTimeTargets, { presets: ['all'], custom: '' });
            setShowCustomInput(false);
            return;
        }
        onSetMemberTime(activeTimeTargets, { presets: currPresets, custom: clean });
    };

    const handleOpenConfirmForSelected = () => {
        onConfirmReservation({
            date: selectedDate,
            time: dateTimeSummary.suggestedTime || '19:00 ~ 21:00',
            title: serverName ? `${serverName} 합주` : '정기 합주'
        });
    };

    const shortDateLabel = (dk) => {
        if (!helpers.isDateKey(dk)) return dk;
        const [, m, d] = dk.split('-').map(Number);
        return `${m}/${d}`;
    };

    return (
        <section className="max-w-7xl mx-auto px-3 sm:px-6 md:px-8 py-3.5 md:py-7 animate-fade-in space-y-3.5 sm:space-y-4">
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

            {/* 1. 상단 고정: 확정된 합주 일정 (모바일 가로 스와이프 1줄 컴팩트) */}
            {(upcomingConfirmed.length > 0 || pastConfirmed.length > 0) && (
                <div className="apple-glass rounded-2xl p-3 sm:p-4 border-[#6EE7B7]/25 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                            <span className="w-2 h-2 rounded-full bg-[#6EE7B7] shrink-0" aria-hidden="true"></span>
                            <h3 className="text-xs sm:text-sm font-semibold text-[#F5F5F7]">
                                확정된 합주 ({upcomingConfirmed.length}건)
                            </h3>
                        </div>
                        {pastConfirmed.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setShowPastConfirmed(p => !p)}
                                className="text-[11px] sm:text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                            >
                                {showPastConfirmed ? '지난 합주 접기' : `지난 ${pastConfirmed.length}건`}
                            </button>
                        )}
                    </div>

                    {upcomingConfirmed.length > 0 && (
                        <div className="flex sm:flex-wrap gap-2 overflow-x-auto sm:overflow-visible pb-0.5 custom-scrollbar">
                            {upcomingConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className={`px-3 py-2 rounded-xl border text-left flex items-center space-x-2 shrink-0 transition-all ${
                                        selectedDate === res.date
                                            ? 'bg-[#6EE7B7]/16 border-[#6EE7B7]/55 text-[#F5F5F7]'
                                            : 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.09] text-[#F5F5F7]'
                                    }`}
                                >
                                    <span className="w-1.5 h-6 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></span>
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-[#6EE7B7] tabular-nums whitespace-nowrap">
                                            {helpers.formatKoreanDate(res.date)}{res.time ? ` · ${res.time}` : ''}
                                        </div>
                                        <div className="text-xs text-[#F5F5F7] truncate max-w-[180px]">{res.title}</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}

                    {showPastConfirmed && pastConfirmed.length > 0 && (
                        <div className="pt-2 border-t border-white/[0.07] flex flex-wrap gap-1.5">
                            {pastConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className="px-2.5 py-1 rounded-lg bg-white/[0.02] border border-white/[0.06] text-[11px] text-[#A1A1A6] hover:text-[#F5F5F7] tabular-nums transition-colors"
                                >
                                    {shortDateLabel(res.date)} · {res.title}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* 2. 모바일 친화 큰 모드 스위치 + 인원별 필터 칩 (팀 생성 없이 바로 사용) */}
            <div className="apple-glass rounded-2xl p-3 sm:p-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-2xl sm:rounded-full bg-white/[0.06] border border-white/[0.1] w-full sm:w-auto">
                        <button
                            type="button"
                            onClick={() => setIsCheckMode(false)}
                            className={`px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-full text-xs sm:text-sm font-medium transition-all flex items-center justify-center space-x-1.5 min-h-[44px] sm:min-h-[38px] ${
                                !isCheckMode ? 'bg-[#F5F5F7] text-black shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                            }`}
                        >
                            <Icon name="eye" className="w-4 h-4" />
                            <span>다같이 보기</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleEnableCheckMode}
                            className={`px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center justify-center space-x-1.5 min-h-[44px] sm:min-h-[38px] ${
                                isCheckMode ? 'bg-[#6EE7B7] text-[#042117] shadow-sm' : 'text-[#6EE7B7] hover:bg-[#6EE7B7]/12'
                            }`}
                        >
                            <Icon name="check" className="w-4 h-4" />
                            <span>내 가능일 체크</span>
                        </button>
                    </div>

                    {!isCheckMode && (topInfo.topDates.length > 0 ? (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
                            <span className="text-[11px] text-[#A1A1A6] shrink-0">최다 가능:</span>
                            {topInfo.topDates.slice(0, 3).map(dk => (
                                <button
                                    key={dk}
                                    type="button"
                                    onClick={() => jumpToDate(dk)}
                                    className="px-2.5 py-1 rounded-full bg-[#6EE7B7]/16 hover:bg-[#6EE7B7]/28 border border-[#6EE7B7]/40 text-[#F5F5F7] text-xs font-medium tabular-nums shrink-0 transition-all"
                                >
                                    ★ {shortDateLabel(dk)} ({topInfo.maxCount}명)
                                </button>
                            ))}
                        </div>
                    ) : (
                        <span className="text-xs text-[#7A7A80] text-center sm:text-right">
                            내 가능일 체크를 눌러 가능한 날짜를 표시해 보세요
                        </span>
                    ))}
                </div>

                {/* 인원별 필터 칩 (체크한 멤버 자동 표시 · 누르면 해당 멤버 날짜만 강조) */}
                {participants.length > 0 && !isCheckMode && (
                    <div className="flex items-center gap-1.5 pt-2.5 border-t border-white/[0.07] overflow-x-auto pb-0.5 custom-scrollbar">
                        <button
                            type="button"
                            onClick={() => setFilterMember(null)}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border shrink-0 transition-all ${
                                !filterMember
                                    ? 'bg-[#6EE7B7]/18 border-[#6EE7B7]/50 text-[#6EE7B7]'
                                    : 'bg-white/[0.04] border-white/[0.08] text-[#A1A1A6] hover:text-[#F5F5F7]'
                            }`}
                        >
                            전체 ({participants.length}명)
                        </button>
                        {participants.map(p => {
                            const isSelectedMember = filterMember === p.name;
                            const isOwn = security.isOwner(p.name, currentUser);
                            return (
                                <div key={p.name} className="inline-flex items-center shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setFilterMember(isSelectedMember ? null : p.name)}
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium border inline-flex items-center space-x-1.5 transition-all ${
                                            isSelectedMember
                                                ? 'bg-white/[0.16] border-white/50 text-[#F5F5F7]'
                                                : 'bg-white/[0.04] border-white/[0.08] text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.08]'
                                        }`}
                                    >
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }}></span>
                                        <span>{p.name}{isOwn ? ' (나)' : ''}</span>
                                        <span className="text-[10px] opacity-75 tabular-nums">{p.count}일</span>
                                    </button>
                                    {isOwn && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!confirmClearSelf) {
                                                    setConfirmClearSelf(true);
                                                    return;
                                                }
                                                setConfirmClearSelf(false);
                                                setFilterMember(null);
                                                onRemoveSelf();
                                            }}
                                            title="내 체크 모두 초기화"
                                            className={`ml-1 px-2 py-1 rounded-full text-[10px] font-medium transition-colors ${
                                                confirmClearSelf ? 'bg-[#FF453A] text-white' : 'text-[#7A7A80] hover:text-[#FF453A]'
                                            }`}
                                        >
                                            {confirmClearSelf ? '초기화 확인' : '×'}
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* 3. 통합 캘린더 + 선택한 날짜 상세 & 확정 패널 */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
                <div className="xl:col-span-8 space-y-2.5 sm:space-y-3">
                    {/* 캘린더 바로 위 시간대 선택 바 (날짜 체크/선택 시 스크롤 없이 즉시 조작) */}
                    {isSelfCheckedOnSelected ? (
                        <div
                            aria-label="선택한 날짜 가능 시간대 선택 바"
                            className="apple-glass rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 border-[#6EE7B7]/40 bg-[#6EE7B7]/[0.07] space-y-2 animate-fade-in"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#6EE7B7] tabular-nums">
                                    {activeTimeTargets.length > 1
                                        ? `드래그 선택한 ${activeTimeTargets.length}일 일괄 시간 설정`
                                        : `${helpers.formatKoreanDate(selectedDate)} · 내 가능 시간`}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        onToggleSlot(activeTimeTargets, 'remove');
                                        setBatchTimeDates([]);
                                    }}
                                    className="text-[11px] font-medium text-[#A1A1A6] hover:text-[#FF453A] transition-colors shrink-0"
                                >
                                    {activeTimeTargets.length > 1 ? `${activeTimeTargets.length}일 해제` : '체크 해제'}
                                </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {TIME_PRESETS.map(tp => {
                                    const active = (selfTimePref.presets || []).includes(tp.id);
                                    return (
                                        <button
                                            key={tp.id}
                                            type="button"
                                            onClick={() => handleTogglePresetChip(tp.id)}
                                            aria-pressed={active}
                                            className={`px-3 py-1.5 rounded-full text-xs font-medium border min-h-[36px] transition-all ${
                                                active
                                                    ? 'bg-[#6EE7B7] text-[#042117] border-[#6EE7B7] font-semibold shadow-sm shadow-[#6EE7B7]/25'
                                                    : 'bg-white/[0.06] text-[#F5F5F7] border-white/[0.12] hover:bg-white/[0.12]'
                                            }`}
                                        >
                                            {tp.label}
                                            {tp.id !== 'all' && <span className={`hidden sm:inline ml-1 text-[10px] ${active ? 'text-[#042117]/75' : 'text-[#A1A1A6]'}`}>{tp.range}</span>}
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    onClick={() => setShowCustomInput(p => !p)}
                                    aria-pressed={showCustomInput || Boolean(selfTimePref.custom)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium border min-h-[36px] transition-all ${
                                        showCustomInput || selfTimePref.custom
                                            ? 'bg-[#6EE7B7]/20 text-[#6EE7B7] border-[#6EE7B7]/55'
                                            : 'bg-white/[0.06] text-[#A1A1A6] border-white/[0.12] hover:text-[#F5F5F7] hover:bg-white/[0.12]'
                                    }`}
                                >
                                    직접 입력
                                </button>
                            </div>

                            {showCustomInput && (
                                <div className="flex items-center space-x-2 pt-0.5 animate-fade-in">
                                    <input
                                        type="text"
                                        maxLength={30}
                                        className={`${STYLES.input} py-2 text-xs min-h-[40px]`}
                                        placeholder="예: 19:30 ~ 22:00"
                                        value={customTimeDraft}
                                        onChange={e => setCustomTimeDraft(e.target.value)}
                                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleApplyCustomTime(); } }}
                                    />
                                    <button
                                        type="button"
                                        onClick={handleApplyCustomTime}
                                        className="px-4 py-2 rounded-xl bg-[#6EE7B7] text-[#042117] text-xs font-semibold shrink-0 min-h-[40px] hover:bg-[#A7F3D0] transition-colors"
                                    >
                                        적용
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : isCheckMode ? (
                        <div className="apple-glass rounded-2xl px-3.5 py-2.5 border-white/[0.1] flex items-center justify-between gap-2 text-xs text-[#A1A1A6]">
                            <span>날짜를 누르거나 손가락으로 쭉 드래그해 체크하세요 (시간대는 여기에 뜹니다)</span>
                        </div>
                    ) : null}

                    <div className={STYLES.card}>
                        <div className="p-3 sm:p-5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-1.5 sm:space-x-2">
                                <button onClick={() => moveMonth(-1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="이전 달">
                                    <Icon name="chevron-left" className="w-4 h-4" />
                                </button>
                                <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] min-w-[106px] sm:min-w-[120px] text-center tabular-nums tracking-tight">
                                    {viewDate.year}년 {viewDate.month + 1}월
                                </h3>
                                <button onClick={() => moveMonth(1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="다음 달">
                                    <Icon name="chevron-right" className="w-4 h-4" />
                                </button>
                            </div>
                            <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-colors">
                                오늘
                            </button>
                        </div>

                        <div className="p-2.5 sm:p-5">
                            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 sm:mb-2">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-[#FF453A]/85' : 'text-[#A1A1A6]'}`}>
                                        {d}
                                    </div>
                                ))}
                            </div>
                            <div className={`grid grid-cols-7 gap-1 sm:gap-2 ${isCheckMode ? 'touch-none select-none' : ''}`}>
                                {cells.map((cell, idx) => {
                                    if (!cell) return <div key={`empty-${idx}`} className="min-h-[68px] sm:min-h-[92px] rounded-xl sm:rounded-2xl bg-white/[0.015]"></div>;
                                    const dayRes = reservationsByDate[cell.dateKey] || [];
                                    const membersAtDate = Array.isArray(slots[cell.dateKey]) ? slots[cell.dateKey] : [];
                                    const availCount = membersAtDate.length;
                                    const totalMembers = Math.max(1, participants.length);
                                    const isToday = cell.dateKey === todayKey;
                                    const isSelected = cell.dateKey === selectedDate;
                                    const isTopVoted = !isCheckMode && !filterMember && topInfo.topDates.includes(cell.dateKey);
                                    const isInDragStroke = Boolean(dragPreview && dragPreview.dates.includes(cell.dateKey));
                                    const isCheckedByMeRaw = Boolean(currentUser?.name && membersAtDate.includes(currentUser.name));
                                    const isCheckedByMe = isInDragStroke ? dragPreview.action === 'add' : isCheckedByMeRaw;
                                    const isInActiveBatch = isCheckMode && activeTimeTargets.length > 1 && activeTimeTargets.includes(cell.dateKey);
                                    const isFilteredMemberHere = Boolean(filterMember && membersAtDate.includes(filterMember));

                                    const cellPrefLabel = isCheckMode && isCheckedByMe
                                        ? (isCheckedByMeRaw
                                            ? helpers.formatMemberTimePref(helpers.getMemberTimePref(slots, cell.dateKey, currentUser.name))
                                            : '종일')
                                        : isFilteredMemberHere
                                            ? helpers.formatMemberTimePref(helpers.getMemberTimePref(slots, cell.dateKey, filterMember))
                                            : '';

                                    const heatBg = !isCheckMode && !filterMember && availCount > 0
                                        ? `rgba(110, 231, 183, ${Math.min(0.32, 0.08 + (availCount / totalMembers) * 0.22)})`
                                        : isFilteredMemberHere
                                            ? `${memberColorMap[filterMember] || '#6EE7B7'}30`
                                            : undefined;

                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            data-date-key={cell.dateKey}
                                            onPointerDown={(e) => handleCellPointerDown(e, cell.dateKey)}
                                            onClick={() => handleCalendarCellClick(cell.dateKey)}
                                            aria-pressed={isCheckMode ? isCheckedByMe : isSelected}
                                            aria-label={`${helpers.formatKoreanDate(cell.dateKey)}, 가능 ${availCount}명, 확정 ${dayRes.length}건`}
                                            style={heatBg ? { backgroundColor: heatBg } : undefined}
                                            className={`min-h-[68px] sm:min-h-[92px] p-1 sm:p-2 rounded-xl sm:rounded-2xl border text-left flex flex-col justify-between transition-all relative overflow-hidden ${isCheckMode ? 'touch-none select-none' : 'touch-manipulation'} ${
                                                isCheckMode
                                                    ? (isInDragStroke
                                                        ? (dragPreview.action === 'add'
                                                            ? 'bg-[#6EE7B7]/32 border-[#6EE7B7] ring-2 ring-[#6EE7B7]/65 scale-[1.03]'
                                                            : 'bg-[#FF453A]/15 border-[#FF453A]/60 scale-[0.97]')
                                                        : isCheckedByMe
                                                            ? (isInActiveBatch
                                                                ? 'bg-[#6EE7B7]/28 border-[#6EE7B7] ring-2 ring-[#6EE7B7]/55'
                                                                : 'bg-[#6EE7B7]/22 border-[#6EE7B7] ring-1 ring-[#6EE7B7]/40')
                                                            : isSelected
                                                                ? 'bg-white/[0.09] border-white/45'
                                                                : 'bg-white/[0.03] border-white/[0.08] hover:border-[#6EE7B7]/45')
                                                    : isSelected
                                                        ? 'border-[#6EE7B7] ring-2 ring-[#6EE7B7]/35 shadow-md'
                                                        : isFilteredMemberHere
                                                            ? 'border-white/55'
                                                            : isTopVoted
                                                                ? 'border-[#6EE7B7]/60 hover:border-[#6EE7B7]'
                                                                : 'bg-white/[0.025] border-white/[0.07] hover:border-white/[0.2]'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 w-full min-w-0">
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

                                            <div className="space-y-0.5 mt-0.5 w-full overflow-hidden">
                                                {cellPrefLabel && (
                                                    <div className="text-[9px] sm:text-[10px] font-semibold text-[#6EE7B7] truncate">
                                                        {cellPrefLabel}
                                                    </div>
                                                )}

                                                {!isCheckMode && !filterMember && availCount > 0 && (
                                                    <div className="flex items-center justify-between gap-0.5">
                                                        <div className="flex items-center gap-0.5 flex-wrap">
                                                            {membersAtDate.slice(0, 4).map(mn => (
                                                                <span
                                                                    key={mn}
                                                                    className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0"
                                                                    style={{ backgroundColor: memberColorMap[mn] || helpers.getColorForKey(mn) }}
                                                                    title={mn}
                                                                ></span>
                                                            ))}
                                                        </div>
                                                        <span className="text-[9px] sm:text-[11px] font-semibold text-[#6EE7B7] tabular-nums shrink-0">
                                                            {availCount}명
                                                        </span>
                                                    </div>
                                                )}

                                                {dayRes.slice(0, 1).map(r => (
                                                    <div key={r.id} style={{ backgroundColor: security.sanitizeHexColor(r.color) }} className="text-[9px] sm:text-[10px] font-medium text-white px-1 py-0.5 rounded-md truncate tabular-nums">
                                                        {r.title}
                                                    </div>
                                                ))}
                                                {dayRes.length > 1 && (
                                                    <div className="text-[9px] sm:text-[10px] font-medium text-[#A1A1A6] pl-0.5 tabular-nums">+{dayRes.length - 1}</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 선택한 날짜 상세 카드 (방안 A 선택적 시간 칩 + 인원별 현황 + 원클릭 합주 확정) */}
                <div className="xl:col-span-4 xl:sticky xl:top-6">
                    <div className={`${STYLES.card} p-4 sm:p-5 space-y-4`}>
                        <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-white/[0.08]">
                            <div>
                                <div className="text-[11px] text-[#A1A1A6] mb-0.5">선택한 날짜</div>
                                <h4 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tabular-nums tracking-tight">
                                    {helpers.formatKoreanDate(selectedDate)}
                                </h4>
                            </div>
                            {topInfo.topDates.includes(selectedDate) && (
                                <span className="text-[11px] font-semibold bg-[#6EE7B7] text-[#042117] px-2.5 py-1 rounded-full shrink-0">
                                    ★ 최다 {topInfo.maxCount}명
                                </span>
                            )}
                        </div>

                        {/* 미체크 날짜 빠른 체크 버튼 (체크된 날짜의 시간대 바는 캘린더 바로 위에 표시됨) */}
                        {!isSelfCheckedOnSelected && (
                            <button
                                type="button"
                                onClick={() => {
                                    onRequireAuth('가능 날짜 체크', () => {
                                        onToggleSlot([selectedDate], 'add');
                                    });
                                }}
                                className="w-full py-3 px-4 rounded-xl bg-[#6EE7B7]/14 hover:bg-[#6EE7B7]/24 border border-[#6EE7B7]/35 text-[#6EE7B7] text-xs sm:text-sm font-semibold flex items-center justify-center space-x-1.5 min-h-[44px] transition-all"
                            >
                                <Icon name="check" className="w-4 h-4" />
                                <span>이 날 가능으로 체크 (종일)</span>
                            </button>
                        )}

                        {/* 이 날 가능한 인원 & 공통 추천 시간 */}
                        <div className={`space-y-2.5 ${!isSelfCheckedOnSelected ? 'pt-3.5 border-t border-white/[0.08]' : ''}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="text-xs font-medium text-[#A1A1A6]">가능한 인원 ({selectedDateMembers.length}명)</span>
                                {dateTimeSummary.bestLabel && (
                                    <span className="text-[11px] font-medium text-[#6EE7B7]">
                                        추천 · {dateTimeSummary.bestLabel}
                                    </span>
                                )}
                            </div>

                            {selectedDateMembers.length === 0 ? (
                                <p className="text-xs text-[#7A7A80] py-1">아직 가능으로 체크한 인원이 없습니다.</p>
                            ) : (
                                <div className="space-y-1.5">
                                    {selectedDateMembers.map(memberName => {
                                        const pref = helpers.getMemberTimePref(slots, selectedDate, memberName);
                                        const timeText = helpers.formatMemberTimePref(pref);
                                        const color = memberColorMap[memberName] || helpers.getColorForKey(memberName);
                                        const isOwn = security.isOwner(memberName, currentUser);
                                        return (
                                            <div key={memberName} className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-between gap-2 text-xs">
                                                <span className="flex items-center space-x-2 min-w-0">
                                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(color) }}></span>
                                                    <span className="font-medium text-[#F5F5F7] truncate">{memberName}{isOwn ? ' (나)' : ''}</span>
                                                </span>
                                                <span className="text-[11px] font-medium text-[#6EE7B7] bg-[#6EE7B7]/12 px-2.5 py-0.5 rounded-full shrink-0">
                                                    {timeText}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* 이 날 확정된 합주 & 원클릭 합주 확정 */}
                        <div className="space-y-3 pt-3.5 border-t border-white/[0.08]">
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
                                                            className="touch-target p-2 rounded-lg text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                                                        >
                                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onDeleteReservation(res.id)}
                                                            aria-label="일정 삭제"
                                                            className="touch-target p-2 rounded-lg text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors flex items-center justify-center"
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
                                className={`w-full py-3.5 ${STYLES.buttonAccent} flex items-center justify-center space-x-1.5`}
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
