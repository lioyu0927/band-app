import React, { useState, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { GLOBAL_ACCOUNT_SERVER_ID } from '../utils/auth.js';

/**
 * 어드민 통합 계정 & 서버 멤버십 관리 패널
 */
export const AdminUsersPanel = React.memo(({
    globalAccounts = [],
    serverMembers = [],
    servers = [],
    onRemoveFromServer,
    onAddToServer,
    onDeleteAccount
}) => {
    const [search, setSearch] = useState('');
    const [filterMode, setFilterMode] = useState('all'); // 'all' | 'global' | 'legacy'
    const [confirmDeleteUser, setConfirmDeleteUser] = useState(null);
    const [assignServerByUser, setAssignServerByUser] = useState({});
    const [busyKey, setBusyKey] = useState('');

    const serverMap = useMemo(
        () => Object.fromEntries((servers || []).map(s => [String(s.id), s])),
        [servers]
    );

    const users = useMemo(() => {
        const map = new Map();
        const ensure = (name) => {
            if (!map.has(name)) {
                map.set(name, {
                    name,
                    hasGlobalAccount: false,
                    globalId: null,
                    createdAt: 0,
                    memberships: [],
                    ownerOf: []
                });
            }
            return map.get(name);
        };

        (globalAccounts || []).forEach(row => {
            if (!row?.name) return;
            const entry = ensure(String(row.name));
            entry.hasGlobalAccount = true;
            entry.globalId = row.id;
            const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
            if (ts && (!entry.createdAt || ts < entry.createdAt)) entry.createdAt = ts;
        });

        (serverMembers || []).forEach(row => {
            if (!row?.name || !row?.server_id || String(row.server_id) === GLOBAL_ACCOUNT_SERVER_ID) return;
            const entry = ensure(String(row.name));
            const sid = String(row.server_id);
            if (!entry.memberships.some(m => m.serverId === sid)) {
                entry.memberships.push({
                    rowId: row.id,
                    serverId: sid,
                    serverName: serverMap[sid]?.name || sid,
                    serverCode: serverMap[sid]?.code || ''
                });
            }
            const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
            if (ts && (!entry.createdAt || ts < entry.createdAt)) entry.createdAt = ts;
        });

        (servers || []).forEach(srv => {
            if (srv?.ownerName) {
                const entry = ensure(String(srv.ownerName));
                if (!entry.ownerOf.includes(String(srv.id))) {
                    entry.ownerOf.push(String(srv.id));
                }
            }
        });

        return Array.from(map.values()).sort((a, b) => {
            if (a.hasGlobalAccount !== b.hasGlobalAccount) return a.hasGlobalAccount ? -1 : 1;
            if (b.memberships.length !== a.memberships.length) return b.memberships.length - a.memberships.length;
            return a.name.localeCompare(b.name, 'ko');
        });
    }, [globalAccounts, serverMembers, servers, serverMap]);

    const filteredUsers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter(u => {
            if (filterMode === 'global' && !u.hasGlobalAccount) return false;
            if (filterMode === 'legacy' && u.hasGlobalAccount) return false;
            if (!q) return true;
            return (
                u.name.toLowerCase().includes(q) ||
                u.memberships.some(m => m.serverName.toLowerCase().includes(q) || m.serverCode.toLowerCase().includes(q))
            );
        });
    }, [users, search, filterMode]);

    const globalLinkedCount = users.filter(u => u.hasGlobalAccount).length;
    const totalMemberships = (serverMembers || []).filter(m => String(m.server_id || '') !== GLOBAL_ACCOUNT_SERVER_ID).length;

    return (
        <div className="space-y-5 animate-fade-in">
            {/* 상단 요약 KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-1.5">
                        <span>전체 고유 사용자</span>
                        <Icon name="users" className="w-4 h-4 text-[#047857]" />
                    </div>
                    <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums">{users.length}명</div>
                    <div className="text-[11px] text-[#86868B] mt-0.5">전역 계정 + 서버별 멤버 통합</div>
                </div>
                <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-1.5">
                        <span>통합 계정 연동</span>
                        <Icon name="user-check" className="w-4 h-4 text-indigo-500" />
                    </div>
                    <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums">
                        {globalLinkedCount}명 <span className="text-xs font-normal text-[#86868B]">/ 미연동 {Math.max(0, users.length - globalLinkedCount)}명</span>
                    </div>
                    <div className="text-[11px] text-[#86868B] mt-0.5">로비 로그인 시 자동 연동</div>
                </div>
                <div className="apple-glass rounded-[22px] p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-[#6E6E73] mb-1.5">
                        <span>서버 가입 멤버십</span>
                        <Icon name="server" className="w-4 h-4 text-sky-600" />
                    </div>
                    <div className="text-2xl font-semibold text-[#1D1D1F] tabular-nums">{totalMemberships}건</div>
                    <div className="text-[11px] text-[#86868B] mt-0.5">전체 서버 참여 관계 합계</div>
                </div>
            </div>

            {/* 사용자 목록 카드 */}
            <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-semibold text-[#1D1D1F]">계정 · 서버 소속 관리 ({filteredUsers.length}명)</h3>
                        <p className="text-xs text-[#6E6E73] mt-0.5">사용자의 가입 서버를 바로 추가·제거하거나 계정을 정리할 수 있습니다.</p>
                    </div>
                    <div className="inline-flex p-1 rounded-full bg-[#F5F5F7]">
                        {[
                            { id: 'all', label: `전체 (${users.length})` },
                            { id: 'global', label: `통합 연동 (${globalLinkedCount})` },
                            { id: 'legacy', label: `미연동 (${Math.max(0, users.length - globalLinkedCount)})` }
                        ].map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFilterMode(tab.id)}
                                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                                    filterMode === tab.id ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="relative">
                    <input
                        type="text"
                        className={`${STYLES.input} pl-10`}
                        placeholder="사용자 이름, 가입 서버명 또는 서버 코드 검색..."
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#86868B]">
                        <Icon name="search" className="w-4 h-4" />
                    </span>
                </div>

                {filteredUsers.length === 0 ? (
                    <div className="py-10 text-center rounded-2xl bg-[#F5F5F7] text-xs text-[#86868B]">
                        조건에 일치하는 사용자가 없습니다.
                    </div>
                ) : (
                    <div className="space-y-3">
                        {filteredUsers.map(u => {
                            const availableServers = (servers || []).filter(
                                s => !u.memberships.some(m => m.serverId === String(s.id))
                            );
                            const selectedAssignId = assignServerByUser[u.name] || (availableServers[0]?.id || '');
                            const isConfirmDel = confirmDeleteUser === u.name;
                            const createdLabel = u.createdAt
                                ? new Date(u.createdAt).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
                                : '';

                            return (
                                <div key={u.name} className="p-4 rounded-2xl bg-[#F5F5F7] space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center space-x-3 min-w-0">
                                            <span
                                                className="w-9 h-9 rounded-xl text-white text-sm font-bold flex items-center justify-center shrink-0"
                                                style={{ backgroundColor: helpers.getColorForKey(u.name) }}
                                            >
                                                {u.name.slice(0, 1)}
                                            </span>
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="text-sm font-bold text-[#1D1D1F] truncate">{u.name}</span>
                                                    {u.hasGlobalAccount ? (
                                                        <span className="px-2 py-0.5 rounded-full bg-[#6EE7B7] text-[#052E1E] text-[10px] font-semibold">
                                                            통합 계정
                                                        </span>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded-full bg-white text-[#6E6E73] text-[10px] font-medium border border-black/[0.06]">
                                                            기존 서버 계정
                                                        </span>
                                                    )}
                                                    {u.ownerOf.length > 0 && (
                                                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                                                            <Icon name="crown" className="w-2.5 h-2.5 text-amber-500" />
                                                            <span>서버장 {u.ownerOf.length}</span>
                                                        </span>
                                                    )}
                                                    {createdLabel && (
                                                        <span className="text-[11px] text-[#86868B]">{createdLabel} 가입</span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-[#6E6E73] mt-0.5">
                                                    소속 서버 {u.memberships.length}개
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            {availableServers.length > 0 && onAddToServer && (
                                                <div className="flex items-center gap-1 bg-white rounded-full p-1 border border-black/[0.06]">
                                                    <select
                                                        aria-label={`${u.name} 서버 추가 선택`}
                                                        value={selectedAssignId}
                                                        onChange={e => setAssignServerByUser(prev => ({ ...prev, [u.name]: e.target.value }))}
                                                        className="text-xs bg-transparent pl-2 pr-1 py-1 text-[#1D1D1F] outline-none max-w-[130px]"
                                                    >
                                                        {availableServers.map(s => (
                                                            <option key={s.id} value={s.id}>{s.name}</option>
                                                        ))}
                                                    </select>
                                                    <button
                                                        type="button"
                                                        disabled={busyKey === `add:${u.name}`}
                                                        onClick={async () => {
                                                            const targetSrv = serverMap[String(selectedAssignId)];
                                                            if (!targetSrv) return;
                                                            setBusyKey(`add:${u.name}`);
                                                            try {
                                                                await onAddToServer(targetSrv, u.name);
                                                            } finally {
                                                                setBusyKey('');
                                                            }
                                                        }}
                                                        className="px-2.5 py-1 rounded-full bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[11px] font-semibold transition-colors disabled:opacity-50"
                                                    >
                                                        + 배정
                                                    </button>
                                                </div>
                                            )}

                                            {onDeleteAccount && (
                                                <button
                                                    type="button"
                                                    disabled={busyKey === `del:${u.name}`}
                                                    onClick={async () => {
                                                        if (!isConfirmDel) {
                                                            setConfirmDeleteUser(u.name);
                                                            setTimeout(() => setConfirmDeleteUser(cur => (cur === u.name ? null : cur)), 4000);
                                                            return;
                                                        }
                                                        setConfirmDeleteUser(null);
                                                        setBusyKey(`del:${u.name}`);
                                                        try {
                                                            await onDeleteAccount(u.name);
                                                        } finally {
                                                            setBusyKey('');
                                                        }
                                                    }}
                                                    className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center space-x-1 transition-colors ${
                                                        isConfirmDel
                                                            ? 'bg-[#FF3B30] text-white font-semibold'
                                                            : 'bg-white hover:bg-[#FF3B30]/10 text-[#6E6E73] hover:text-[#FF3B30]'
                                                    }`}
                                                >
                                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                    <span>{isConfirmDel ? '정말 삭제' : '계정 삭제'}</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* 소속 서버 칩 목록 */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {u.memberships.length === 0 ? (
                                            <span className="text-[11px] text-[#86868B] px-2 py-1">가입된 서버 없음</span>
                                        ) : (
                                            u.memberships.map(m => {
                                                const isOwnerHere = u.ownerOf.includes(m.serverId);
                                                return (
                                                    <span
                                                        key={m.serverId}
                                                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-white border border-black/[0.06] text-xs text-[#1D1D1F]"
                                                    >
                                                        {isOwnerHere && <Icon name="crown" className="w-3 h-3 text-amber-500" />}
                                                        <span className="font-medium">{m.serverName}</span>
                                                        {m.serverCode && <span className="font-mono text-[10px] text-[#86868B]">#{m.serverCode}</span>}
                                                        {onRemoveFromServer && (
                                                            <button
                                                                type="button"
                                                                title={`${m.serverName}에서 제거`}
                                                                aria-label={`${u.name}을(를) ${m.serverName}에서 제거`}
                                                                onClick={() => onRemoveFromServer(m.serverId, m.serverName, u.name)}
                                                                className="p-0.5 rounded-full text-[#86868B] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors"
                                                            >
                                                                <Icon name="x" className="w-3 h-3" />
                                                            </button>
                                                        )}
                                                    </span>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
});

/**
 * 어드민 DB 무결성 자동 진단 & 원클릭 정리 카드
 */
export const AdminDbIntegrityCard = React.memo(({
    issues = [],
    isCleaning = false,
    onRescan,
    onCleanupAll
}) => {
    const cleanableIssues = issues.filter(i => i.cleanable);
    const healthy = issues.length === 0;

    return (
        <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        healthy ? 'bg-[#6EE7B7]/40 text-[#052E1E]' : 'bg-amber-100 text-amber-800'
                    }`}>
                        <Icon name={healthy ? 'check-circle-2' : 'alert-triangle'} className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-base font-semibold text-[#1D1D1F]">DB 무결성 자동 진단</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                healthy ? 'bg-[#6EE7B7] text-[#052E1E]' : 'bg-amber-100 text-amber-800'
                            }`}>
                                {healthy ? '정상 100%' : `점검 항목 ${issues.length}건`}
                            </span>
                        </div>
                        <p className="text-xs text-[#6E6E73] mt-0.5">
                            고아 레코드, 삭제된 서버의 잔여 메타, 빈 싫어요 데이터를 실시간 검사합니다.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onRescan}
                        className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs inline-flex items-center space-x-1`}
                    >
                        <Icon name="refresh-cw" className="w-3.5 h-3.5" />
                        <span>재검사</span>
                    </button>
                    {cleanableIssues.length > 0 && onCleanupAll && (
                        <button
                            type="button"
                            disabled={isCleaning}
                            onClick={onCleanupAll}
                            className="px-4 py-2 rounded-full bg-[#052E1E] hover:bg-black text-[#6EE7B7] text-xs font-semibold inline-flex items-center space-x-1.5 transition-colors disabled:opacity-50"
                        >
                            <Icon name="sparkles" className="w-3.5 h-3.5" />
                            <span>{isCleaning ? '정리 중...' : `이상 데이터 ${cleanableIssues.length}건 자동 정리`}</span>
                        </button>
                    )}
                </div>
            </div>

            {healthy ? (
                <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#6EE7B7]/60 text-xs text-[#047857] font-medium flex items-center gap-2">
                    <Icon name="check" className="w-4 h-4 shrink-0" />
                    <span>모든 테이블의 서버 참조 무결성과 메타 레코드가 깨끗합니다.</span>
                </div>
            ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                    {issues.map(item => (
                        <div key={item.key} className="p-3 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0 flex items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                    item.cleanable ? 'bg-[#FF3B30]/10 text-[#FF3B30]' : 'bg-amber-100 text-amber-800'
                                }`}>
                                    {item.tag}
                                </span>
                                <code className="text-[11px] font-mono text-[#6E6E73] shrink-0">{item.table}</code>
                                <span className="text-[#1D1D1F] truncate">{item.message}</span>
                            </div>
                            <span className="text-[10px] text-[#86868B] shrink-0">
                                {item.cleanable ? '자동 정리 가능' : '수동 확인'}
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
});
