import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ServerAvatar } from '../components/ServerAvatar.jsx';
import { NotificationCenter } from '../components/NotificationCenter.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';
import { supabaseClient } from '../config/supabase.js';

export const ServerLobbyView = React.memo(({
    servers,
    dbStatus,
    isRefreshing,
    onRefresh,
    onEnterServer,
    onCreateServer,
    onAdminAccess,
    onOpenFeedback,
    notifications = [],
    unreadNotifCount = 0,
    joinedServers = [],
    onSelectNotification,
    onMarkAllNotifsRead,
    onToggleMuteServer
}) => {
    const [serverName, setServerName] = useState('');
    const [passcode, setPasscode] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [showPasscode, setShowPasscode] = useState(false);
    const [createError, setCreateError] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [accountRefreshTick, setAccountRefreshTick] = useState(0);
    const fileInputRef = useRef(null);
    const accountMenuRef = useRef(null);

    useEffect(() => {
        if (!accountMenuOpen) return;
        const onDown = (e) => {
            if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
                setAccountMenuOpen(false);
            }
        };
        const onKey = (e) => { if (e.key === 'Escape') setAccountMenuOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('touchstart', onDown, { passive: true });
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('touchstart', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [accountMenuOpen]);

    const activeAccounts = useMemo(() => {
        const list = [];
        const seen = new Set();
        const serverMap = Object.fromEntries((servers || []).map(s => [String(s.id), s]));

        // 1) 현재 로그인 유지 중인 서버 계정 우선
        (servers || []).forEach(srv => {
            try {
                const raw = localStorage.getItem(`band_s_${srv.id}_current_user`);
                const parsed = raw ? JSON.parse(raw) : null;
                if (parsed?.name) {
                    const sid = String(srv.id);
                    seen.add(sid);
                    list.push({ serverId: sid, serverName: srv.name, userName: String(parsed.name), server: srv });
                }
            } catch {}
        });

        // 2) 참여 서버 기록에서 확인된 계정 보강
        (joinedServers || []).forEach(js => {
            const sid = String(js.serverId || '');
            if (!sid || seen.has(sid) || !js.userName) return;
            try {
                const raw = localStorage.getItem(`band_s_${sid}_current_user`);
                const parsed = raw ? JSON.parse(raw) : null;
                if (!parsed?.name) return;
                seen.add(sid);
                list.push({
                    serverId: sid,
                    serverName: serverMap[sid]?.name || js.serverName || sid,
                    userName: String(parsed.name),
                    server: serverMap[sid] || null
                });
            } catch {}
        });

        return list;
    }, [servers, joinedServers, accountRefreshTick]);

    const primaryAccount = activeAccounts[0] || null;

    const handleLogoutServerAccount = (sid) => {
        try {
            localStorage.removeItem(`band_s_${sid}_current_user`);
        } catch {}
        setAccountRefreshTick(t => t + 1);
    };

    const handleAvatarPick = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const compressed = await helpers.compressImageFile(file, 240, 0.82);
            const clean = security.sanitizeAvatarUrl(compressed);
            if (!clean) {
                setCreateError('이미지 용량이 너무 크거나 지원하지 않는 형식입니다.');
                return;
            }
            setAvatarUrl(clean);
            setCreateError('');
        } catch (err) {
            setCreateError(err?.message || '이미지를 불러오지 못했습니다.');
        }
    };

    const handleCreateSubmit = async (e) => {
        if (e) e.preventDefault();
        const name = security.clampText(serverName.trim(), 40);
        if (!name && passcode && onAdminAccess) {
            if (!security.allowRate('admin_attempt', 8, 60000)) {
                setCreateError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
                return;
            }
            const ok = await security.verifyAdminPasscode(passcode);
            if (ok) {
                setPasscode('');
                setCreateError('');
                onAdminAccess();
                return;
            }
        }
        if (!name) {
            setCreateError('서버 제목을 입력해 주세요.');
            return;
        }
        if (passcode && passcode.length < 4) {
            setCreateError('입장 비밀번호를 설정하려면 4자리 이상 입력하거나 비워두세요.');
            return;
        }
        setIsCreating(true);
        setCreateError('');
        try {
            const res = await onCreateServer(name, { passcode, avatarUrl });
            if (res && res.error) {
                setCreateError(res.error);
            } else {
                setServerName('');
                setPasscode('');
                setAvatarUrl('');
            }
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-[#F5F5F7]">
            {/* Apple.com/kr 스타일 48px 상단 바 */}
            <header className="sticky top-0 z-30 apple-globalnav">
                <div className="max-w-[1024px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                        <span className="w-6 h-6 rounded-lg bg-[#6EE7B7] text-[#052E1E] flex items-center justify-center shrink-0">
                            <Icon name="mic-2" className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[13px] font-semibold text-[#1D1D1F] tracking-tight">SYNC ON</span>
                    </div>
                    <div className="flex items-center space-x-1.5 sm:space-x-2">
                        <NotificationCenter
                            notifications={notifications}
                            unreadCount={unreadNotifCount}
                            joinedServers={joinedServers}
                            onSelectNotification={onSelectNotification}
                            onMarkAllRead={onMarkAllNotifsRead}
                            onToggleMuteServer={onToggleMuteServer}
                        />

                        <div ref={accountMenuRef} className="relative">
                            {primaryAccount ? (
                                <button
                                    type="button"
                                    onClick={() => setAccountMenuOpen(p => !p)}
                                    aria-expanded={accountMenuOpen}
                                    aria-label={`내 아이디: ${primaryAccount.userName}`}
                                    title={`${primaryAccount.userName} (${primaryAccount.serverName})`}
                                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 h-8 rounded-lg bg-[#6EE7B7]/30 hover:bg-[#6EE7B7]/45 text-[#052E1E] text-[12px] font-semibold transition-colors max-w-[116px] sm:max-w-[150px]"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                                    <span className="truncate">{primaryAccount.userName}</span>
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setAccountMenuOpen(p => !p)}
                                    aria-expanded={accountMenuOpen}
                                    className="inline-flex items-center px-2.5 py-1 h-8 rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[12px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                                >
                                    게스트
                                </button>
                            )}

                            {accountMenuOpen && (
                                <div className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.08] shadow-xl shadow-black/[0.1] p-3 z-50 animate-zoom-in">
                                    {activeAccounts.length === 0 ? (
                                        <div className="py-2 text-center space-y-1">
                                            <p className="text-xs font-semibold text-[#1D1D1F]">로그인된 아이디가 없습니다</p>
                                            <p className="text-[11px] text-[#86868B]">아래 서버에 입장해 간편 로그인하면 상단에 내 아이디가 표시됩니다.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between text-[11px] text-[#6E6E73] pb-1.5 border-b border-black/[0.06]">
                                                <span className="font-semibold">로그인 중인 서버 아이디</span>
                                                <span className="tabular-nums">{activeAccounts.length}개</span>
                                            </div>
                                            <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                                                {activeAccounts.map(acc => (
                                                    <div key={acc.serverId} className="p-2 rounded-xl bg-[#F5F5F7] flex items-center justify-between gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setAccountMenuOpen(false);
                                                                if (acc.server) onEnterServer(acc.server);
                                                            }}
                                                            className="min-w-0 text-left flex-1"
                                                        >
                                                            <div className="text-xs font-semibold text-[#1D1D1F] truncate">{acc.userName}</div>
                                                            <div className="text-[10px] text-[#86868B] truncate">{acc.serverName}</div>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleLogoutServerAccount(acc.serverId)}
                                                            className="px-2 py-1 rounded-lg bg-white hover:bg-[#E8E8ED] text-[10px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] shrink-0"
                                                        >
                                                            로그아웃
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {onOpenFeedback && (
                            <button
                                type="button"
                                onClick={onOpenFeedback}
                                className="inline-flex items-center space-x-1 px-2.5 sm:px-3 py-1.5 h-8 rounded-lg bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[12px] font-semibold transition-all active:scale-95"
                            >
                                <Icon name="message-square-plus" className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">의견함</span>
                            </button>
                        )}
                    </div>
                </div>
            </header>

            <main id="main-content" tabIndex="-1" className="flex-grow outline-none max-w-[1024px] w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 animate-fade-in">
                {/* Apple.com/kr 스타일 센터 히어로 타이포그래피 */}
                <div className="text-center mb-10 sm:mb-12">
                    <h1 className="text-3xl sm:text-5xl font-semibold text-[#1D1D1F] tracking-[-0.03em] leading-tight">
                        밴드 서버 선택
                    </h1>
                    <p className="text-sm sm:text-base text-[#6E6E73] mt-2.5 font-normal">
                        우리 밴드의 공간을 선택하거나 새로 만드세요.
                    </p>
                </div>

                {/* 새 서버 만들기 (심플 화이트 카드) */}
                <section aria-labelledby="create-server-heading" className="apple-glass rounded-2xl p-5 sm:p-7 mb-10">
                    <div className="flex items-center justify-between gap-2 mb-3">
                        <h2 id="create-server-heading" className="text-xs font-semibold text-[#6E6E73] tracking-tight">새 서버 만들기</h2>
                        {avatarUrl && (
                            <button
                                type="button"
                                onClick={() => setAvatarUrl('')}
                                className="text-[11px] text-[#86868B] hover:text-[#FF3B30] transition-colors"
                            >
                                사진 제거
                            </button>
                        )}
                    </div>
                    <form onSubmit={handleCreateSubmit} noValidate className="space-y-2.5">
                        <div className="flex items-center gap-3">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleAvatarPick}
                                className="hidden"
                            />
                            <ServerAvatar
                                server={{ id: 'new', name: serverName || '+', avatarUrl }}
                                size="md"
                                editable
                                onClick={() => fileInputRef.current?.click()}
                            />
                            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2.5">
                                <div className="md:col-span-5">
                                    <input
                                        id="create-server-name"
                                        type="text"
                                        aria-label="새 서버 제목"
                                        maxLength={40}
                                        className={STYLES.input}
                                        placeholder="서버 제목 (예: 홍대 직장인 밴드)"
                                        value={serverName}
                                        onChange={e => { setServerName(e.target.value); if (createError) setCreateError(''); }}
                                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleCreateSubmit(); } }}
                                    />
                                </div>
                                <div className="md:col-span-4 relative">
                                    <input
                                        id="create-server-passcode"
                                        type={showPasscode ? 'text' : 'password'}
                                        aria-label="입장 비밀번호 (선택)"
                                        maxLength={64}
                                        className={`${STYLES.input} pr-11`}
                                        placeholder="비밀번호 (선택 · 4자 이상)"
                                        value={passcode}
                                        onChange={e => {
                                            const val = e.target.value;
                                            setPasscode(val);
                                            if (createError) setCreateError('');
                                            if (!serverName.trim() && val.length === 6 && onAdminAccess) {
                                                security.verifyAdminPasscode(val).then((ok) => {
                                                    if (ok) {
                                                        setPasscode('');
                                                        setCreateError('');
                                                        onAdminAccess();
                                                    }
                                                });
                                            }
                                        }}
                                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleCreateSubmit(); } }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPasscode(p => !p)}
                                        aria-label={showPasscode ? '비밀번호 숨기기' : '비밀번호 보기'}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#86868B] hover:text-[#1D1D1F]"
                                    >
                                        <Icon name={showPasscode ? 'eye-off' : 'eye'} className="w-4 h-4" />
                                    </button>
                                </div>
                                <div className="md:col-span-3">
                                    <button type="submit" disabled={isCreating} className={`w-full ${STYLES.buttonAccent} px-5 py-3 flex items-center justify-center space-x-1.5`}>
                                        <Icon name="plus" className="w-4 h-4" />
                                        <span>{isCreating ? '생성 중...' : '서버 만들기'}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </form>
                    {createError && <p role="alert" className="text-xs text-[#FF3B30] mt-2 ml-0.5">{createError}</p>}
                </section>

                {/* 서버 목록 */}
                <section aria-labelledby="server-list-heading" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex items-center space-x-2.5">
                            <h2 id="server-list-heading" className="text-sm font-semibold text-[#1D1D1F]">서버 목록 ({servers.length})</h2>
                            {dbStatus === 'connected' && (
                                <span className="inline-flex items-center space-x-1.5 text-xs text-[#6E6E73]">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true"></span>
                                    <span>실시간 동기화</span>
                                </span>
                            )}
                        </div>
                        <div className="flex items-center space-x-2">
                            {supabaseClient && (
                                <button
                                    type="button"
                                    onClick={onRefresh}
                                    disabled={isRefreshing}
                                    className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-white border border-black/[0.06] text-xs text-[#6E6E73] hover:text-[#1D1D1F] transition-colors disabled:opacity-50"
                                >
                                    <Icon name="refresh-cw" className="w-3 h-3" />
                                    <span>{isRefreshing ? '불러오는 중' : '새로고침'}</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {dbStatus === 'loading' && servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <p className="text-sm text-[#6E6E73]">서버 목록을 불러오는 중입니다...</p>
                        </div>
                    ) : servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <p className="text-sm text-[#6E6E73]">아직 만들어진 서버가 없습니다. 위에서 첫 밴드 서버를 만들어 보세요.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {servers.map((srv, idx) => {
                                const locked = Boolean(srv.isLocked || srv.passcodeHash);
                                const href = helpers.buildServerPath(srv, 'home');
                                return (
                                    <a
                                        key={srv.id}
                                        href={href}
                                        style={{ '--stagger': idx }}
                                        onMouseMove={e => {
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                                            e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                                        }}
                                        onClick={e => {
                                            if (!helpers.isPlainLeftClick(e)) return;
                                            e.preventDefault();
                                            onEnterServer(srv);
                                        }}
                                        className="group apple-bento-card interactive-card stagger-item rounded-2xl p-5 flex items-center justify-between gap-3 cursor-pointer text-left no-underline"
                                    >
                                        <div className="flex items-center space-x-3.5 min-w-0">
                                            <ServerAvatar server={srv} size="md" />
                                            <div className="min-w-0">
                                                <div className="flex items-center space-x-1.5">
                                                    <span className="text-base font-semibold text-[#1D1D1F] truncate">{srv.name}</span>
                                                    {locked && (
                                                        <span className="inline-flex items-center text-[#86868B] shrink-0" title="비밀번호 보호 서버">
                                                            <Icon name="lock" className="w-3.5 h-3.5" />
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-[#86868B] mt-0.5 truncate">
                                                    {locked ? '비밀번호 입력 후 입장' : '입장하기'}
                                                </div>
                                            </div>
                                        </div>
                                        <Icon name="chevron-right" className="w-4 h-4 text-[#86868B] group-hover:text-[#047857] group-hover:translate-x-0.5 transition-all shrink-0" />
                                    </a>
                                );
                            })}
                        </div>
                    )}
                </section>
            </main>

            <footer className="border-t border-[#D2D2D7] py-7 safe-bottom text-center text-[#86868B]">
                <div className="max-w-[1024px] mx-auto px-4 sm:px-6 flex flex-col items-center gap-1.5 text-[12px] font-normal">
                    <p>SYNC ON · 모든 뮤지션을 위하여.</p>
                    <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#86868B]">
                        <span>made by lio yu</span>
                        <span aria-hidden="true">·</span>
                        <a
                            href="https://www.instagram.com/lioyu0927/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-[#047857] hover:underline transition-colors"
                        >
                            @lioyu0927
                        </a>
                    </p>
                </div>
            </footer>
        </div>
    );
});
