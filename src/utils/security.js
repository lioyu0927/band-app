const ADMIN_SALT = 'band-admin-v1::9f4c2e7a';
const ADMIN_PASSCODE_HASH = 'e0c31d0b20785d1771947ab147f7750d52cf9314894aae5abe51cb3dfd8a46e3';
const rateBuckets = {};

export const clampText = (raw, maxLen = 200) => {
    const str = String(raw ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    return str.length > maxLen ? str.slice(0, maxLen) : str;
};

export const sanitizeHttpsUrl = (raw) => {
    const str = String(raw ?? '').trim();
    if (!str || str.length > 2048) return '';
    try {
        const parsed = new URL(str);
        if (parsed.protocol !== 'https:') return '';
        return parsed.href;
    } catch {
        return '';
    }
};

export const sanitizeAvatarUrl = (raw) => {
    const str = String(raw ?? '').trim();
    if (!str) return '';
    if (str.startsWith('data:')) {
        if (str.length > 120000) return '';
        return /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(str) ? str : '';
    }
    return sanitizeHttpsUrl(str);
};

export const sanitizeHexColor = (raw, fallback = '#6366f1') => {
    const str = String(raw ?? '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(str) ? str : fallback;
};

export const timingSafeEqual = (a, b) => {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
};

export const sha256Hex = async (text) => {
    const str = String(text ?? '');
    if (window.crypto && window.crypto.subtle) {
        const bytes = new TextEncoder().encode(str);
        const buf = await window.crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
};

export const createSalt = () => {
    if (window.crypto && window.crypto.getRandomValues) {
        const arr = new Uint8Array(12);
        window.crypto.getRandomValues(arr);
        return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
};

export const allowRate = (key, maxCount, windowMs) => {
    const now = Date.now();
    const prev = (rateBuckets[key] || []).filter(ts => now - ts < windowMs);
    if (prev.length >= maxCount) {
        rateBuckets[key] = prev;
        return false;
    }
    rateBuckets[key] = [...prev, now];
    return true;
};

export const verifyAdminPasscode = async (input) => {
    if (!input || typeof input !== 'string') return false;
    const hash = await sha256Hex(ADMIN_SALT + input);
    return timingSafeEqual(hash, ADMIN_PASSCODE_HASH);
};

export const hashGuestPassword = (password, salt) => sha256Hex(`guest-v1::${salt}::${password}`);

export const hashServerPasscode = (passcode, salt) => sha256Hex(`server-lock-v1::${salt}::${passcode}`);

export const isOwner = (ownerName, currentUser) => {
    if (!currentUser || !currentUser.name || !ownerName) return false;
    return String(currentUser.name).trim() === String(ownerName).trim();
};

export const security = {
    clampText,
    sanitizeHttpsUrl,
    sanitizeAvatarUrl,
    sanitizeHexColor,
    timingSafeEqual,
    sha256Hex,
    createSalt,
    allowRate,
    verifyAdminPasscode,
    hashGuestPassword,
    hashServerPasscode,
    isOwner
};
