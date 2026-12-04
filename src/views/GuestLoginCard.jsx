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
            <div className="mb-8 apple-glass rounded-3xl px-5 py-4 sm:px-6 sm:py-5 border-[#30D158]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in">
                <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] flex items-center justify-center font-medium text-base shrink-0" aria-hidden="true">
                        {(currentUser.name || '?').slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                            <span className="text-sm sm:text-base font-medium text-[#F5F5F7] truncate">{currentUser.name}님으로 접속 중</span>
                            <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 px-2.5 py-0.5 rounded-full shrink-0">인증됨</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                            내 이름으로 작성한 예약·공지·추천곡·일정은 내 계정에서만 수정·삭제할 수 있습니다.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    className={`${STYLES.buttonSecondary} px-4 py-2 text-xs shrink-0 self-end sm:self-center`}
                >
                    로그아웃 · 사용자 변경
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
        <section aria-labelledby="guest-login-heading" className="mb-8 apple-glass rounded-[1.75rem] p-5 sm:p-7 animate-fade-in">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="lg:max-w-sm space-y-2.5">
                    <div className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#30D158] bg-[#30D158]/12 border border-[#30D158]/25 px-3 py-1 rounded-full">
                        <Icon name="user-check" className="w-3.5 h-3.5" />
                        <span>간편 게스트 로그인</span>
                    </div>
                    <h2 id="guest-login-heading" className="text-lg sm:text-xl font-medium text-[#F5F5F7] tracking-tight">
                        이름과 비밀번호만으로 바로 시작
                    </h2>
                    <p id="guest-login-help" className="text-sm text-[#A1A1A6] font-normal leading-relaxed">
                        <strong className="text-[#F5F5F7] font-medium">사용할 이름</strong>과 <strong className="text-[#F5F5F7] font-medium">비밀번호(4자 이상)</strong>로 로그인하면 다른 기기에서도 내 계정으로 이어서 작성·수정·삭제할 수 있습니다.
                    </p>
                </div>

                <form onSubmit={handleSubmit} noValidate className="flex-1 lg:max-w-md space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="guest-name-input" className={STYLES.label}>이름 (닉네임)</label>
                            <input
                                id="guest-name-input"
                                type="text"
                                autoComplete="username"
                                maxLength={24}
                                aria-required="true"
                                aria-invalid={Boolean(error)}
                                aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                className={STYLES.input}
                                placeholder="예: 김기타"
                                value={name}
                                onChange={e => { setName(e.target.value); if (error) setError(''); }}
                            />
                        </div>
                        <div>
                            <label htmlFor="guest-password-input" className={STYLES.label}>비밀번호 (4자 이상)</label>
                            <div className="relative">
                                <input
                                    id="guest-password-input"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    maxLength={64}
                                    aria-required="true"
                                    aria-invalid={Boolean(error)}
                                    aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                    className={`${STYLES.input} pr-11`}
                                    placeholder="••••"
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
                                    title={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    className="touch-target absolute right-1 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7] rounded-lg transition-colors flex items-center justify-center"
                                >
                                    <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {error && (
                        <p id="guest-login-error" role="alert" aria-live="assertive" className="text-xs font-medium text-[#FF453A] ml-0.5">
                            {error}
                        </p>
                    )}

                    <button type="submit" disabled={isBusy} className={`w-full py-3 ${STYLES.buttonPrimary}`}>
                        {isBusy ? '확인 중...' : '게스트로 시작하기'}
                    </button>
                </form>
            </div>
        </section>
    );
});
