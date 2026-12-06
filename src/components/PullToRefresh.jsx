import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Icon } from './Icon.jsx';

const THRESHOLD = 62;
const MAX_PULL = 92;

const hasScrolledAncestor = (target) => {
    let el = target instanceof Element ? target : null;
    while (el && el !== document.body && el !== document.documentElement) {
        const style = window.getComputedStyle(el);
        const oy = style.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2 && el.scrollTop > 2) {
            return true;
        }
        el = el.parentElement;
    }
    return false;
};

export const PullToRefresh = ({ onRefresh, disabled = false, children }) => {
    const [pullPx, setPullPx] = useState(0);
    const [status, setStatus] = useState('idle'); // 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done'
    const containerRef = useRef(null);
    const gestureRef = useRef({ armed: false, pulling: false, startX: 0, startY: 0 });
    const pullPxRef = useRef(0);
    const statusRef = useRef('idle');
    const onRefreshRef = useRef(onRefresh);
    onRefreshRef.current = onRefresh;
    statusRef.current = status;

    const triggerRefresh = useCallback(async () => {
        setStatus('refreshing');
        statusRef.current = 'refreshing';
        setPullPx(54);
        pullPxRef.current = 54;
        try {
            await Promise.all([
                Promise.resolve(onRefreshRef.current ? onRefreshRef.current() : null),
                new Promise(resolve => setTimeout(resolve, 460))
            ]);
            setStatus('done');
            statusRef.current = 'done';
            await new Promise(resolve => setTimeout(resolve, 380));
        } finally {
            setPullPx(0);
            pullPxRef.current = 0;
            setStatus('idle');
            statusRef.current = 'idle';
        }
    }, []);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || disabled) return;

        const onTouchStart = (e) => {
            if (statusRef.current === 'refreshing' || statusRef.current === 'done') return;
            if (!e.touches || e.touches.length !== 1) return;
            if (window.scrollY > 2) return;
            if (document.querySelector('[role="dialog"]')) return;
            const target = e.target;
            if (target instanceof Element && target.closest('[data-date-key], [data-no-ptr], aside, .touch-none, input[type="range"], textarea, select')) {
                return;
            }
            if (hasScrolledAncestor(target)) return;

            gestureRef.current = {
                armed: true,
                pulling: false,
                startX: e.touches[0].clientX,
                startY: e.touches[0].clientY
            };
        };

        const onTouchMove = (e) => {
            const g = gestureRef.current;
            if (!g.armed || !e.touches || e.touches.length !== 1) return;
            if (window.scrollY > 2 && !g.pulling) {
                g.armed = false;
                return;
            }
            const dx = e.touches[0].clientX - g.startX;
            const dy = e.touches[0].clientY - g.startY;

            if (!g.pulling) {
                if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
                    g.pulling = true;
                } else if (Math.abs(dx) > 10 || dy < -6) {
                    g.armed = false;
                    return;
                } else {
                    return;
                }
            }

            if (dy <= 0) {
                pullPxRef.current = 0;
                setPullPx(0);
                setStatus('idle');
                return;
            }

            if (e.cancelable) e.preventDefault();
            const damped = Math.min(MAX_PULL, Math.pow(Math.max(0, dy - 8), 0.8) * 2.2);
            pullPxRef.current = damped;
            setPullPx(damped);
            setStatus(damped >= THRESHOLD ? 'ready' : 'pulling');
        };

        const onTouchEnd = () => {
            const g = gestureRef.current;
            if (!g.armed) return;
            const wasPulling = g.pulling;
            const currentPull = pullPxRef.current;
            g.armed = false;
            g.pulling = false;
            if (!wasPulling) return;

            if (currentPull >= THRESHOLD) {
                triggerRefresh();
            } else {
                pullPxRef.current = 0;
                setPullPx(0);
                setStatus('idle');
            }
        };

        el.addEventListener('touchstart', onTouchStart, { passive: true });
        el.addEventListener('touchmove', onTouchMove, { passive: false });
        el.addEventListener('touchend', onTouchEnd, { passive: true });
        el.addEventListener('touchcancel', onTouchEnd, { passive: true });

        return () => {
            el.removeEventListener('touchstart', onTouchStart);
            el.removeEventListener('touchmove', onTouchMove);
            el.removeEventListener('touchend', onTouchEnd);
            el.removeEventListener('touchcancel', onTouchEnd);
        };
    }, [disabled, triggerRefresh]);

    const visible = pullPx > 2 || status === 'refreshing' || status === 'done';
    const progress = Math.min(1, pullPx / THRESHOLD);
    const isTransitioning = status === 'idle' || status === 'refreshing' || status === 'done';

    return (
        <div ref={containerRef} className="relative min-h-screen">
            <div
                aria-live="polite"
                className="fixed left-1/2 z-50 pointer-events-none"
                style={{
                    top: 'calc(env(safe-area-inset-top, 0px) + 56px)',
                    transform: `translate(-50%, ${visible ? Math.max(0, pullPx - 44) : -56}px) scale(${status === 'ready' ? 1.05 : visible ? 1 : 0.9})`,
                    opacity: visible ? Math.min(1, progress * 1.15 + (status === 'refreshing' || status === 'done' ? 1 : 0)) : 0,
                    transition: isTransitioning ? 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease' : 'none'
                }}
            >
                <div className={`inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full shadow-lg border backdrop-blur-xl text-xs font-medium ${
                    status === 'ready' || status === 'refreshing' || status === 'done'
                        ? 'bg-[#052E1E]/92 text-[#6EE7B7] border-[#10B981]/30'
                        : 'bg-white/95 text-[#1D1D1F] border-black/[0.08]'
                }`}>
                    {status === 'refreshing' ? (
                        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#6EE7B7]/35 border-t-[#6EE7B7] animate-spin shrink-0" aria-hidden="true"></span>
                    ) : status === 'done' ? (
                        <Icon name="check" className="w-3.5 h-3.5 text-[#6EE7B7]" />
                    ) : (
                        <span
                            className="inline-flex transition-transform duration-200"
                            style={{ transform: `rotate(${status === 'ready' ? 180 : Math.round(progress * 45)}deg)` }}
                        >
                            <Icon name="arrow-down" className="w-3.5 h-3.5" />
                        </span>
                    )}
                    <span>
                        {status === 'refreshing'
                            ? '새로고침 중...'
                            : status === 'done'
                                ? '최신 상태입니다'
                                : status === 'ready'
                                    ? '놓아서 새로고침'
                                    : '당겨서 새로고침'}
                    </span>
                </div>
            </div>

            <div
                style={{
                    transform: pullPx > 0 ? `translate3d(0, ${pullPx * 0.42}px, 0)` : 'none',
                    transition: isTransitioning ? 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)' : 'none'
                }}
            >
                {children}
            </div>
        </div>
    );
};
