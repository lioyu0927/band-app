import { useState, useEffect, useRef } from 'react';

const parseSafe = (raw, initialValue) => {
    if (raw === null || raw === undefined) return initialValue;
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(initialValue) && !Array.isArray(parsed)) return initialValue;
        if (
            initialValue &&
            typeof initialValue === 'object' &&
            !Array.isArray(initialValue) &&
            (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        ) {
            return initialValue;
        }
        return parsed;
    } catch {
        return initialValue;
    }
};

export const useStorage = (key, initialValue, { syncTabs = true } = {}) => {
    const initialRef = useRef(initialValue);
    const [state, setState] = useState(() => {
        try {
            return parseSafe(localStorage.getItem(key), initialValue);
        } catch {
            return initialValue;
        }
    });

    useEffect(() => {
        try {
            const serialized = JSON.stringify(state);
            if (localStorage.getItem(key) !== serialized) {
                localStorage.setItem(key, serialized);
            }
        } catch {}
    }, [key, state]);

    // 동일 기기 멀티 탭 실시간 동기화 (로컬 모드에서도 새로고침 없이 즉시 반영)
    useEffect(() => {
        if (!syncTabs) return;
        const onStorage = (e) => {
            if (e.key !== key) return;
            setState(parseSafe(e.newValue, initialRef.current));
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [key, syncTabs]);

    return [state, setState];
};
