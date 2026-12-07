import React, { useState, useRef, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ServerAvatar } from '../components/ServerAvatar.jsx';
import { NotificationCenter } from '../components/NotificationCenter.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';
import { supabaseClient } from '../config/supabase.js';

export const ServerLobbyView = React.memo(({
    servers = [],
    globalUser = null,
    isLoadingMemberships = false,
    dbStatus,
    isRefreshing,
    onRefresh,
    onGlobalLogin,
    onGlobalLogout,
    onJoinServerByCode,
    onLeaveServer,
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
    // 로그인 게이트 상태
    const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
    const [loginName, setLoginName] = useState('');
    const [loginPassword, setLoginPassword] = useState('');
    const [showLoginPw, setShowLoginPw] = useState(false);
    const [authError, setAuthError] = useState('');
    const [authSuggestSignup, setAuthSuggestSignup] = useState(false);
    const [isAuthenticating, setIsAuthenticating] = useState(false);

    // 로그인 후 로비 액션 탭 ('join' | 'create')
    const [actionTab, setActionTab] = useState('join');

    // 서버 코드 참여 상태
    const [joinCode, setJoinCode] = useState('');
    const [joinError, setJoinError] = useState('');
    const [isJoining, setIsJoining] = useState(false);

    // 새 서버 만들기 상태
    const [serverName, setServerName] = useState('');
    const [passcode, setPasscode] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [showPasscode, setShowPasscode] = useState(false);
    const [createError, setCreateError] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    // 상단 계정 드롭다운
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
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

    // 어드민 6자리 패스코드 확인 헬퍼
    const tryAdminPasscode = async (rawVal) => {
        if (!rawVal || !onAdminAccess) return false;
        if (!security.allowRate('admin_attempt', 8, 60000)) {
            return 'rate_limit';
        }
        const ok = await security.verifyAdminPasscode(rawVal);
        if (ok) {
            onAdminAccess();
            return true;
        }
        return false;
    };

    const handleAuthSubmit = async (e) => {
        if (e) e.preventDefault();
        const trimmedName = security.clampText(loginName.trim(), 24);
        if (!trimmedName && loginPassword && onAdminAccess) {
            const adminRes = await tryAdminPasscode(loginPassword);
            if (adminRes === true) {
                setLoginPassword('');
                setAuthError('');
                return;
            }
            if (adminRes === 'rate_limit') {
                setAuthError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
                return;
            }
        }
        if (!trimmedName) {
            setAuthError('아이디(이름)를 입력해 주세요.');
            setAuthSuggestSignup(false);
            return;
        }
        if (!loginPassword || loginPassword.length < 4) {
            setAuthError('비밀번호는 4자리 이상 입력해 주세요.');
            setAuthSuggestSignup(false);
            return;
        }
        setIsAuthenticating(true);
        setAuthError('');
        setAuthSuggestSignup(false);
        try {
            const res = await onGlobalLogin(trimmedName, loginPassword, authMode);
            if (res?.error) {
                setAuthError(res.error);
                setAuthSuggestSignup(Boolean(res.notFound));
            } else {
                setLoginName('');
                setLoginPassword('');
                setAuthError('');
                setAuthSuggestSignup(false);
            }
        } finally {
            setIsAuthenticating(false);
        }
    };

    const handleJoinSubmit = async (e) => {
        if (e) e.preventDefault();
        const raw = joinCode.trim();
        if (raw && onAdminAccess) {
            const adminRes = await tryAdminPasscode(raw);
            if (adminRes === true) {
                setJoinCode('');
                setJoinError('');
                return;
            }
            if (adminRes === 'rate_limit') {
                setJoinError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
                return;
            }
        }
        if (!onJoinServerByCode) return;
        if (!raw) {
            setJoinError('서버 코드를 입력해 주세요. (예: ABC123)');
            return;
        }
        setIsJoining(true);
        setJoinError('');
        try {
            const res = await onJoinServerByCode(raw);
            if (res?.error) {
                setJoinError(res.error);
            } else {
                setJoinCode('');
                setJoinError('');
            }
        } finally {
            setIsJoining(false);
        }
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
            const adminRes = await tryAdminPasscode(passcode);
            if (adminRes === true) {
                setPasscode('');
                setCreateError('');
                return;
            }
            if (adminRes === 'rate_limit') {
                setCreateError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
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
                        {globalUser && (
                            <NotificationCenter
                                notifications={notifications}
                                unreadCount={unreadNotifCount}
                                joinedServers={joinedServers}
                                onSelectNotification={onSelectNotification}
                                onMarkAllRead={onMarkAllNotifsRead}
                                onToggleMuteServer={onToggleMuteServer}
                            />
                        )}

                        {globalUser && (
                            <div ref={accountMenuRef} className="relative">
                                <button
                                    type="button"
                                    onClick={() => setAccountMenuOpen(p => !p)}
                                    aria-expanded={accountMenuOpen}
                                    aria-label={`내 아이디: ${globalUser.name}`}
                                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 h-8 rounded-lg bg-[#6EE7B7]/30 hover:bg-[#6EE7B7]/45 text-[#052E1E] text-[12px] font-semibold transition-colors max-w-[130px] sm:max-w-[170px]"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                                    <span className="truncate">{globalUser.name}</span>
                                </button>

                                {accountMenuOpen && (
                                    <div className="absolute right-0 top-[calc(100%+8px)] w-60 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/[0.08] shadow-xl shadow-black/[0.1] p-3 z-50 animate-zoom-in">
                                        <div className="pb-2.5 mb-2.5 border-b border-black/[0.06]">
                                            <div className="text-xs font-semibold text-[#1D1D1F] truncate">{globalUser.name}</div>
                                            <div className="text-[11px] text-[#86868B] mt-0.5 tabular-nums">
                                                가입된 밴드 서버 {servers.length}개
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setAccountMenuOpen(false);
                                                if (onGlobalLogout) onGlobalLogout();
                                            }}
                                            className="w-full inline-flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-semibold text-[#1D1D1F] transition-colors"
                                        >
                                            <Icon name="log-out" className="w-3.5 h-3.5 text-[#6E6E73]" />
                                            <span>로그아웃</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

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

            {!globalUser ? (
                /* ==================== 미로그인: 로그인 게이트 ==================== */
                <main id="main-content" tabIndex="-1" className="flex-grow outline-none flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-16 animate-fade-in">
                    <div className="w-full max-w-[420px]">
                        <div className="text-center mb-7">
                            <div className="w-12 h-12 rounded-2xl bg-[#052E1E] text-[#6EE7B7] flex items-center justify-center mx-auto mb-4 shadow-lg shadow-[#052E1E]/15">
                                <Icon name="mic-2" className="w-6 h-6" />
                            </div>
                            <h1 className="text-3xl sm:text-4xl font-bold text-[#1D1D1F] tracking-[-0.03em] leading-tight">
                                SYNC ON
                            </h1>
                            <p className="text-sm text-[#6E6E73] mt-2">
                                로그인하고 내가 가입된 밴드 서버를 확인하세요.
                            </p>
                        </div>

                        <section aria-label="계정 로그인" className="apple-glass rounded-3xl p-6 sm:p-7">
                            {/* 로그인 / 새 계정 만들기 세그먼트 탭 */}
                            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F5F5F7] mb-5" role="tablist">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={authMode === 'login'}
                                    onClick={() => { setAuthMode('login'); setAuthError(''); setAuthSuggestSignup(false); }}
                                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                                        authMode === 'login'
                                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                                    }`}
                                >
                                    로그인
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={authMode === 'signup'}
                                    onClick={() => { setAuthMode('signup'); setAuthError(''); setAuthSuggestSignup(false); }}
                                    className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                                        authMode === 'signup'
                                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                                    }`}
                                >
                                    새 계정 만들기
                                </button>
                            </div>

                            <form onSubmit={handleAuthSubmit} noValidate className="space-y-3">
                                <div>
                                    <label htmlFor="lobby-login-name" className="block text-xs font-semibold text-[#6E6E73] mb-1.5">
                                        아이디 (이름)
                                    </label>
                                    <input
                                        id="lobby-login-name"
                                        type="text"
                                        autoComplete="username"
                                        maxLength={24}
                                        className={STYLES.input}
                                        placeholder="사용할 이름 또는 닉네임"
                                        value={loginName}
                                        onChange={e => {
                                            setLoginName(e.target.value);
                                            if (authError) { setAuthError(''); setAuthSuggestSignup(false); }
                                        }}
                                    />
                                </div>

                                <div>
                                    <label htmlFor="lobby-login-password" className="block text-xs font-semibold text-[#6E6E73] mb-1.5">
                                        비밀번호
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="lobby-login-password"
                                            type={showLoginPw ? 'text' : 'password'}
                                            autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                                            maxLength={64}
                                            className={`${STYLES.input} pr-11`}
                                            placeholder="4자리 이상 비밀번호"
                                            value={loginPassword}
                                            onChange={e => {
                                                const val = e.target.value;
                                                setLoginPassword(val);
                                                if (authError) { setAuthError(''); setAuthSuggestSignup(false); }
                                                if (!loginName.trim() && val.length === 6 && onAdminAccess) {
                                                    security.verifyAdminPasscode(val).then((ok) => {
                                                        if (ok) {
                                                            setLoginPassword('');
                                                            setAuthError('');
                                                            onAdminAccess();
                                                        }
                                                    });
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowLoginPw(p => !p)}
                                            aria-label={showLoginPw ? '비밀번호 숨기기' : '비밀번호 보기'}
                                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#86868B] hover:text-[#1D1D1F]"
                                        >
                                            <Icon name={showLoginPw ? 'eye-off' : 'eye'} className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>

                                {authError && (
                                    <div role="alert" className="rounded-xl bg-[#FF3B30]/[0.06] border border-[#FF3B30]/15 px-3 py-2.5 text-xs text-[#FF3B30] space-y-1.5">
                                        <p>{authError}</p>
                                        {authSuggestSignup && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAuthMode('signup');
                                                    setAuthError('');
                                                    setAuthSuggestSignup(false);
                                                }}
                                                className="inline-flex items-center space-x-1 font-semibold text-[#047857] hover:underline"
                                            >
                                                <span>이 아이디로 새 계정 만들기</span>
                                                <Icon name="arrow-right" className="w-3 h-3" />
                                            </button>
                                        )}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    disabled={isAuthenticating}
                                    className={`w-full ${STYLES.buttonAccent} py-3.5 text-sm font-bold flex items-center justify-center space-x-1.5 mt-2`}
                                >
                                    <span>
                                        {isAuthenticating
                                            ? '확인 중...'
                                            : authMode === 'signup'
                                                ? '계정 만들고 시작하기'
                                                : '로그인'}
                                    </span>
                                    {!isAuthenticating && <Icon name="arrow-right" className="w-4 h-4" />}
                                </button>
                            </form>

                            <p className="mt-4 pt-4 border-t border-black/[0.06] text-[11px] leading-relaxed text-[#86868B] text-center">
                                기존 서버에서 사용하던 이름과 비밀번호로 로그인하면<br />
                                가입되어 있던 밴드 서버가 자동으로 불러와집니다.
                            </p>
                        </section>
                    </div>
                </main>
            ) : (
                /* ==================== 로그인 완료: 내 가입 서버 목록 ==================== */
                <main id="main-content" tabIndex="-1" className="flex-grow outline-none max-w-[1024px] w-full mx-auto px-4 sm:px-6 py-9 sm:py-14 animate-fade-in">
                    {/* 센터 히어로 */}
                    <div className="text-center mb-8 sm:mb-10">
                        <h1 className="text-3xl sm:text-5xl font-semibold text-[#1D1D1F] tracking-[-0.03em] leading-tight">
                            {globalUser.name}님의 밴드 서버
                        </h1>
                        <p className="text-sm sm:text-base text-[#6E6E73] mt-2 font-normal">
                            가입된 서버에 입장하거나, 서버 코드 입력·새 서버 만들기로 시작하세요.
                        </p>
                    </div>

                    {/* 빠른 액션 카드 (서버 코드로 참여 / 새 서버 만들기 탭) */}
                    <section aria-label="서버 참여 및 생성" className="apple-glass rounded-2xl p-5 sm:p-6 mb-9">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <div className="inline-flex p-1 rounded-xl bg-[#F5F5F7]" role="tablist">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={actionTab === 'join'}
                                    onClick={() => { setActionTab('join'); setCreateError(''); }}
                                    className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                        actionTab === 'join'
                                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                                    }`}
                                >
                                    <Icon name="key-round" className="w-3.5 h-3.5" />
                                    <span>서버 코드로 참여</span>
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={actionTab === 'create'}
                                    onClick={() => { setActionTab('create'); setJoinError(''); }}
                                    className={`inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                        actionTab === 'create'
                                            ? 'bg-white text-[#1D1D1F] shadow-sm'
                                            : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                                    }`}
                                >
                                    <Icon name="plus" className="w-3.5 h-3.5" />
                                    <span>새 서버 만들기</span>
                                </button>
                            </div>

                            {actionTab === 'create' && avatarUrl && (
                                <button
                                    type="button"
                                    onClick={() => setAvatarUrl('')}
                                    className="text-[11px] text-[#86868B] hover:text-[#FF3B30] transition-colors"
                                >
                                    사진 제거
                                </button>
                            )}
                        </div>

                        {actionTab === 'join' ? (
                            <form onSubmit={handleJoinSubmit} noValidate className="space-y-2">
                                <div className="flex flex-col sm:flex-row gap-2.5">
                                    <div className="relative flex-1">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono font-semibold text-[#86868B] pointer-events-none">#</span>
                                        <input
                                            id="join-server-code"
                                            type="text"
                                            aria-label="참여할 서버 코드"
                                            maxLength={16}
                                            className={`${STYLES.input} pl-8 font-mono uppercase tracking-wider`}
                                            placeholder="서버 코드 입력 (예: ABC123)"
                                            value={joinCode}
                                            onChange={e => {
                                                const val = e.target.value.replace(/^#+/, '');
                                                setJoinCode(val);
                                                if (joinError) setJoinError('');
                                                if (val.length === 6 && onAdminAccess) {
                                                    security.verifyAdminPasscode(val).then((ok) => {
                                                        if (ok) {
                                                            setJoinCode('');
                                                            setJoinError('');
                                                            onAdminAccess();
                                                        }
                                                    });
                                                }
                                            }}
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={isJoining}
                                        className={`${STYLES.buttonAccent} px-6 py-3 flex items-center justify-center space-x-1.5 shrink-0`}
                                    >
                                        <span>{isJoining ? '찾는 중...' : '서버 참여하기'}</span>
                                        {!isJoining && <Icon name="arrow-right" className="w-4 h-4" />}
                                    </button>
                                </div>
                                {joinError && <p role="alert" className="text-xs text-[#FF3B30] ml-0.5">{joinError}</p>}
                                <p className="text-[11px] text-[#86868B] ml-0.5">
                                    서버장에게 받은 초대 링크를 열거나, 서버 상단의 #코드를 입력하면 내 서버 목록에 추가됩니다.
                                </p>
                            </form>
                        ) : (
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
                                {createError && <p role="alert" className="text-xs text-[#FF3B30] ml-0.5">{createError}</p>}
                            </form>
                        )}
                    </section>

                    {/* 내 가입 서버 목록 */}
                    <section aria-labelledby="server-list-heading" className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div className="flex items-center space-x-2.5">
                                <h2 id="server-list-heading" className="text-sm font-semibold text-[#1D1D1F]">
                                    내 서버 목록 ({servers.length})
                                </h2>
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
                                        disabled={isRefreshing || isLoadingMemberships}
                                        className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-white border border-black/[0.06] text-xs text-[#6E6E73] hover:text-[#1D1D1F] transition-colors disabled:opacity-50"
                                    >
                                        <Icon name="refresh-cw" className="w-3 h-3" />
                                        <span>{isRefreshing || isLoadingMemberships ? '불러오는 중' : '새로고침'}</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {(dbStatus === 'loading' || isLoadingMemberships) && servers.length === 0 ? (
                            <div className={`${STYLES.card} p-12 text-center`}>
                                <p className="text-sm text-[#6E6E73]">가입된 서버 목록을 불러오는 중입니다...</p>
                            </div>
                        ) : servers.length === 0 ? (
                            <div className={`${STYLES.card} p-10 sm:p-12 text-center space-y-3`}>
                                <div className="w-11 h-11 rounded-2xl bg-[#F5F5F7] text-[#6E6E73] flex items-center justify-center mx-auto">
                                    <Icon name="server" className="w-5 h-5" />
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm font-semibold text-[#1D1D1F]">아직 가입된 서버가 없습니다</p>
                                    <p className="text-xs text-[#6E6E73]">
                                        초대 링크로 접속하거나 위에서 서버 코드를 입력해 참여하고,<br className="hidden sm:inline" /> 또는 새 밴드 서버를 직접 만들어 보세요.
                                    </p>
                                </div>
                                <div className="pt-1 flex items-center justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setActionTab('join')}
                                        className="px-3.5 py-2 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-semibold text-[#1D1D1F] transition-colors"
                                    >
                                        서버 코드 입력
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActionTab('create')}
                                        className="px-3.5 py-2 rounded-xl bg-[#6EE7B7] hover:bg-[#5EEAD4] text-xs font-semibold text-[#052E1E] transition-colors"
                                    >
                                        새 서버 만들기
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {servers.map((srv, idx) => {
                                    const locked = Boolean(srv.isLocked || srv.passcodeHash);
                                    const isOwner = Boolean(srv.ownerName && srv.ownerName === globalUser.name);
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
                                                        {isOwner && (
                                                            <span className="inline-flex items-center text-amber-500 shrink-0" title="서버장">
                                                                <Icon name="crown" className="w-3.5 h-3.5" />
                                                            </span>
                                                        )}
                                                        {locked && (
                                                            <span className="inline-flex items-center text-[#86868B] shrink-0" title="비밀번호 보호 서버">
                                                                <Icon name="lock" className="w-3.5 h-3.5" />
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-[#86868B] mt-0.5 truncate flex items-center gap-1.5">
                                                        {srv.code && <span className="font-mono text-[#6E6E73]">#{srv.code}</span>}
                                                        <span>·</span>
                                                        <span>{locked ? '인증 완료 · 자유 입장' : '입장하기'}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-1.5 shrink-0">
                                                {onLeaveServer && !isOwner && (
                                                    <button
                                                        type="button"
                                                        title="서버 나가기"
                                                        aria-label={`${srv.name} 서버 나가기`}
                                                        onClick={e => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            if (window.confirm(`'${srv.name}' 서버에서 나가시겠습니까?`)) {
                                                                onLeaveServer(srv);
                                                            }
                                                        }}
                                                        className="p-1.5 rounded-lg text-[#86868B] hover:text-[#FF3B30] hover:bg-[#FF3B30]/[0.08] transition-colors"
                                                    >
                                                        <Icon name="log-out" className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <Icon name="chevron-right" className="w-4 h-4 text-[#86868B] group-hover:text-[#047857] group-hover:translate-x-0.5 transition-all shrink-0" />
                                            </div>
                                        </a>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </main>
            )}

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
