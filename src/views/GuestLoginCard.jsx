import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const GuestLoginCard = React.memo(({ currentUser, onLogin, onAdminAccess }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isBusy, setIsBusy] = useState(false);

    if (currentUser) {
        return null;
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
        <section aria-labelledby="guest-login-heading" className="mb-4 sm:mb-5 apple-glass rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 animate-fade-in">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-2">
                <h2 id="guest-login-heading" className="text-xs sm:text-sm font-semibold text-[#1D1D1F] tracking-tight shrink-0">
                    간편 로그인
                </h2>
                <p id="guest-login-help" className="text-[11px] text-[#86868B] font-normal leading-snug">
                    이름과 비밀번호(4자 이상) 입력 시 다른 기기에서도 계정이 이어집니다.
                </p>
            </div>

            <form onSubmit={handleSubmit} noValidate>
                <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-center">
                    <div className="col-span-4 sm:col-span-4">
                        <label htmlFor="guest-name-input" className="sr-only">이름 (닉네임)</label>
                        <input
                            id="guest-name-input"
                            type="text"
                            autoComplete="username"
                            maxLength={24}
                            aria-required="true"
                            aria-invalid={Boolean(error)}
                            className={`${STYLES.input} py-1.5 px-3 text-xs sm:text-sm min-h-[36px] sm:min-h-[38px] rounded-lg`}
                            placeholder="이름"
                            value={name}
                            onChange={e => { setName(e.target.value); if (error) setError(''); }}
                        />
                    </div>
                    <div className="col-span-5 sm:col-span-5 relative">
                        <label htmlFor="guest-password-input" className="sr-only">비밀번호 (4자 이상)</label>
                        <input
                            id="guest-password-input"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            maxLength={64}
                            aria-required="true"
                            aria-invalid={Boolean(error)}
                            className={`${STYLES.input} py-1.5 px-3 pr-8 text-xs sm:text-sm min-h-[36px] sm:min-h-[38px] rounded-lg`}
                            placeholder="비밀번호 (4자+)"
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
                            className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 text-[#86868B] hover:text-[#1D1D1F] rounded-md transition-colors"
                        >
                            <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-3.5 h-3.5" />
                        </button>
                    </div>
                    <div className="col-span-3 sm:col-span-3">
                        <button
                            type="submit"
                            disabled={isBusy}
                            className={`w-full px-2 sm:px-3 py-1.5 min-h-[36px] sm:min-h-[38px] rounded-lg text-xs sm:text-sm ${STYLES.buttonAccent}`}
                        >
                            {isBusy ? '확인 중' : '시작하기'}
                        </button>
                    </div>
                </div>

                {error && (
                    <p id="guest-login-error" role="alert" aria-live="assertive" className="text-[11px] font-medium text-[#FF3B30] mt-1.5 ml-0.5">
                        {error}
                    </p>
                )}
            </form>
        </section>
    );
});
