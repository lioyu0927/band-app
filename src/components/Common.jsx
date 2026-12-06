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
                <div className="min-h-screen flex items-center justify-center bg-[#F5F5F7] p-6">
                    <div className="bg-white rounded-2xl border border-black/[0.06] shadow-lg p-10 max-w-md w-full text-center space-y-4">
                        <h2 className="text-xl font-semibold text-[#1D1D1F] tracking-tight">화면을 불러오는 중 문제가 발생했습니다</h2>
                        <p className="text-xs font-normal text-[#6E6E73] break-words">{this.state.errorMessage}</p>
                        <button onClick={() => window.location.reload()} className={`w-full py-3.5 ${STYLES.buttonAccent}`}>
                            페이지 새로고침
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

export const SectionHeader = React.memo(({ title, subtitle, action }) => (
    <div className="mb-5 md:mb-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={`${STYLES.sectionTitle} truncate`}>{title}</h2>
            {action && <div className="shrink-0 hidden sm:block">{action}</div>}
        </div>
        {subtitle && <p className="text-xs sm:text-sm text-[#6E6E73] font-normal mt-1.5 leading-relaxed">{subtitle}</p>}
    </div>
));

export const LinkifiedText = React.memo(({ text, className = '' }) => {
    const raw = String(text ?? '');
    if (!raw) return null;
    const parts = raw.split(/(https?:\/\/[^\s<>"']+)/g);
    return (
        <span className={className}>
            {parts.map((part, i) => {
                if (i % 2 === 1) {
                    const match = part.match(/^(https?:\/\/[^\s<>"']*?)([.,!?)]*)$/);
                    const candidate = match ? match[1] : part;
                    const trailing = match ? match[2] : '';
                    try {
                        const parsed = new URL(candidate);
                        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                            return (
                                <React.Fragment key={i}>
                                    <a
                                        href={parsed.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={e => e.stopPropagation()}
                                        className="text-[#047857] underline underline-offset-2 break-all hover:opacity-80"
                                    >
                                        {candidate}
                                    </a>
                                    {trailing}
                                </React.Fragment>
                            );
                        }
                    } catch {}
                }
                return <React.Fragment key={i}>{part}</React.Fragment>;
            })}
        </span>
    );
});

const activeModalStack = [];

export const ModalLayout = ({ title, description, onClose, children, footer }) => {
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        const previousFocus = document.activeElement;
        const container = dialogRef.current;
        if (container) activeModalStack.push(container);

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
            if (activeModalStack[activeModalStack.length - 1] !== container) return;
            if (e.key === 'Escape') {
                e.stopPropagation();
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
            const idx = activeModalStack.indexOf(container);
            if (idx !== -1) activeModalStack.splice(idx, 1);
            window.removeEventListener('keydown', handleKeyDown);
            if (previousFocus && typeof previousFocus.focus === 'function') {
                previousFocus.focus();
            }
        };
    }, []);

    const modalNode = (
        <div
            onClick={onClose}
            className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-sm sm:p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
        >
            <div
                ref={dialogRef}
                onClick={e => e.stopPropagation()}
                className="apple-modal-panel rounded-t-2xl rounded-b-none sm:rounded-2xl w-full sm:max-w-lg overflow-hidden transform animate-sheet-modal flex flex-col max-h-[90dvh]"
            >
                <div className="sm:hidden pt-3 pb-1 flex justify-center" aria-hidden="true">
                    <div className="w-9 h-1 rounded-full bg-black/15"></div>
                </div>
                <div className="px-6 py-5 sm:px-7 sm:py-6 border-b border-black/[0.06] flex justify-between items-start gap-3">
                    <div className="min-w-0">
                        <h3 id="modal-title" className="text-lg sm:text-xl font-semibold text-[#1D1D1F] tracking-tight">{title}</h3>
                        {description && <p className="text-xs sm:text-sm text-[#6E6E73] mt-1 font-normal leading-relaxed">{description}</p>}
                    </div>
                    <button onClick={onClose} className="touch-target w-8 h-8 bg-[#F5F5F7] hover:bg-[#E8E8ED] rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] transition-colors shrink-0 flex items-center justify-center" aria-label="창 닫기" title="창 닫기 (ESC)">
                        <Icon name="x" className="w-4 h-4" />
                    </button>
                </div>
                <div className="p-6 sm:p-7 space-y-5 overflow-y-auto custom-scrollbar">{children}</div>
                {footer && <div className="px-6 py-4 sm:px-7 sm:py-5 safe-bottom bg-[#FBFBFD] border-t border-black/[0.06] flex space-x-3">{footer}</div>}
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
