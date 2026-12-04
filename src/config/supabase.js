import { createClient } from '@supabase/supabase-js';

// 환경변수(VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) 또는 기본 공개 설정 사용
const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL || 'https://jdeaxukenylmsqknysrm.supabase.co').trim();
const SUPABASE_ANON_KEY = (
    import.meta.env?.VITE_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkZWF4dWtlbnlsbXNxa255c3JtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzODIzNzcsImV4cCI6MjExMTk1ODM3N30.BaCutgvFA-2LSpz1mgoeDcOOBTrTVRW7aZUNHv0z57w'
).trim();

export const supabaseClient = (() => {
    try {
        if (/^https?:\/\//i.test(SUPABASE_URL) && SUPABASE_ANON_KEY) {
            return createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        }
    } catch (e) {
        console.warn('DB 클라이언트 초기화 건너뜀 (로컬 모드 사용):', e);
    }
    return null;
})();
