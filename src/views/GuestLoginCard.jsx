import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const GuestLoginCard = React.memo(({ currentUser, onLogin, onLogout, onAdminAccess }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isBusy, setIsBusy] = useState(false);

    if (currentUser) {
        return (
            <div className="mb-6 apple-glass rounded-[22px] px-5 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 animate-fade-in">
                <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#6EE7B7] text-[#052E1E] flex items-center justify-center font-semibold text-sm shrink-0" aria-hidden="true">
                        {(currentUser.name || '?').slice(0, 1)}
                    </div>
                    <div className="flex items-center space-x-2 min-w-0">
                        <span className="text-sm font-semibold text-[#1D1D1F] truncate">{currentUser.name}</span>
                        <span className="text-[11px] font-medium text-[#047857] bg-[#6EE7B7]/30 px-2 py-0.5 rounded-full shrink-0">접속 중</span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    className="px-3.5 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors shrink-0"
                >
                    로그아웃
                </button>
            </div>
        );
    }

    const handleSubmit = async (e) => {
        e.preventDefault();
        const trimmedName = security.clampText(name.trim(), 24);
        if (!trimmedName && password && onAdminAccess) {
            if (!security.allowRate('admin_attempt', 8, 60000)) {
                setError('시도 횟수가 많습니다. 1분 후 다시 시도해 주세요.');
                return;
            }
            const isAdmin = await security.verifyAdminPasscode(password);
            if (isAdmin) {
                setError('');
                setPassword('');
                onAdminAccess();
                return;
            }
        }
        if (!trimmedName) {
            setError('사용할 이름(닉네임)을 입력해 주세요.');
            return;
        }
        if (password.length < 4) {
            setError('비밀번호는 4자리 이상 입력해 주세요.');
            return;
        }
        setIsBusy(true);
        try {
            const result = await onLogin(trimmedName, password);
            if (result && result.error) {
                setError(result.error);
                return;
            }
            setError('');
            setName('');
            setPassword('');
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <section aria-labelledby="guest-login-heading" className="mb-7 apple-glass rounded-[24px] p-5 sm:p-7 animate-fade-in">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="md:max-w-xs space-y-1">
                    <h2 id="guest-login-heading" className="text-lg font-semibold text-[#1D1D1F] tracking-tight">
                        간편 로그인
                    </h2>
                    <p id="guest-login-help" className="text-xs sm:text-sm text-[#6E6E73] font-normal leading-relaxed">
                        이름과 비밀번호(4자 이상)만 입력하면 다른 기기에서도 내 계정으로 이어집니다.
                    </p>
                </div>

                <form onSubmit={handleSubmit} noValidate className="flex-1 md:max-w-lg">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                        <div className="sm:col-span-4">
                            <label htmlFor="guest-name-input" className="sr-only">이름 (닉네임)</label>
                            <input
                                id="guest-name-input"
                                type="text"
                                autoComplete="username"
                                maxLength={24}
                                aria-required="true"
                                aria-invalid={Boolean(error)}
                                className={STYLES.input}
                                placeholder="이름 (예: 김기타)"
                                value={name}
                                onChange={e => { setName(e.target.value); if (error) setError(''); }}
                            />
                        </div>
                        <div className="sm:col-span-5 relative">
                            <label htmlFor="guest-password-input" className="sr-only">비밀번호 (4자 이상)</label>
                            <input
                                id="guest-password-input"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                maxLength={64}
                                aria-required="true"
                                aria-invalid={Boolean(error)}
                                className={`${STYLES.input} pr-10`}
                                placeholder="비밀번호 (4자 이상)"
                                value={password}
                                onChange={e => {
                                    const val = e.target.value;
                                    setPassword(val);
                                    if (error) setError('');
                                    if (!name.trim() && val.length === 6 && onAdminAccess) {
                                        security.verifyAdminPasscode(val).then((ok) => {
                                            if (ok) {
                                                setPassword('');
                                                onAdminAccess();
                                            }
                                        });
                                    }
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(prev => !prev)}
                                aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                aria-pressed={showPassword}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#86868B] hover:text-[#1D1D1F] rounded-lg transition-colors"
                            >
                                <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="sm:col-span-3">
                            <button type="submit" disabled={isBusy} className={`w-full px-4 py-3 ${STYLES.buttonAccent}`}>
                                {isBusy ? '확인 중' : '시작하기'}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <p id="guest-login-error" role="alert" aria-live="assertive" className="text-xs font-medium text-[#FF3B30] mt-2 ml-0.5">
                            {error}
                        </p>
                    )}
                </form>
            </div>
        </section>
    );
});
