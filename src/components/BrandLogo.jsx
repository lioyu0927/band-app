import React from 'react';

export const SyncOnMark = React.memo(({ className = 'w-6 h-6' }) => (
    <svg
        viewBox="0 0 112 112"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 ${className}`}
        aria-hidden="true"
    >
        <circle cx="46" cy="56" r="42" stroke="#1D1D1F" strokeWidth="9.5" />
        <circle cx="58" cy="56" r="30" stroke="#047857" strokeWidth="9.5" />
        <circle cx="69" cy="56" r="18" stroke="#6EE7B7" strokeWidth="9.5" />
        <circle cx="76" cy="56" r="6" fill="#10B981" />
    </svg>
));

export const SyncOnLogo = React.memo(({ size = 'sm', className = '' }) => {
    const cfg = {
        xs: { mark: 'w-5 h-5', text: 'text-[13px] tracking-[0.06em] gap-1', wrap: 'gap-1.5' },
        sm: { mark: 'w-6 h-6', text: 'text-[14px] tracking-[0.06em] gap-1', wrap: 'gap-2' },
        md: { mark: 'w-8 h-8', text: 'text-xl tracking-[0.05em] gap-1.5', wrap: 'gap-2.5' },
        lg: { mark: 'w-11 h-11', text: 'text-3xl sm:text-4xl tracking-[0.04em] gap-2', wrap: 'gap-3' }
    }[size] || { mark: 'w-6 h-6', text: 'text-[14px] tracking-[0.06em] gap-1', wrap: 'gap-2' };

    return (
        <span className={`inline-flex items-center select-none ${cfg.wrap} ${className}`}>
            <SyncOnMark className={cfg.mark} />
            <span className={`inline-flex items-baseline font-extrabold leading-none ${cfg.text}`}>
                <span className="text-[#1D1D1F]">SYNC</span>
                <span className="text-[#047857]">ON</span>
            </span>
        </span>
    );
});
