import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon.jsx';
import { STYLES } from '../utils/helpers.js';

export class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, errorMessage: '' };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, errorMessage: error?.message || '알 수 없는 오류' };
    }
    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex items-center justify-center bg-[#09090b] p-6">
                    <div className="bg-zinc-900 rounded-3xl border border-zinc-800 shadow-xl p-10 max-w-md w-full text-center space-y-4">
                        <h2 className="text-xl font-medium text-zinc-100">화면을 불러오는 중 문제가 발생했습니다</h2>
                        <p className="text-xs font-medium text-zinc-400 break-words">{this.state.errorMessage}</p>
                        <button onClick={() => window.location.reload()} className={`w-full py-3.5 ${STYLES.buttonPrimary}`}>
                            페이지 새로고침
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export const SectionHeader = React.memo(({ title, icon, subtitle, action }) => (
    <div className="mb-4 md:mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
                <div className="p-2 sm:p-2.5 bg-[#6EE7B7]/10 border border-[#6EE7B7]/25 rounded-2xl text-[#6EE7B7] shrink-0">
                    <Icon name={icon} className="w-5 h-5" />
                </div>
                <h2 className={`${STYLES.sectionTitle} truncate`}>{title}</h2>
            </div>
            {action && <div className="shrink-0 hidden sm:block">{action}</div>}
        </div>
        {subtitle && <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal sm:ml-[3.25rem] mt-1.5 leading-relaxed">{subtitle}</p>}
    </div>
));

export const ModalLayout = ({ title, description, onClose, children, footer }) => {
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        const previousFocus = document.activeElement;
        const container = dialogRef.current;

        const getFocusable = () => {
            if (!container) return [];
            return Array.from(container.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            ));
        };

        const focusTimer = setTimeout(() => {
            if (!container) return;
            if (!container.contains(document.activeElement)) {
                const focusables = getFocusable();
                if (focusables.length > 0) focusables[0].focus();
            }
        }, 10);

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onCloseRef.current();
                return;
            }
            if (e.key === 'Tab') {
                const focusables = getFocusable();
                if (focusables.length === 0) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            clearTimeout(focusTimer);
            window.removeEventListener('keydown', handleKeyDown);
            if (previousFocus && typeof previousFocus.focus === 'function') {
                previousFocus.focus();
            }
        };
    }, []);

    const modalNode = (
        <div
            onClick={onClose}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
        >
            <div
                ref={dialogRef}
                onClick={e => e.stopPropagation()}
                className="apple-modal-panel rounded-t-[1.75rem] rounded-b-none sm:rounded-[1.75rem] w-full sm:max-w-lg overflow-hidden transform animate-sheet-modal flex flex-col max-h-[90dvh]"
            >
                <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
                    <div className="w-10 h-1 rounded-full bg-white/25"></div>
                </div>
                <div className="px-6 py-5 sm:px-7 sm:py-6 border-b border-white/[0.08] flex justify-between items-start gap-3">
                    <div className="min-w-0">
                        <h3 id="modal-title" className="text-lg sm:text-xl font-medium text-[#F5F5F7] tracking-tight">{title}</h3>
                        {description && <p className="text-xs sm:text-sm text-[#A1A1A6] mt-1 font-normal leading-relaxed">{description}</p>}
                    </div>
                    <button onClick={onClose} className="touch-target p-2 hover:bg-white/10 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0 flex items-center justify-center" aria-label="창 닫기" title="창 닫기 (ESC)">
                        <Icon name="x" className="w-5 h-5" />
                    </button>
                </div>
                <div className="p-6 sm:p-7 space-y-5 overflow-y-auto custom-scrollbar">{children}</div>
                {footer && <div className="px-6 py-4 sm:px-7 sm:py-5 safe-bottom bg-black/25 border-t border-white/[0.08] flex space-x-3">{footer}</div>}
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

export const OnboardingBanner = React.memo(({ onOpenHelp, onDismiss }) => (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6">
        <div className="apple-glass rounded-3xl p-5 md:px-6 md:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-start md:items-center space-x-3.5">
                <div className="p-2.5 bg-[#30D158]/15 border border-[#30D158]/30 text-[#30D158] rounded-2xl shrink-0">
                    <Icon name="info" className="w-5 h-5" />
                </div>
                <div>
                    <div className="text-sm font-medium text-[#F5F5F7]">합주실 대시보드가 처음이신가요?</div>
                    <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                        캘린더에서 <strong className="text-[#F5F5F7] font-medium">날짜를 눌러 합주 일정을 기록</strong>하고, 일정 조율에서 최다 체크를 받은 <strong className="text-[#30D158] font-medium">★ 추천 날짜</strong>를 확인해 보세요.
                    </p>
                </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                <button onClick={onOpenHelp} className={`${STYLES.buttonPrimary} px-4 py-2 text-xs`}>자세히 보기</button>
                <button onClick={onDismiss} className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs`} aria-label="안내 배너 닫기">닫기</button>
            </div>
        </div>
    </div>
));
