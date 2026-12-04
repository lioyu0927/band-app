import React, { useState, useEffect, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { CALENDAR_DAYS, STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const CoordinationSection = React.memo(({
    coordinations,
    newestGroupId,
    currentUser,
    onAddGroup,
    onDeleteGroup,
    onAddMember,
    onQuickAddSelf,
    onDeleteMember,
    onSetSlot,
    onNotifyOwnOnly,
    onGoToReservation
}) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [activeGroupId, setActiveGroupId] = useState(() => coordinations[0]?.id || null);
    const [activeMemberName, setActiveMemberName] = useState(null);
    const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState(null);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [inspectedDate, setInspectedDate] = useState(null);

    const activeGroup = coordinations.find(g => g.id === activeGroupId) || null;
    const currentMember = activeGroup?.members?.find(m => m.name === activeMemberName);
    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    useEffect(() => {
        if (newestGroupId && coordinations.some(g => g.id === newestGroupId)) {
            setActiveGroupId(newestGroupId);
            setActiveMemberName(null);
            setInspectedDate(null);
        }
    }, [newestGroupId]);

    useEffect(() => {
        if (!activeGroupId && coordinations.length > 0) {
            setActiveGroupId(coordinations[0].id);
        } else if (activeGroupId && !coordinations.some(g => g.id === activeGroupId)) {
            setActiveGroupId(coordinations[0]?.id || null);
            setActiveMemberName(null);
        }
    }, [coordinations, activeGroupId]);

    useEffect(() => {
        if (activeMemberName && !security.isOwner(activeMemberName, currentUser)) {
            setActiveMemberName(null);
        }
    }, [currentUser, activeMemberName]);

    useEffect(() => {
        if (!confirmDeleteGroupId) return;
        const t = setTimeout(() => setConfirmDeleteGroupId(null), 4000);
        return () => clearTimeout(t);
    }, [confirmDeleteGroupId]);

    const groupMaxCount = useMemo(() => {
        if (!activeGroup) return 0;
        let max = 0;
        Object.entries(activeGroup.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members) && members.length > max) {
                max = members.length;
            }
        });
        return max;
    }, [activeGroup]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    const isSelfInActiveGroup = Boolean(
        currentUser?.name && activeGroup?.members?.some(m => m.name === currentUser.name)
    );
    const isActiveGroupCreator = Boolean(activeGroup && security.isOwner(activeGroup.createdBy, currentUser));

    return (
        <section className="animate-fade-in">
            <SectionHeader
                title="팀원 합주 날짜 조율"
                icon="layout-grid"
                action={
                    <button onClick={onAddGroup} className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}>
                        <Icon name="plus-circle" className="w-4 h-4" />
                        <span>새 팀 추가</span>
                    </button>
                }
            />
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 lg:gap-8">
                <div className="lg:col-span-1 space-y-4">
                    {coordinations.length === 0 ? (
                        <div className="p-6 rounded-[2rem] bg-zinc-900/70 border border-dashed border-zinc-800 text-center">
                            <p className="text-xs font-normal text-zinc-400 mb-3">등록된 팀이 없습니다</p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonAccent} px-4 py-2.5 text-xs`}>+ 첫 팀 만들기</button>
                        </div>
                    ) : coordinations.map(g => {
                        const canDeleteTeam = security.isOwner(g.createdBy, currentUser);
                        const confirming = confirmDeleteGroupId === g.id;
                        return (
                            <div
                                key={g.id}
                                onClick={() => { setActiveGroupId(g.id); setActiveMemberName(null); setInspectedDate(null); }}
                                tabIndex="0"
                                role="button"
                                onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveGroupId(g.id); setActiveMemberName(null); setInspectedDate(null); } }}
                                className={`p-5 sm:p-6 rounded-[2rem] cursor-pointer border-2 transition-all ${activeGroupId === g.id ? 'border-zinc-200 bg-zinc-900 shadow-xl scale-[1.02]' : 'border-zinc-800/80 bg-zinc-900/60 hover:border-zinc-700'}`}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="font-medium text-zinc-100 truncate text-lg">{g.name}</div>
                                        <div className="text-xs text-zinc-400 font-medium mt-1">
                                            {g.members?.length || 0}명 참여{g.createdBy ? ` · ${g.createdBy}` : ''}
                                        </div>
                                    </div>
                                    {canDeleteTeam && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (!confirming) {
                                                    setConfirmDeleteGroupId(g.id);
                                                    return;
                                                }
                                                setConfirmDeleteGroupId(null);
                                                onDeleteGroup(g.id);
                                            }}
                                            aria-label={`${g.name} 팀 삭제`}
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 transition-colors ${confirming ? 'bg-[#FF453A] text-white' : 'text-zinc-400 hover:text-[#FF453A] hover:bg-[#FF453A]/10'}`}
                                        >
                                            {confirming ? '정말 삭제' : '삭제'}
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}

                    {activeGroup && (
                        <div className="animate-fade-in bg-zinc-900/80 backdrop-blur-md p-5 sm:p-7 rounded-[2rem] border border-zinc-800 shadow-sm mt-4">
                            <div className="flex justify-between items-center mb-4">
                                <h4 className={STYLES.label}>모드 선택 및 멤버</h4>
                                <button onClick={() => onAddMember(activeGroupId)} className="text-xs font-medium text-zinc-200 hover:underline">+ 멤버 초대</button>
                            </div>
                            <div className="space-y-2.5">
                                <button
                                    onClick={() => setActiveMemberName(null)}
                                    className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === null ? 'bg-zinc-100 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                >
                                    <Icon name="eye" className="w-4 h-4 mr-3 shrink-0" />
                                    <span className="text-sm font-medium">전체 현황 보기</span>
                                </button>

                                {currentUser && !isSelfInActiveGroup && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onQuickAddSelf(activeGroupId);
                                            setActiveMemberName(currentUser.name);
                                        }}
                                        className="w-full flex items-center justify-center space-x-2 p-3 rounded-xl bg-[#6EE7B7]/15 hover:bg-[#6EE7B7]/25 border border-[#6EE7B7]/35 text-[#6EE7B7] text-xs font-medium transition-all"
                                    >
                                        <Icon name="user-plus" className="w-4 h-4" />
                                        <span>내 이름 추가 ({currentUser.name})</span>
                                    </button>
                                )}

                                <div className="h-px bg-zinc-800 my-2"></div>
                                {(!activeGroup.members || activeGroup.members.length === 0) ? (
                                    <p className="text-xs text-zinc-500 font-normal text-center py-3">
                                        [+ 멤버 초대]를 눌러 팀원을 추가해 보세요.
                                    </p>
                                ) : activeGroup.members.map(m => {
                                    const isOwnMember = security.isOwner(m.name, currentUser);
                                    const canRemoveMember = isOwnMember || isActiveGroupCreator;
                                    const isActive = activeMemberName === m.name;
                                    return (
                                        <div key={m.name} className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!isOwnMember) {
                                                        onNotifyOwnOnly(m.name);
                                                        return;
                                                    }
                                                    setActiveMemberName(m.name);
                                                }}
                                                className={`flex-1 min-w-0 flex items-center justify-between p-3.5 rounded-xl cursor-pointer transition-all text-left ${
                                                    isActive
                                                        ? 'bg-zinc-200 text-zinc-950 shadow-lg'
                                                        : isOwnMember
                                                            ? 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-200'
                                                            : 'bg-zinc-900/60 text-zinc-500 hover:bg-zinc-800/50'
                                                }`}
                                            >
                                                <span className="flex items-center min-w-0">
                                                    <span className="w-3 h-3 rounded-full mr-3 border-2 border-zinc-900 shrink-0" style={{ backgroundColor: security.sanitizeHexColor(m.color) }}></span>
                                                    <span className="text-sm font-medium truncate">{m.name}{isOwnMember ? ' (나)' : ''}</span>
                                                </span>
                                                {!isOwnMember && <Icon name="lock" className="w-3.5 h-3.5 text-zinc-600 shrink-0 ml-1" />}
                                            </button>
                                            {canRemoveMember && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (activeMemberName === m.name) setActiveMemberName(null);
                                                        onDeleteMember(activeGroupId, m.name);
                                                    }}
                                                    aria-label={`${m.name} 멤버 삭제`}
                                                    title="멤버 삭제"
                                                    className="p-2.5 rounded-xl bg-zinc-900/70 hover:bg-[#FF453A]/15 text-zinc-500 hover:text-[#FF453A] transition-colors shrink-0"
                                                >
                                                    <Icon name="x" className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <div className="lg:col-span-3">
                    {activeGroup ? (
                        <div className={`${STYLES.card} p-5 sm:p-8 relative select-none`}>
                            <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
                                <div className="flex items-center space-x-2">
                                    <button onClick={() => moveMonth(-1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="이전 달">
                                        <Icon name="chevron-left" className="w-4 h-4" />
                                    </button>
                                    <h3 className="text-base sm:text-lg font-medium text-zinc-100 min-w-[115px] text-center">
                                        {viewDate.year}년 {viewDate.month + 1}월
                                    </h3>
                                    <button onClick={() => moveMonth(1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="다음 달">
                                        <Icon name="chevron-right" className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => { const n = new Date(); setViewDate({ year: n.getFullYear(), month: n.getMonth() }); }} className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 text-xs font-medium transition-colors">
                                        오늘
                                    </button>
                                </div>
                                {activeMemberName ? (
                                    <span className="text-xs font-medium text-zinc-100 bg-zinc-800 border border-zinc-700 px-3.5 py-1.5 rounded-full">
                                        {activeMemberName}님 가능한 날짜를 클릭해 체크하세요
                                    </span>
                                ) : (
                                    <span className="text-xs font-medium text-zinc-400 bg-zinc-800/80 px-3.5 py-1.5 rounded-full">
                                        왼쪽에서 본인 이름을 눌러 가능한 날짜를 체크하세요
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 mb-2">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-red-400/80' : 'text-zinc-400'}`}>{d}</div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                                {cells.map((cell, idx) => {
                                    if (!cell) return <div key={`c-empty-${idx}`} className="min-h-[68px] sm:min-h-[84px] rounded-2xl bg-zinc-950/20"></div>;
                                    const membersAtDate = activeGroup.slots?.[cell.dateKey] || [];
                                    const count = membersAtDate.length;
                                    const total = activeGroup.members?.length || 1;
                                    const isSelectedByCurrent = Boolean(activeMemberName && membersAtDate.includes(activeMemberName));
                                    const isTopVoted = !activeMemberName && groupMaxCount > 0 && count === groupMaxCount;
                                    const isToday = cell.dateKey === todayKey;
                                    const heatBg = count > 0 ? `rgba(16, 185, 129, ${Math.min(0.65, 0.16 + (count / total) * 0.45)})` : undefined;

                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            aria-pressed={activeMemberName ? isSelectedByCurrent : undefined}
                                            aria-label={
                                                activeMemberName
                                                    ? `${helpers.formatKoreanDate(cell.dateKey)}, ${activeMemberName} ${isSelectedByCurrent ? '체크됨' : '미체크'}. 클릭해 전환`
                                                    : `${helpers.formatKoreanDate(cell.dateKey)}, ${count}명 가능${count > 0 ? `: ${membersAtDate.join(', ')}` : ''}`
                                            }
                                            onClick={() => {
                                                setInspectedDate(cell.dateKey);
                                                if (activeMemberName) {
                                                    onSetSlot(activeGroupId, cell.dateKey, activeMemberName, isSelectedByCurrent ? 'remove' : 'add');
                                                }
                                            }}
                                            style={
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? { backgroundColor: security.sanitizeHexColor(currentMember?.color) } : undefined)
                                                    : (heatBg ? { backgroundColor: heatBg } : undefined)
                                            }
                                            className={`min-h-[68px] sm:min-h-[84px] p-1.5 sm:p-2 rounded-2xl border-2 text-left flex flex-col justify-between transition-all touch-manipulation overflow-hidden ${
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? 'border-white/90 text-white shadow-lg scale-[1.02]' : 'bg-zinc-950/50 border-zinc-800/80 hover:border-zinc-600 text-zinc-200')
                                                    : (isTopVoted ? 'border-emerald-300 shadow-lg shadow-emerald-500/20 text-white' : count > 0 ? 'border-emerald-500/40 text-zinc-100 hover:border-emerald-400' : 'bg-zinc-950/45 border-zinc-800/80 text-zinc-300 hover:border-zinc-700')
                                            }`}
                                            title={count > 0 ? `${count}명 가능: ${membersAtDate.join(', ')}` : '가능 인원 없음'}
                                        >
                                            <div className="flex items-center justify-between gap-0.5 sm:gap-1 w-full min-w-0">
                                                <span className={`text-[11px] sm:text-xs font-medium tabular-nums w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center shrink-0 ${
                                                    isToday && !isSelectedByCurrent ? 'bg-[#F5F5F7] text-black font-medium' : ''
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isTopVoted && (
                                                    <span className="text-[9px] sm:text-[11px] font-semibold bg-[#6EE7B7] text-[#042117] px-1 sm:px-1.5 py-0.5 rounded-full leading-none shrink-0" aria-label="최다 가능 날짜">
                                                        <span className="sm:hidden">★</span>
                                                        <span className="hidden sm:inline">최다</span>
                                                    </span>
                                                )}
                                                {activeMemberName && isSelectedByCurrent && (
                                                    <Icon name="check" className="w-4 h-4 text-white shrink-0" />
                                                )}
                                            </div>
                                            <div className="w-full">
                                                {!activeMemberName && count > 0 && (
                                                    <div className="text-xs font-medium text-[#6EE7B7] tabular-nums">{count}명 가능</div>
                                                )}
                                                {activeMemberName && !isSelectedByCurrent && count > 0 && (
                                                    <div className="text-[11px] font-medium text-[#A1A1A6] tabular-nums">{count}명 체크</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="mt-6 pt-5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                                <div className="text-xs font-medium text-zinc-400">
                                    {inspectedDate ? (
                                        <span>
                                            <strong className="text-zinc-100">{helpers.formatKoreanDate(inspectedDate)}</strong>:{' '}
                                            {(activeGroup.slots?.[inspectedDate] || []).length > 0
                                                ? `${(activeGroup.slots[inspectedDate]).join(', ')} (${activeGroup.slots[inspectedDate].length}명 가능)`
                                                : '아직 체크한 멤버가 없습니다.'}
                                        </span>
                                    ) : (
                                        <span>날짜를 클릭하면 가능한 멤버 목록을 확인할 수 있습니다.</span>
                                    )}
                                </div>
                                {onGoToReservation && (
                                    <button onClick={onGoToReservation} className="text-xs font-medium text-[#6EE7B7] hover:text-[#A7F3D0] hover:underline">
                                        추천 날짜 예약하러 가기 →
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="min-h-[340px] lg:h-[500px] flex flex-col items-center justify-center text-center bg-zinc-900/70 backdrop-blur-md rounded-3xl sm:rounded-[3rem] border-2 border-dashed border-zinc-800 p-6 sm:p-8">
                            <div className="p-4 bg-[#6EE7B7]/12 border border-[#6EE7B7]/25 text-[#6EE7B7] rounded-2xl mb-4">
                                <Icon name="layout-grid" className="w-8 h-8" />
                            </div>
                            <h3 className="text-lg font-medium text-zinc-100 mb-2">합주 일정을 맞출 팀을 선택하거나 새로 만드세요</h3>
                            <p className="text-sm text-zinc-400 font-normal mb-6 max-w-md leading-relaxed">
                                ① 팀 만들기 → ② 멤버 추가 → ③ 본인 계정으로 가능한 날짜를 체크하면 가장 많이 겹치는 날짜가 자동으로 추천됩니다.
                            </p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonAccent} px-6 py-3.5`}>
                                + 첫 팀 만들기
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
});
