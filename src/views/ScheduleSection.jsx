import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { CALENDAR_DAYS, TIME_PRESETS, STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const ScheduleSection = React.memo(({
    server,
    serverName,
    reservations,
    schedule,
    currentUser,
    isServerOwner = false,
    isCheckMode: controlledCheckMode,
    onChangeCheckMode,
    finishCheckRef,
    selectedDate: controlledDate,
    onSelectDate,
    onConfirmReservation,
    onEditReservation,
    onDeleteReservation,
    onToggleSlot,
    onSetMemberTime,
    onRemoveSelf,
    onRequireAuth,
    onOpenStudioFinder,
    onOpenSettlement,
    addToast
}) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [internalCheckMode, setInternalCheckMode] = useState(false);
    const isCheckMode = controlledCheckMode !== undefined ? controlledCheckMode : internalCheckMode;
    const setIsCheckMode = (next) => {
        const val = typeof next === 'function' ? next(isCheckMode) : next;
        setInternalCheckMode(val);
        if (onChangeCheckMode) onChangeCheckMode(val);
    };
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

        const cancelDrag = () => {
            const st = dragRef.current;
            if (!st.active) return;
            st.active = false;
            st.dates = [];
            st.set = new Set();
            setDragPreview(null);
        };

        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', finishDrag);
        window.addEventListener('pointercancel', cancelDrag);
        return () => {
            if (skipTimerRef.current) clearTimeout(skipTimerRef.current);
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', finishDrag);
            window.removeEventListener('pointercancel', cancelDrag);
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
    const myCheckedCount = useMemo(() => {
        if (!currentUser?.name) return 0;
        return participants.find(p => p.name === currentUser.name)?.count || 0;
    }, [participants, currentUser?.name]);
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
            handleFinishCheckMode();
            return;
        }
        onRequireAuth('가능 날짜 체크', () => {
            setFilterMember(null);
            setIsCheckMode(true);
        });
    };

    const handleFinishCheckMode = () => {
        if (currentUser?.name && isSelfCheckedOnSelected && showCustomInput) {
            const clean = security.clampText(customTimeDraft.trim(), 30);
            if (clean !== (selfTimePref.custom || '')) {
                const currPresets = (selfTimePref.presets || []).filter(p => p !== 'all');
                if (!clean && currPresets.length === 0) {
                    onSetMemberTime(activeTimeTargets, { presets: ['all'], custom: '' });
                } else {
                    onSetMemberTime(activeTimeTargets, { presets: currPresets, custom: clean });
                }
            }
        }
        setBatchTimeDates([]);
        setIsCheckMode(false);
        if (addToast) {
            addToast(
                myCheckedCount > 0
                    ? `내 가능일 ${myCheckedCount}일 체크를 완료했습니다.`
                    : '가능일 체크를 완료했습니다.'
            );
        }
    };

    if (finishCheckRef) {
        finishCheckRef.current = handleFinishCheckMode;
    }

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

    const handleShareReservation = async (res) => {
        const shareUrl = typeof window !== 'undefined'
            ? `${window.location.origin}${helpers.buildServerPath(server, 'schedule')}`
            : '';
        const text = [
            `[합주 일정] ${res.title}`,
            `· 일시: ${helpers.formatKoreanDate(res.date)}${res.time ? ` ${res.time}` : ''}`,
            res.location || res.room ? `· 장소: ${[res.location, res.room].filter(Boolean).join(' · ')}` : '',
            res.doorCode ? `· 출입/방 비번: ${res.doorCode}` : '',
            res.mapUrl ? `· 지도: ${res.mapUrl}` : '',
            shareUrl ? `· 바로가기: ${shareUrl}` : ''
        ].filter(Boolean).join('\n');
        const ok = await helpers.copyText(text);
        if (addToast) {
            addToast(ok ? '합주 일정이 복사되었습니다. 단톡방에 붙여넣어 공유하세요!' : '복사에 실패했습니다.');
        }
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
                    <div className="flex items-center gap-2">
                        {onOpenStudioFinder && (
                            <button
                                type="button"
                                onClick={onOpenStudioFinder}
                                className="px-3 py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] text-xs font-medium flex items-center space-x-1 transition-all active:scale-[0.98]"
                            >
                                <Icon name="map" className="w-3.5 h-3.5 text-[#047857]" />
                                <span>합주실 찾기</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleOpenConfirmForSelected}
                            className="px-3 py-2 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] text-xs font-medium flex items-center space-x-1 transition-all active:scale-[0.98]"
                        >
                            <Icon name="plus" className="w-3.5 h-3.5" />
                            <span>합주 확정</span>
                        </button>
                        {isCheckMode ? (
                            <button
                                type="button"
                                onClick={handleFinishCheckMode}
                                className="px-5 py-2.5 rounded-xl bg-[#052E1E] hover:bg-black text-[#6EE7B7] text-sm font-semibold flex items-center space-x-1.5 shadow-sm transition-all active:scale-[0.98]"
                            >
                                <Icon name="check" className="w-4 h-4" />
                                <span>체크 완료{myCheckedCount > 0 ? ` (${myCheckedCount}일)` : ''}</span>
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleEnableCheckMode}
                                className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}
                            >
                                <Icon name="check" className="w-4 h-4" />
                                <span>내 가능일 체크</span>
                            </button>
                        )}
                    </div>
                }
            />

            {/* 1. 상단 고정: 확정된 합주 일정 (1단 카드 + 내부 1px 구분선) */}
            {(upcomingConfirmed.length > 0 || pastConfirmed.length > 0) && (
                <div className="apple-glass rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 space-y-2">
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
                        <div className="divide-y divide-black/[0.06] border-t border-black/[0.06]">
                            {upcomingConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className={`w-full py-2 text-left flex items-center justify-between gap-3 transition-opacity hover:opacity-80 ${
                                        selectedDate === res.date ? 'font-semibold text-[#1D1D1F]' : 'text-[#1D1D1F]'
                                    }`}
                                >
                                    <span className="flex items-center space-x-2 min-w-0">
                                        <span className="w-1.5 h-4 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></span>
                                        <span className="text-xs sm:text-sm truncate">{res.title}</span>
                                        {(res.location || res.room) && (
                                            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#047857] font-medium truncate max-w-[200px]">
                                                <Icon name="map-pin" className="w-3 h-3 shrink-0" />
                                                <span className="truncate">{res.location}</span>
                                                {res.room && (
                                                    <span className="px-1.5 py-0.5 rounded bg-[#6EE7B7]/35 text-[#052E1E] text-[10px] font-semibold shrink-0">
                                                        {res.room}
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                    </span>
                                    <span className={`text-xs tabular-nums whitespace-nowrap shrink-0 ${
                                        selectedDate === res.date ? 'text-[#047857] font-semibold' : 'text-[#6E6E73]'
                                    }`}>
                                        {helpers.formatKoreanDate(res.date)}{res.time ? ` · ${res.time}` : ''}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}

                    {showPastConfirmed && pastConfirmed.length > 0 && (
                        <div className="pt-2 border-t border-black/[0.06] flex flex-wrap gap-x-3 gap-y-1">
                            {pastConfirmed.map(res => (
                                <button
                                    key={res.id}
                                    type="button"
                                    onClick={() => jumpToDate(res.date)}
                                    className="text-[11px] text-[#86868B] hover:text-[#1D1D1F] tabular-nums transition-colors"
                                >
                                    {shortDateLabel(res.date)} · {res.title}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* 2. 모드 스위치(애플 세그먼트 필) + 인원별 필터 스트립 */}
            <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="inline-flex p-1 rounded-full bg-[#E8E8ED]/85">
                        <button
                            type="button"
                            onClick={() => setIsCheckMode(false)}
                            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm transition-all flex items-center space-x-1.5 ${
                                !isCheckMode
                                    ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm'
                                    : 'text-[#6E6E73] hover:text-[#1D1D1F] font-medium'
                            }`}
                        >
                            <Icon name="eye" className="w-3.5 h-3.5" />
                            <span>다같이 보기</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleEnableCheckMode}
                            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm transition-all flex items-center space-x-1.5 ${
                                isCheckMode
                                    ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold shadow-sm'
                                    : 'text-[#6E6E73] hover:text-[#1D1D1F] font-medium'
                            }`}
                        >
                            <Icon name="check" className="w-3.5 h-3.5" />
                            <span>내 가능일 체크</span>
                        </button>
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar">
                        {onOpenStudioFinder && !isCheckMode && (
                            <button
                                type="button"
                                onClick={onOpenStudioFinder}
                                className="sm:hidden inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-full bg-white border border-black/[0.08] text-xs font-medium text-[#6E6E73] shrink-0"
                            >
                                <Icon name="map" className="w-3.5 h-3.5 text-[#047857]" />
                                <span>합주실</span>
                            </button>
                        )}
                        {!isCheckMode && (
                            <button
                                type="button"
                                onClick={handleOpenConfirmForSelected}
                                className="sm:hidden inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-full bg-white border border-black/[0.08] text-xs font-medium text-[#6E6E73] shrink-0"
                            >
                                <Icon name="plus" className="w-3 h-3" />
                                <span>합주 확정</span>
                            </button>
                        )}
                        {!isCheckMode && (topInfo.topDates.length > 0 ? (
                            <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#86868B] shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                    <span>최다</span>
                                </span>
                                {topInfo.topDates.slice(0, 3).map(dk => (
                                    <button
                                        key={dk}
                                        type="button"
                                        onClick={() => jumpToDate(dk)}
                                        className="px-2.5 py-1 rounded-full bg-white border border-black/[0.06] hover:border-[#10B981]/50 text-[#1D1D1F] text-[11px] font-medium tabular-nums shrink-0 transition-colors"
                                    >
                                        {shortDateLabel(dk)} <span className="text-[#047857] font-semibold">{topInfo.maxCount}명</span>
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <span className="text-xs text-[#86868B]">
                                내 가능일 체크를 눌러 가능한 날짜를 표시해 보세요
                            </span>
                        ))}
                    </div>
                </div>

                {participants.length > 0 && !isCheckMode && (
                    <div className="flex items-center gap-3 py-1 overflow-x-auto custom-scrollbar text-xs">
                        <button
                            type="button"
                            onClick={() => setFilterMember(null)}
                            className={`shrink-0 py-1 transition-colors ${
                                !filterMember
                                    ? 'font-semibold text-[#1D1D1F] underline underline-offset-4 decoration-2'
                                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                            }`}
                        >
                            전체 ({participants.length})
                        </button>
                        {participants.map(p => {
                            const isSelectedMember = filterMember === p.name;
                            const isOwn = security.isOwner(p.name, currentUser);
                            return (
                                <div key={p.name} className="inline-flex items-center shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setFilterMember(isSelectedMember ? null : p.name)}
                                        className={`inline-flex items-center space-x-1.5 transition-colors ${
                                            isSelectedMember
                                                ? 'font-semibold text-[#1D1D1F] bg-black/[0.06] px-2 py-1 rounded-md'
                                                : 'text-[#6E6E73] hover:text-[#1D1D1F] py-1'
                                        }`}
                                    >
                                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }}></span>
                                        <span>{p.name}{isOwn ? ' (나)' : ''}</span>
                                        <span className="text-[11px] text-[#86868B] tabular-nums">{p.count}일</span>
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
                                            className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium transition-colors ${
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
                            className="apple-glass rounded-2xl px-3.5 py-3 sm:px-4 border-[#10B981]/30 space-y-2 animate-fade-in"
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
                                            className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] transition-all ${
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
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] transition-all ${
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
                        <div className="apple-glass rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-[#6E6E73]">
                            <span>날짜를 누르거나 손가락으로 쭉 드래그해 체크하세요 (시간대는 여기에 뜹니다)</span>
                        </div>
                    ) : null}

                    <div className={STYLES.card}>
                        <div className="p-3.5 sm:p-5 border-b border-black/[0.06] flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-1.5 sm:space-x-2">
                                <button onClick={() => moveMonth(-1)} className="touch-target w-8 h-8 rounded-lg bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] transition-colors flex items-center justify-center" aria-label="이전 달">
                                    <Icon name="chevron-left" className="w-4 h-4" />
                                </button>
                                <h3 className="text-base sm:text-lg font-semibold text-[#1D1D1F] min-w-[106px] sm:min-w-[120px] text-center tabular-nums tracking-tight">
                                    {viewDate.year}년 {viewDate.month + 1}월
                                </h3>
                                <button onClick={() => moveMonth(1)} className="touch-target w-8 h-8 rounded-lg bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] transition-colors flex items-center justify-center" aria-label="다음 달">
                                    <Icon name="chevron-right" className="w-4 h-4" />
                                </button>
                            </div>
                            <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-lg bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED] text-xs font-medium transition-colors">
                                오늘
                            </button>
                        </div>

                        <div className="p-2 sm:p-3">
                            <div className="grid grid-cols-7 mb-1.5">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-[11px] sm:text-xs font-semibold py-1.5 ${i === 0 ? 'text-[#FF3B30]' : i === 6 ? 'text-[#0284C7]' : 'text-[#86868B]'}`}>
                                        {d}
                                    </div>
                                ))}
                            </div>
                            <div className={`grid grid-cols-7 gap-1 sm:gap-1.5 ${isCheckMode ? 'touch-none select-none' : ''}`}>
                                {paddedCells.map((cell, idx) => {
                                    if (!cell) return <div key={`empty-${idx}`} className="min-h-[68px] sm:min-h-[86px] rounded-xl bg-[#FAFAFC]/50"></div>;
                                    const dayRes = reservationsByDate[cell.dateKey] || [];
                                    const membersAtDate = Array.isArray(slots[cell.dateKey]) ? slots[cell.dateKey] : [];
                                    const availCount = membersAtDate.length;
                                    const isToday = cell.dateKey === todayKey;
                                    const isSunday = idx % 7 === 0;
                                    const isSaturday = idx % 7 === 6;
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

                                    // 4단계 인원 밀도 히트맵 배경 (다같이 보기)
                                    let heatBg = undefined;
                                    if (isFilteredMemberHere) {
                                        heatBg = `${memberColorMap[filterMember] || '#6366f1'}1C`;
                                    } else if (!isCheckMode && !filterMember && availCount > 0) {
                                        const ratio = topInfo.maxCount > 0 ? availCount / topInfo.maxCount : 0;
                                        if (ratio >= 0.85) heatBg = 'rgba(110, 231, 183, 0.42)';
                                        else if (ratio >= 0.5) heatBg = 'rgba(110, 231, 183, 0.24)';
                                        else heatBg = 'rgba(110, 231, 183, 0.12)';
                                    }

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
                                            className={`min-h-[68px] sm:min-h-[86px] p-1.5 sm:p-2 rounded-xl text-left flex flex-col justify-between transition-all relative overflow-hidden ${isCheckMode ? 'touch-none select-none' : 'touch-manipulation active:scale-[0.97]'} ${
                                                isCheckMode
                                                    ? (isInDragStroke
                                                        ? (dragPreview.action === 'add'
                                                            ? 'bg-[#6EE7B7]/55 ring-2 ring-[#10B981]'
                                                            : 'bg-[#FF3B30]/12 ring-2 ring-[#FF3B30]/50')
                                                        : isCheckedByMe
                                                            ? (isInActiveBatch || isSelected
                                                                ? 'bg-[#6EE7B7]/38 ring-2 ring-[#10B981]'
                                                                : 'bg-[#6EE7B7]/25 hover:bg-[#6EE7B7]/35')
                                                            : isSelected
                                                                ? 'bg-[#F5F5F7] ring-1.5 ring-[#1D1D1F]/50'
                                                                : 'bg-[#FAFAFC] hover:bg-[#F2F2F7]')
                                                    : isSelected
                                                        ? 'ring-2 ring-[#1D1D1F] shadow-sm bg-[#F5F5F7]/70'
                                                        : isFilteredMemberHere
                                                            ? 'ring-1 ring-[#1D1D1F]/25'
                                                            : 'bg-[#FAFAFC]/85 hover:bg-[#F2F2F7]'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 w-full min-w-0">
                                                <span className={`text-xs sm:text-[13px] font-semibold tabular-nums w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                                    isToday
                                                        ? 'bg-[#1D1D1F] text-white'
                                                        : isSunday
                                                            ? 'text-[#FF3B30]'
                                                            : isSaturday
                                                                ? 'text-[#0284C7]'
                                                                : 'text-[#1D1D1F]'
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isCheckMode && isCheckedByMe ? (
                                                    <span className="w-4 h-4 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0">
                                                        <Icon name="check" className="w-2.5 h-2.5" />
                                                    </span>
                                                ) : !isCheckMode && !filterMember && availCount > 0 ? (
                                                    <span className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                                                        isTopVoted ? 'bg-[#052E1E] text-[#6EE7B7]' : 'bg-white/80 text-[#047857]'
                                                    }`}>
                                                        {availCount}
                                                    </span>
                                                ) : null}
                                            </div>

                                            <div className="space-y-0.5 mt-1 w-full overflow-hidden">
                                                {cellPrefLabel && (
                                                    <div className="text-[10px] font-semibold text-[#047857] truncate">
                                                        {cellPrefLabel}
                                                    </div>
                                                )}

                                                {dayRes.slice(0, 1).map(r => (
                                                    <div key={r.id} style={{ backgroundColor: security.sanitizeHexColor(r.color) }} className="text-[9px] sm:text-[10px] font-semibold text-white px-1.5 py-0.5 rounded-md truncate tabular-nums">
                                                        {r.room ? `${r.room} · ${r.title}` : r.title}
                                                    </div>
                                                ))}
                                                {dayRes.length > 1 && (
                                                    <div className="text-[9px] font-medium text-[#6E6E73] pl-0.5 tabular-nums">+{dayRes.length - 1}</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        {isCheckMode && (
                            <div className="px-3.5 py-3 sm:px-5 sm:py-3.5 border-t border-black/[0.06] bg-[#ECFDF5]/60 rounded-b-2xl flex items-center justify-between gap-3 animate-fade-in">
                                <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-semibold text-[#052E1E] tabular-nums">
                                        {myCheckedCount > 0
                                            ? `내 가능일 ${myCheckedCount}일 선택됨`
                                            : '가능한 날짜를 눌러 체크하세요'}
                                    </div>
                                    <div className="text-[11px] text-[#047857] truncate">
                                        선택한 날짜는 자동 저장되며 완료를 누르면 다같이 보기로 돌아갑니다.
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleFinishCheckMode}
                                    className="px-5 py-2.5 rounded-xl bg-[#052E1E] hover:bg-black text-[#6EE7B7] text-xs sm:text-sm font-bold inline-flex items-center space-x-1.5 shrink-0 transition-all active:scale-95 shadow-sm"
                                >
                                    <Icon name="check" className="w-4 h-4" />
                                    <span>완료</span>
                                </button>
                            </div>
                        )}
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
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] shrink-0">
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
                                className="w-full py-3 px-4 rounded-xl border border-black/[0.08] bg-[#FAFAFC] hover:bg-[#6EE7B7]/25 text-[#1D1D1F] text-xs sm:text-sm font-semibold flex items-center justify-center space-x-1.5 min-h-[44px] transition-all"
                            >
                                <Icon name="check" className="w-4 h-4 text-[#047857]" />
                                <span>이 날 가능으로 체크 (종일)</span>
                            </button>
                        )}

                        <div className="space-y-2.5">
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
                                <div className="divide-y divide-black/[0.06] border-y border-black/[0.06]">
                                    {selectedDateMembers.map(memberName => {
                                        const pref = helpers.getMemberTimePref(slots, selectedDate, memberName);
                                        const timeText = helpers.formatMemberTimePref(pref);
                                        const color = memberColorMap[memberName] || helpers.getColorForKey(memberName);
                                        const isOwn = security.isOwner(memberName, currentUser);
                                        return (
                                            <div key={memberName} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                                                <span className="flex items-center space-x-2 min-w-0">
                                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: security.sanitizeHexColor(color) }}></span>
                                                    <span className="font-medium text-[#1D1D1F] truncate">{memberName}{isOwn ? ' (나)' : ''}</span>
                                                </span>
                                                <span className="text-xs font-medium text-[#6E6E73] tabular-nums shrink-0">
                                                    {timeText}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="space-y-3 pt-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-[#6E6E73]">이 날 확정된 합주 ({selectedDateConfirmed.length}건)</span>
                            </div>

                            {selectedDateConfirmed.length > 0 && (
                                <div className="space-y-2.5">
                                    {selectedDateConfirmed.map(res => {
                                        const canManage = security.isOwner(res.createdBy || res.name, currentUser) || isServerOwner;
                                        const st = res.settlement;
                                        const paidCount = st && Array.isArray(st.participants) ? st.participants.filter(p => p.paid).length : 0;
                                        const totalP = st && Array.isArray(st.participants) ? st.participants.length : 0;
                                        return (
                                            <div key={res.id} className="p-3 rounded-2xl bg-[#F5F5F7] space-y-2">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex items-start space-x-2.5 min-w-0">
                                                        <div className="w-1.5 h-8 rounded-full shrink-0 mt-0.5" style={{ backgroundColor: security.sanitizeHexColor(res.color) }}></div>
                                                        <div className="min-w-0">
                                                            <div className="text-xs sm:text-sm font-semibold text-[#1D1D1F] truncate">{res.title}</div>
                                                            <div className="text-[11px] text-[#6E6E73] tabular-nums flex items-center gap-1 mt-0.5">
                                                                <Icon name="clock" className="w-3 h-3 shrink-0" />
                                                                <span>{res.time || '시간 미정'} · {res.name}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center space-x-0.5 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleShareReservation(res)}
                                                            aria-label="일정 텍스트 복사"
                                                            title="단톡방 공유용 복사"
                                                            className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#047857] hover:bg-white transition-colors"
                                                        >
                                                            <Icon name="copy" className="w-3.5 h-3.5" />
                                                        </button>
                                                        {canManage && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onEditReservation(res)}
                                                                    aria-label="일정 수정"
                                                                    className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-white transition-colors"
                                                                >
                                                                    <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onDeleteReservation(res.id)}
                                                                    aria-label="일정 삭제"
                                                                    className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors"
                                                                >
                                                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>

                                                {(res.location || res.room || res.doorCode) && (
                                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                        {res.location && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white text-[#1D1D1F] font-medium">
                                                                <Icon name="map-pin" className="w-3 h-3 text-[#047857]" />
                                                                <span>{res.location}</span>
                                                            </span>
                                                        )}
                                                        {res.room && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#6EE7B7]/45 text-[#052E1E] font-bold">
                                                                <Icon name="door-open" className="w-3 h-3" />
                                                                <span>{res.room}</span>
                                                            </span>
                                                        )}
                                                        {res.doorCode && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white text-[#6E6E73] font-mono">
                                                                <Icon name="key-round" className="w-3 h-3" />
                                                                <span>{res.doorCode}</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                    {onOpenSettlement && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenSettlement(res)}
                                                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#6EE7B7]/30 text-[11px] font-semibold text-[#052E1E] border border-black/[0.06] transition-colors"
                                                        >
                                                            <Icon name="wallet" className="w-3 h-3 text-[#047857]" />
                                                            <span>
                                                                {st?.perPerson > 0
                                                                    ? `정산 ${st.perPerson.toLocaleString()}원 (${paidCount}/${totalP})`
                                                                    : '합주비 정산'}
                                                            </span>
                                                        </button>
                                                    )}
                                                    {res.mapUrl && (
                                                        <a
                                                            href={res.mapUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-white hover:bg-black/[0.05] text-[11px] font-medium text-[#047857] border border-black/[0.06] no-underline transition-colors"
                                                        >
                                                            <Icon name="navigation" className="w-3 h-3" />
                                                            <span>지도 열기</span>
                                                        </a>
                                                    )}
                                                </div>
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
