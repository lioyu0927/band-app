import { supabaseClient } from '../config/supabase.js';
import { isDbSetupError } from './mappers.js';
import { security } from './security.js';

export const TRAFFIC_STORAGE_KEY = 'band_traffic_logs';

export const trafficTracker = (() => {
    let dbDisabled = false;
    const readLocal = () => {
        try {
            const raw = localStorage.getItem(TRAFFIC_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    };
    const writeLocal = (list) => {
        try {
            localStorage.setItem(TRAFFIC_STORAGE_KEY, JSON.stringify(list.slice(0, 400)));
        } catch {}
    };
    return {
        getLocalLogs: readLocal,
        clearLocalLogs: () => {
            writeLocal([]);
            window.dispatchEvent(new CustomEvent('band-traffic-event', { detail: { cleared: true } }));
        },
        track: (eventType, { serverId = '', path = '', actor = 'guest', detail = '' } = {}) => {
            const entry = {
                id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                server_id: String(serverId || ''),
                event_type: security.clampText(eventType || 'event', 40),
                path: security.clampText(path || window.location.pathname || '/', 120),
                actor: security.clampText(actor || 'guest', 30),
                detail: security.clampText(detail || '', 200),
                created_at: new Date().toISOString()
            };
            const next = [entry, ...readLocal()].slice(0, 400);
            writeLocal(next);
            window.dispatchEvent(new CustomEvent('band-traffic-event', { detail: entry }));
            if (supabaseClient && !dbDisabled) {
                Promise.resolve(supabaseClient.from('traffic_logs').insert([entry])).then(({ error }) => {
                    if (error && isDbSetupError(error)) dbDisabled = true;
                }).catch(() => {});
            }
            return entry;
        }
    };
})();
