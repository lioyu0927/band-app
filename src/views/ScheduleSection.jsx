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
    const [dragPreview, setDragPreview] = useState(null);
    const [batchTimeDates, setBatchTimeDates] = useState([]);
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
    const paddedCells = useMemo(() => {
        const rem = cells.length % 7;
        return rem === 0 ? cells : [...cells, ...Array(7 - rem).fill(null)];
    }, [cells]);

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
        <section className="max-w-[1024px] mx-auto px-3 sm:px-6 py-5 md:py-10 animate-fade-in space-y-4">
            <SectionHeader
                title="합주 일정 · 조율"
                action={
                    <button
                        type="button"
                        onClick={handleOpenConfirmForSelected}
                        className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}
                    >
                        <Icon name="plus" className="w-4 h-4" />
                        <span>합주 확정</span>
                    </button>
                }
            />

            {/* 1. 상단 고정: 확정된 합주 일정 */}
            {(upcomingConfirmed.length > 0 || pastConfirmed.length > 0) && (
                <div className="apple-glass rounded-[22px] p-3.5 sm:p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                            <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                            <h3 className="text-xs sm:text-sm font-semibold text-[#1D1D1F]">
                                확정된 합주 ({upcomingConfirmed.length}건)
                            </h3>
                        </div>
                        {pastConfirmed.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setShowPastConfirmed(p => !p)}
                                className="text-[11px] sm:text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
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
                                    className={`px-3.5 py-2 rounded-2xl border text-left flex items-center space-x-2.5 shrink-0 transition-all ${
                                        selectedDate === res.date
                                            ? 'bg-white border-[#1D1D1F]/25 shadow-sm text-[#1D1D1F]'
                                            : 'bg-[#F5F5F7] border-transparent hover:bg-[#EBEBF0] text-[#1D1D1F]'
                                    }`}
                                >
                                    <span className="w-1.5 h-6 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></span>
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-[#1D1D1F] tabular-nums whitespace-nowrap">
                                            {helpers.formatKoreanDate(res.date)}{res.time ? ` · ${res.time}` : ''}
                                        </div>
                                        <div className="text-xs text-[#1D1D1F] truncate max-w-[180px]">{res.title}</div>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}

                    {showPastConfirmed && pastConfirmed.length > 0 && (
                        <div className="pt-2 border-t border-black/[0.06] flex flex-wrap gap-1.5">
                            {pastConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className="px-2.5 py-1 rounded-lg bg-[#F5F5F7] text-[11px] text-[#6E6E73] hover:text-[#1D1D1F] tabular-nums transition-colors"
                                >
                                    {shortDateLabel(res.date)} · {res.title}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* 2. 모드 스위치 + 인원별 필터 칩 */}
            <div className="apple-glass rounded-[22px] p-3 sm:p-4 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-2xl sm:rounded-full bg-[#F5F5F7] w-full sm:w-auto">
                        <button
                            type="button"
                            onClick={() => setIsCheckMode(false)}
                            className={`px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-full text-xs sm:text-sm font-medium transition-all flex items-center justify-center space-x-1.5 min-h-[42px] sm:min-h-[36px] ${
                                !isCheckMode ? 'bg-white text-[#1D1D1F] shadow-sm font-semibold' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                            }`}
                        >
                            <Icon name="eye" className="w-4 h-4" />
                            <span>다같이 보기</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleEnableCheckMode}
                            className={`px-4 py-2.5 sm:py-2 rounded-xl sm:rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center justify-center space-x-1.5 min-h-[42px] sm:min-h-[36px] ${
                                isCheckMode ? 'bg-[#6EE7B7] text-[#052E1E] shadow-sm' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                            }`}
                        >
                            <Icon name="check" className="w-4 h-4" />
                            <span>내 가능일 체크</span>
                        </button>
                    </div>

                    {!isCheckMode && (topInfo.topDates.length > 0 ? (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#86868B] shrink-0 mr-0.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                <span>추천</span>
                            </span>
                            {topInfo.topDates.slice(0, 3).map(dk => (
                                <button
                                    key={dk}
                                    type="button"
                                    onClick={() => jumpToDate(dk)}
                                    className="px-2 py-0.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] text-[11px] font-medium tabular-nums shrink-0 transition-colors"
                                >
                                    {shortDateLabel(dk)} <span className="text-[#86868B]">{topInfo.maxCount}명</span>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <span className="text-xs text-[#86868B] text-center sm:text-right">
                            내 가능일 체크를 눌러 가능한 날짜를 표시해 보세요
                        </span>
                    ))}
                </div>

                {participants.length > 0 && !isCheckMode && (
                    <div className="flex items-center gap-1.5 pt-2.5 border-t border-black/[0.06] overflow-x-auto pb-0.5 custom-scrollbar">
                        <button
                            type="button"
                            onClick={() => setFilterMember(null)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-all ${
                                !filterMember
                                    ? 'bg-[#1D1D1F] text-white'
                                    : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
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
                                        className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center space-x-1.5 transition-all ${
                                            isSelectedMember
                                                ? 'bg-[#1D1D1F] text-white'
                                                : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                                        }`}
                                    >
                                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }}></span>
                                        <span>{p.name}{isOwn ? ' (나)' : ''}</span>
                                        <span className={`text-[10px] tabular-nums ${isSelectedMember ? 'text-white/75' : 'text-[#86868B]'}`}>{p.count}일</span>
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
                                                confirmClearSelf ? 'bg-[#FF3B30] text-white' : 'text-[#86868B] hover:text-[#FF3B30]'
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

            {/* 3. 통합 캘린더 + 선택한 날짜 상세 카드 */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
                <div className="lg:col-span-8 space-y-2.5 sm:space-y-3">
                    {/* 캘린더 바로 위 시간대 선택 바 */}
                    {isSelfCheckedOnSelected ? (
                        <div
                            aria-label="선택한 날짜 가능 시간대 선택 바"
                            className="apple-glass rounded-[22px] px-3.5 py-3 sm:px-4 border-[#10B981]/30 space-y-2 animate-fade-in"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#047857] tabular-nums">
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
                                    className="text-[11px] font-medium text-[#86868B] hover:text-[#FF3B30] transition-colors shrink-0"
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
                                            className={`px-3 py-1.5 rounded-full text-xs font-medium min-h-[36px] transition-all ${
                                                active
                                                    ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold'
                                                    : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                                            }`}
                                        >
                                            {tp.label}
                                            {tp.id !== 'all' && <span className={`hidden sm:inline ml-1 text-[10px] ${active ? 'text-[#052E1E]/75' : 'text-[#86868B]'}`}>{tp.range}</span>}
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    onClick={() => setShowCustomInput(p => !p)}
                                    aria-pressed={showCustomInput || Boolean(selfTimePref.custom)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium min-h-[36px] transition-all ${
                                        showCustomInput || selfTimePref.custom
                                            ? 'bg-[#6EE7B7]/40 text-[#052E1E] font-semibold'
                                            : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#E8E8ED]'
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
                                        className="px-4 py-2 rounded-xl bg-[#6EE7B7] text-[#052E1E] text-xs font-semibold shrink-0 min-h-[40px] hover:bg-[#5EEAD4] transition-colors"
                                    >
                                        적용
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : isCheckMode ? (
                        <div className="apple-glass rounded-[20px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-[#6E6E73]">
                            <span>날짜를 누르거나 손가락으로 쭉 드래그해 체크하세요 (시간대는 여기에 뜹니다)</span>
                        </div>
                    ) : null}

                    <div className={STYLES.card}>
                        <div className="p-3.5 sm:p-5 border-b border-black/[0.06] flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-1.5 sm:space-x-2">
                                <button onClick={() => moveMonth(-1)} className="touch-target w-8 h-8 rounded-full bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] transition-colors flex items-center justify-center" aria-label="이전 달">
                                    <Icon name="chevron-left" className="w-4 h-4" />
                                </button>
                                <h3 className="text-base sm:text-lg font-semibold text-[#1D1D1F] min-w-[106px] sm:min-w-[120px] text-center tabular-nums tracking-tight">
                                    {viewDate.year}년 {viewDate.month + 1}월
                                </h3>
                                <button onClick={() => moveMonth(1)} className="touch-target w-8 h-8 rounded-full bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] transition-colors flex items-center justify-center" aria-label="다음 달">
                                    <Icon name="chevron-right" className="w-4 h-4" />
                                </button>
                            </div>
                            <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-full bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] text-xs font-medium transition-colors">
                                오늘
                            </button>
                        </div>

                        <div>
                            <div className="grid grid-cols-7 border-b border-[#E5E5EA] bg-[#FAFAFC]">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-[11px] sm:text-xs font-medium py-2 ${i === 0 ? 'text-[#FF3B30]' : 'text-[#86868B]'}`}>
                                        {d}
                                    </div>
                                ))}
                            </div>
                            <div className={`grid grid-cols-7 gap-px bg-[#E5E5EA] ${isCheckMode ? 'touch-none select-none' : ''}`}>
                                {paddedCells.map((cell, idx) => {
                                    if (!cell) return <div key={`empty-${idx}`} className="min-h-[72px] sm:min-h-[94px] bg-[#FAFAFC]"></div>;
                                    const dayRes = reservationsByDate[cell.dateKey] || [];
                                    const membersAtDate = Array.isArray(slots[cell.dateKey]) ? slots[cell.dateKey] : [];
                                    const availCount = membersAtDate.length;
                                    const isToday = cell.dateKey === todayKey;
                                    const isSunday = idx % 7 === 0;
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

                                    const heatBg = isFilteredMemberHere
                                        ? `${memberColorMap[filterMember] || '#6366f1'}12`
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
                                            className={`min-h-[72px] sm:min-h-[94px] px-1.5 py-1.5 sm:p-2.5 text-left flex flex-col justify-between transition-colors relative overflow-hidden ${isCheckMode ? 'touch-none select-none' : 'touch-manipulation'} ${
                                                isCheckMode
                                                    ? (isInDragStroke
                                                        ? (dragPreview.action === 'add'
                                                            ? 'bg-[#6EE7B7]/50 ring-2 ring-inset ring-[#10B981]'
                                                            : 'bg-[#FF3B30]/10 ring-2 ring-inset ring-[#FF3B30]/45')
                                                        : isCheckedByMe
                                                            ? (isInActiveBatch || isSelected
                                                                ? 'bg-[#6EE7B7]/32 ring-2 ring-inset ring-[#10B981]'
                                                                : 'bg-[#6EE7B7]/25 hover:bg-[#6EE7B7]/35')
                                                            : isSelected
                                                                ? 'bg-[#F5F5F7] ring-1 ring-inset ring-[#1D1D1F]/40'
                                                                : 'bg-white hover:bg-[#FAFAFC]')
                                                    : isSelected
                                                        ? 'bg-[#F5F5F7]/80 ring-2 ring-inset ring-[#1D1D1F]'
                                                        : isFilteredMemberHere
                                                            ? 'bg-white ring-1 ring-inset ring-[#1D1D1F]/25'
                                                            : 'bg-white hover:bg-[#FAFAFC]'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 w-full min-w-0">
                                                <span className={`text-xs sm:text-[13px] font-medium tabular-nums w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                                    isToday
                                                        ? 'bg-[#1D1D1F] text-white font-semibold'
                                                        : isSunday
                                                            ? 'text-[#FF3B30]'
                                                            : 'text-[#1D1D1F]'
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isCheckMode && isCheckedByMe ? (
                                                    <span className="w-4 h-4 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0">
                                                        <Icon name="check" className="w-2.5 h-2.5" />
                                                    </span>
                                                ) : isTopVoted ? (
                                                    <span
                                                        className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0 mr-0.5"
                                                        title="추천 합주일"
                                                        aria-label="추천 합주일"
                                                    ></span>
                                                ) : null}
                                            </div>

                                            <div className="space-y-0.5 mt-0.5 w-full overflow-hidden">
                                                {cellPrefLabel && (
                                                    <div className="text-[10px] font-semibold text-[#047857] truncate">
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
                                                        <span className="text-[10px] sm:text-[11px] font-medium text-[#6E6E73] tabular-nums shrink-0">
                                                            {availCount}명
                                                        </span>
                                                    </div>
                                                )}

                                                {dayRes.slice(0, 1).map(r => (
                                                    <div key={r.id} style={{ backgroundColor: security.sanitizeHexColor(r.color) }} className="text-[9px] sm:text-[10px] font-medium text-white px-1 py-0.5 rounded truncate tabular-nums">
                                                        {r.title}
                                                    </div>
                                                ))}
                                                {dayRes.length > 1 && (
                                                    <div className="text-[9px] sm:text-[10px] font-medium text-[#6E6E73] pl-0.5 tabular-nums">+{dayRes.length - 1}</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* 선택한 날짜 상세 카드 */}
                <div className="lg:col-span-4 lg:sticky lg:top-16">
                    <div className={`${STYLES.card} p-5 space-y-4`}>
                        <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-black/[0.06]">
                            <div>
                                <div className="text-[11px] text-[#86868B] mb-0.5">선택한 날짜</div>
                                <h4 className="text-base sm:text-lg font-semibold text-[#1D1D1F] tabular-nums tracking-tight">
                                    {helpers.formatKoreanDate(selectedDate)}
                                </h4>
                            </div>
                            {topInfo.topDates.includes(selectedDate) && (
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-[#F5F5F7] text-[#6E6E73] px-2.5 py-1 rounded-full shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                    <span>추천 · {topInfo.maxCount}명</span>
                                </span>
                            )}
                        </div>

                        {!isSelfCheckedOnSelected && (
                            <button
                                type="button"
                                onClick={() => {
                                    onRequireAuth('가능 날짜 체크', () => {
                                        onToggleSlot([selectedDate], 'add');
                                    });
                                }}
                                className="w-full py-3 px-4 rounded-2xl bg-[#F5F5F7] hover:bg-[#6EE7B7]/35 text-[#1D1D1F] text-xs sm:text-sm font-semibold flex items-center justify-center space-x-1.5 min-h-[44px] transition-all"
                            >
                                <Icon name="check" className="w-4 h-4 text-[#047857]" />
                                <span>이 날 가능으로 체크 (종일)</span>
                            </button>
                        )}

                        <div className={`space-y-2.5 ${!isSelfCheckedOnSelected ? 'pt-3.5 border-t border-black/[0.06]' : ''}`}>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="text-xs font-semibold text-[#6E6E73]">가능한 인원 ({selectedDateMembers.length}명)</span>
                                {dateTimeSummary.bestLabel && (
                                    <span className="text-[11px] font-medium text-[#6E6E73]">
                                        추천 · {dateTimeSummary.bestLabel}
                                    </span>
                                )}
                            </div>

                            {selectedDateMembers.length === 0 ? (
                                <p className="text-xs text-[#86868B] py-1">아직 가능으로 체크한 인원이 없습니다.</p>
                            ) : (
                                <div className="space-y-1.5">
                                    {selectedDateMembers.map(memberName => {
                                        const pref = helpers.getMemberTimePref(slots, selectedDate, memberName);
                                        const timeText = helpers.formatMemberTimePref(pref);
                                        const color = memberColorMap[memberName] || helpers.getColorForKey(memberName);
                                        const isOwn = security.isOwner(memberName, currentUser);
                                        return (
                                            <div key={memberName} className="px-3.5 py-2.5 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-2 text-xs">
                                                <span className="flex items-center space-x-2 min-w-0">
                                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(color) }}></span>
                                                    <span className="font-medium text-[#1D1D1F] truncate">{memberName}{isOwn ? ' (나)' : ''}</span>
                                                </span>
                                                <span className="text-[11px] font-medium text-[#6E6E73] bg-white border border-black/[0.05] px-2.5 py-0.5 rounded-full shrink-0">
                                                    {timeText}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="space-y-3 pt-3.5 border-t border-black/[0.06]">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-[#6E6E73]">이 날 확정된 합주 ({selectedDateConfirmed.length}건)</span>
                            </div>

                            {selectedDateConfirmed.length > 0 && (
                                <div className="space-y-2">
                                    {selectedDateConfirmed.map(res => {
                                        const canManage = security.isOwner(res.createdBy || res.name, currentUser);
                                        return (
                                            <div key={res.id} className="p-3 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-2">
                                                <div className="flex items-center space-x-2.5 min-w-0">
                                                    <div className="w-1.5 h-8 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></div>
                                                    <div className="min-w-0">
                                                        <div className="text-xs sm:text-sm font-semibold text-[#1D1D1F] truncate">{res.title}</div>
                                                        <div className="text-[11px] text-[#6E6E73] tabular-nums">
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
                                                            className="touch-target p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.06] transition-colors flex items-center justify-center"
                                                        >
                                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onDeleteReservation(res.id)}
                                                            aria-label="일정 삭제"
                                                            className="touch-target p-2 rounded-lg text-[#6E6E73] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors flex items-center justify-center"
                                                        >
                                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-[#86868B] px-2 py-0.5 rounded-full bg-white shrink-0">작성자 전용</span>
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
