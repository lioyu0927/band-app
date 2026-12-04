import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES } from '../utils/helpers.js';
import { security } from '../utils/security.js';
import { supabaseClient } from '../config/supabase.js';

export const ServerLobbyView = React.memo(({ servers, dbStatus, isRefreshing, onRefresh, onEnterServer, onCreateServer, onOpenFeedback }) => {
    const [serverName, setServerName] = useState('');
    const [passcode, setPasscode] = useState('');
    const [showPasscode, setShowPasscode] = useState(false);
    const [createError, setCreateError] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    const handleCreateSubmit = async (e) => {
        if (e) e.preventDefault();
        const name = security.clampText(serverName.trim(), 40);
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
            const res = await onCreateServer(name, { passcode });
            if (res && res.error) {
                setCreateError(res.error);
            } else {
                setServerName('');
                setPasscode('');
            }
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <div className="min-h-screen flex flex-col">
            <main id="main-content" tabIndex="-1" className="flex-grow outline-none flex flex-col justify-center max-w-5xl w-full mx-auto px-5 sm:px-8 py-10 sm:py-16 animate-fade-in">
                <div className="mb-6 flex items-center justify-between gap-3">
                    <div className="flex items-center space-x-3 min-w-0">
                        <div className="w-11 h-11 bg-[#6EE7B7] rounded-2xl flex items-center justify-center shadow-lg shadow-[#6EE7B7]/25 shrink-0">
                            <Icon name="mic-2" className="text-[#042117] w-5 h-5" />
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-semibold text-[#F5F5F7] tracking-tight truncate">밴드 서버 선택</h1>
                    </div>
                    {onOpenFeedback && (
                        <button
                            type="button"
                            onClick={onOpenFeedback}
                            className="touch-target inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-[#6EE7B7]/14 hover:bg-[#6EE7B7]/24 border border-[#6EE7B7]/35 text-[#6EE7B7] text-xs font-medium transition-colors shrink-0"
                        >
                            <Icon name="message-square-plus" className="w-4 h-4" />
                            <span>의견함</span>
                        </button>
                    )}
                </div>

                <section aria-labelledby="create-server-heading" className="apple-glass rounded-[1.75rem] p-5 sm:p-6 mb-8">
                    <h2 id="create-server-heading" className={STYLES.label}>새 서버 만들기</h2>
                    <form onSubmit={handleCreateSubmit} noValidate className="grid grid-cols-1 md:grid-cols-12 gap-3">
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
                                placeholder="입장 비밀번호 (선택 · 4자 이상)"
                                value={passcode}
                                onChange={e => { setPasscode(e.target.value); if (createError) setCreateError(''); }}
                                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleCreateSubmit(); } }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPasscode(p => !p)}
                                aria-label={showPasscode ? '비밀번호 숨기기' : '비밀번호 보기'}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7]"
                            >
                                <Icon name={showPasscode ? 'eye-off' : 'eye'} className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="md:col-span-3">
                            <button type="submit" disabled={isCreating} className={`w-full ${STYLES.buttonAccent} px-5 py-3 flex items-center justify-center space-x-1.5`}>
                                <Icon name="plus-circle" className="w-4 h-4" />
                                <span>{isCreating ? '생성 중...' : '서버 만들기'}</span>
                            </button>
                        </div>
                    </form>
                    <p className="text-[11px] text-[#7A7A80] mt-2 ml-0.5">비밀번호를 비워두면 누구나 클릭해서 입장할 수 있고, 입력하면 우리 밴드 멤버만 비밀번호로 입장합니다.</p>
                    {createError && <p role="alert" className="text-xs text-[#FF453A] mt-2 ml-0.5">{createError}</p>}
                </section>

                <section aria-labelledby="server-list-heading" className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="flex items-center space-x-2.5">
                            <h2 id="server-list-heading" className="text-sm font-medium text-[#A1A1A6]">서버 목록 ({servers.length})</h2>
                            {dbStatus === 'connected' && (
                                <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-[#6EE7B7] bg-[#6EE7B7]/12 border border-[#6EE7B7]/30 px-2.5 py-0.5 rounded-full">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#6EE7B7]" aria-hidden="true"></span>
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
                                    className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors disabled:opacity-50"
                                >
                                    <Icon name="refresh-cw" className="w-3 h-3" />
                                    <span>{isRefreshing ? '불러오는 중' : '새로고침'}</span>
                                </button>
                            )}
                            {servers.length > 0 && <span className="text-xs text-[#7A7A80]">클릭해서 입장</span>}
                        </div>
                    </div>

                    {dbStatus === 'loading' && servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <p className="text-sm text-[#A1A1A6] font-normal">서버 목록을 불러오는 중입니다...</p>
                        </div>
                    ) : servers.length === 0 ? (
                        <div className={`${STYLES.card} p-12 text-center`}>
                            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-white/[0.06] border border-white/[0.09] flex items-center justify-center text-[#A1A1A6]">
                                <Icon name="users" className="w-6 h-6" />
                            </div>
                            <p className="text-sm text-[#A1A1A6] font-normal">아직 만들어진 서버가 없습니다. 위에서 첫 밴드 서버를 만들어 보세요.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {servers.map(srv => {
                                const locked = Boolean(srv.isLocked || srv.passcodeHash);
                                return (
                                    <div
                                        key={srv.id}
                                        role="button"
                                        tabIndex="0"
                                        onClick={() => onEnterServer(srv)}
                                        onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEnterServer(srv); } }}
                                        className="group apple-bento-card rounded-[1.5rem] p-5 flex items-center justify-between gap-3 cursor-pointer text-left"
                                    >
                                        <div className="flex items-center space-x-3.5 min-w-0">
                                            <div className="w-11 h-11 rounded-2xl bg-[#6EE7B7]/15 border border-[#6EE7B7]/30 text-[#6EE7B7] flex items-center justify-center font-semibold text-base shrink-0">
                                                {(srv.name || '?').slice(0, 1)}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center space-x-1.5">
                                                    <span className="text-base font-medium text-[#F5F5F7] truncate">{srv.name}</span>
                                                    {locked && (
                                                        <span className="inline-flex items-center text-amber-300 shrink-0" title="비밀번호 보호 서버">
                                                            <Icon name="lock" className="w-3.5 h-3.5" />
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-[#7A7A80] mt-0.5">
                                                    {locked ? '비밀번호 입력 후 입장' : '클릭하여 입장'}
                                                </div>
                                            </div>
                                        </div>
                                        <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#6EE7B7] group-hover:translate-x-0.5 transition-all shrink-0" />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            </main>
            <footer className="border-t border-white/[0.07] py-8 safe-bottom text-center text-[#7A7A80]">
                <p className="text-xs font-medium tracking-tight">모든 뮤지션을 위하여.</p>
            </footer>
        </div>
    );
});
