import { supabaseClient } from '../config/supabase.js';
import { security } from './security.js';
import { trafficTracker } from './traffic.js';

export const FEEDBACK_STORAGE_KEY = 'band_user_feedback';

export const FEEDBACK_CATEGORIES = [
    { id: 'feature', label: '기능 제안', badge: '✨ 기능 제안', color: '#6EE7B7' },
    { id: 'bug', label: '불편 · 오류', badge: '🐛 불편 · 오류', color: '#FF453A' },
    { id: 'ux', label: '화면 · UX', badge: '🎨 화면 · UX', color: '#60A5FA' },
    { id: 'etc', label: '기타 의견', badge: '💬 기타 의견', color: '#C084FC' }
];

export const FEEDBACK_MOODS = [
    { id: 'great', label: '좋아요', emoji: '😍' },
    { id: 'ok', label: '괜찮아요', emoji: '🙂' },
    { id: 'meh', label: '아쉬워요', emoji: '😅' }
];

export const getCategoryMeta = (id) =>
    FEEDBACK_CATEGORIES.find(c => c.id === id) || FEEDBACK_CATEGORIES[0];

export const readLocalFeedback = () => {
    try {
        const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const writeLocalFeedback = (list) => {
    try {
        localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify((list || []).slice(0, 300)));
    } catch {}
};

// traffic_logs에 백업 저장된 user_feedback 항목을 파싱 (SQL 재실행 전에도 기기 간 실시간 수집)
export const parseFeedbackFromTrafficLog = (log) => {
    if (!log || log.event_type !== 'user_feedback') return null;
    const rawDetail = String(log.detail || '');
    let category = 'feature';
    let mood = '';
    let content = rawDetail;
    const tagMatch = rawDetail.match(/^\[([a-z]+)(?::([a-z]*))?\]\s*(.*)$/s);
    if (tagMatch) {
        category = tagMatch[1] || 'feature';
        mood = tagMatch[2] || '';
        content = tagMatch[3] || '';
    }
    return {
        id: log.id,
        server_id: log.server_id || '',
        server_name: '',
        category,
        mood,
        author: log.actor || '익명',
        content,
        page_path: log.path || '/',
        device: '',
        status: 'open',
        created_at: log.created_at || new Date().toISOString(),
        _fromTraffic: true
    };
};

export const submitUserFeedback = async ({ category = 'feature', mood = '', author = '', content = '', server = null }) => {
    if (!security.allowRate('feedback_submit', 5, 60000)) {
        return { error: '의견을 너무 빠르게 보내고 있습니다. 잠시 후 다시 시도해 주세요.' };
    }
    const cleanContent = security.clampText(content.trim(), 500);
    if (!cleanContent) {
        return { error: '의견 내용을 입력해 주세요.' };
    }
    const cleanAuthor = security.clampText(author.trim() || '익명', 24);
    const validCategory = FEEDBACK_CATEGORIES.some(c => c.id === category) ? category : 'feature';
    const validMood = FEEDBACK_MOODS.some(m => m.id === mood) ? mood : '';
    const device = typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop';
    const pagePath = typeof window !== 'undefined' ? (window.location.pathname || '/') : '/';

    const entry = {
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        server_id: server?.id ? String(server.id) : '',
        server_name: server?.name ? security.clampText(server.name, 40) : '서버 로비',
        category: validCategory,
        mood: validMood,
        author: cleanAuthor,
        content: cleanContent,
        page_path: security.clampText(pagePath, 120),
        device,
        status: 'open',
        created_at: new Date().toISOString()
    };

    // 1) 로컬 즉시 저장
    writeLocalFeedback([entry, ...readLocalFeedback()]);

    // 2) 전용 public.feedback 테이블 저장 시도 (SQL 미적용 시 자동 무시되고 아래 traffic_logs 백업으로 실시간 수집됨)
    let savedToDedicatedTable = false;
    if (supabaseClient) {
        try {
            const { error } = await supabaseClient.from('feedback').insert([entry]);
            if (!error) savedToDedicatedTable = true;
        } catch {}
    }

    // 3) traffic_logs에도 실시간 미러링 (어드민 실시간 스트림 + SQL 미적용 환경에서도 크로스 디바이스 수집 보장)
    if (!savedToDedicatedTable) {
        const compactDetail = security.clampText(`[${validCategory}:${validMood}] ${cleanContent}`, 290);
        trafficTracker.track('user_feedback', {
            serverId: entry.server_id,
            path: entry.page_path,
            actor: cleanAuthor,
            detail: compactDetail
        });
    } else {
        trafficTracker.track('user_feedback', {
            serverId: entry.server_id,
            path: entry.page_path,
            actor: cleanAuthor,
            detail: security.clampText(`[${validCategory}] ${cleanContent}`, 120)
        });
    }

    return { ok: true, entry };
};
