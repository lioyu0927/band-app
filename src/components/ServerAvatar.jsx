import React, { useState, useEffect } from 'react';
import { Icon } from './Icon.jsx';
import { helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

const SIZE_MAP = {
    xs: 'w-6 h-6 text-[11px] rounded-[4px]',
    sm: 'w-9 h-9 text-sm rounded-[6px]',
    md: 'w-12 h-12 text-base rounded-[8px]',
    lg: 'w-14 h-14 text-lg rounded-[9px]',
    xl: 'w-28 h-28 sm:w-[134px] sm:h-[134px] text-4xl sm:text-5xl rounded-[10px]'
};

const WRAP_RADIUS_MAP = {
    xs: 'rounded-[4px]',
    sm: 'rounded-[6px]',
    md: 'rounded-[8px]',
    lg: 'rounded-[9px]',
    xl: 'rounded-[10px]'
};

export const ServerAvatar = React.memo(({ server, size = 'md', editable = false, onClick, className = '' }) => {
    const [imgFailed, setImgFailed] = useState(false);
    const safeUrl = security.sanitizeAvatarUrl(server?.avatarUrl || '');
    const initial = ((server?.name || '?').trim().slice(0, 1) || '?').toUpperCase();
    const color = helpers.getColorForKey(server?.name || server?.id || 'band');
    const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;
    const wrapRadius = WRAP_RADIUS_MAP[size] || WRAP_RADIUS_MAP.md;

    useEffect(() => {
        setImgFailed(false);
    }, [safeUrl]);

    const avatarContent = (
        <span
            className={`relative inline-flex items-center justify-center overflow-hidden ring-1 ring-black/[0.08] shrink-0 select-none ${sizeClass} ${className}`}
            style={!safeUrl || imgFailed ? { backgroundColor: `${color}22`, color: '#1D1D1F' } : { backgroundColor: '#F5F5F7' }}
        >
            {safeUrl && !imgFailed ? (
                <img
                    src={safeUrl}
                    alt={`${server?.name || '서버'} 프로필`}
                    className="w-full h-full object-cover"
                    onError={() => setImgFailed(true)}
                />
            ) : (
                <span className="font-bold tracking-tight" style={{ color }}>
                    {initial}
                </span>
            )}
        </span>
    );

    if (!editable || !onClick) {
        return avatarContent;
    }

    return (
        <button
            type="button"
            onClick={onClick}
            title="서버 사진 설정"
            aria-label="서버 사진 설정"
            className={`group relative inline-flex shrink-0 ${wrapRadius} focus:outline-none`}
        >
            <span className={`transition-transform duration-200 group-hover:scale-[1.03] group-active:scale-95 ${wrapRadius}`}>
                {avatarContent}
            </span>
            <span
                aria-hidden="true"
                className="absolute -bottom-1 -right-1 w-6 h-6 rounded-md bg-[#1D1D1F] text-white border-2 border-[#F5F5F7] shadow-md flex items-center justify-center transition-transform duration-200 group-hover:scale-110"
            >
                <Icon name="camera" className="w-3 h-3" />
            </span>
        </button>
    );
});
