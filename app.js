const { useState, useEffect, useRef, useMemo, useCallback } = React;

// --- 0. Supabase Client (미설정 시 자동으로 localStorage 모드로 동작) ---
const supabaseClient = (() => {
    try {
        const cfg = window.SUPABASE_CONFIG;
        if (window.supabase && cfg && cfg.url && cfg.anonKey && cfg.url.trim() && cfg.anonKey.trim()) {
            return window.supabase.createClient(cfg.url.trim(), cfg.anonKey.trim());
        }
    } catch (e) {
        console.warn('Supabase 초기화 건너뜀 (로컬 모드 사용):', e);
    }
    return null;
})();

const dbMappers = {
    toReservation: (row) => ({
        id: row.id,
        date: row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : getDateOffsetStr(0),
        time: row.time || '',
        title: row.title,
        name: row.name,
        color: row.color || '#6366f1'
    }),
    fromReservation: (r) => ({
        id: String(r.id),
        date: r.date,
        time: r.time || '',
        day: 0,
        start_idx: 0,
        end_idx: 0,
        title: r.title,
        name: r.name,
        color: r.color || '#6366f1'
    }),
    toPost: (row) => ({ id: row.id, title: row.title, genre: row.genre, appeal: row.appeal, instruments: Array.isArray(row.instruments) ? row.instruments : [] }),
    fromPost: (p) => ({ id: String(p.id), title: p.title, genre: p.genre, appeal: p.appeal, instruments: p.instruments || [] }),
    toNotice: (row) => ({ id: row.id, title: row.title, content: row.content, comments: Array.isArray(row.comments) ? row.comments : [] }),
    fromNotice: (n) => ({ id: String(n.id), title: n.title, content: n.content, comments: n.comments || [] }),
    toCoordination: (row) => ({ id: row.id, name: row.name, members: Array.isArray(row.members) ? row.members : [], slots: row.slots && typeof row.slots === 'object' ? row.slots : {} }),
    fromCoordination: (c) => ({ id: String(c.id), name: c.name, members: c.members || [], slots: c.slots || {} }),
    toMessagesMap: (rows) => {
        const map = {};
        (rows || []).forEach(row => {
            if (!map[row.room_id]) map[row.room_id] = [];
            map[row.room_id].push({ id: row.id, sender: row.sender, text: row.text, time: Number(row.time) || Date.now(), isMine: row.sender === '나' });
        });
        return map;
    }
};

// --- 1. Constants & Styles ---
const THEME_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ef4444', '#06b6d4', '#f97316', '#84cc16'];
const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
const CALENDAR_DAYS = ['일', '월', '화', '수', '목', '금', '토'];

const formatDateKey = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const getDateOffsetStr = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return formatDateKey(d);
};

const STYLES = {
    card: "apple-glass rounded-[1.75rem] overflow-hidden transition-all duration-300",
    input: "w-full bg-white/[0.06] border border-white/[0.12] rounded-xl px-4 py-3 text-sm font-normal text-[#F5F5F7] focus:border-[#30D158]/80 focus:bg-white/[0.08] outline-none transition-all placeholder:text-[#7A7A80] min-h-[44px]",
    buttonPrimary: "bg-[#F5F5F7] text-black rounded-full text-sm font-medium shadow-lg shadow-black/25 hover:bg-white transition-all active:scale-[0.98] disabled:opacity-40 min-h-[44px]",
    buttonSecondary: "bg-white/[0.08] text-[#F5F5F7] border border-white/[0.12] rounded-full text-sm font-medium hover:bg-white/[0.14] transition-all active:scale-[0.98] min-h-[44px]",
    sectionTitle: "apple-section-title",
    label: "block text-xs font-medium text-[#A1A1A6] tracking-tight mb-1.5 ml-0.5"
};

const SAMPLE_RESERVATIONS = [
    { id: 'sample-res-1', date: getDateOffsetStr(1), time: '19:00 ~ 21:00', title: '[예시] 들불 정기 합주', name: '김뮤직', color: '#6366f1' }
];

const SAMPLE_COORDINATIONS = [
    {
        id: 'sample-coord-1',
        name: '예시: 들불 밴드 1기',
        members: [
            { name: '김기타', color: '#6366f1' },
            { name: '박드럼', color: '#10b981' },
            { name: '이베이스', color: '#f59e0b' }
        ],
        slots: {
            [getDateOffsetStr(2)]: ['김기타', '박드럼'],
            [getDateOffsetStr(3)]: ['김기타', '박드럼', '이베이스'],
            [getDateOffsetStr(5)]: ['김기타', '이베이스']
        }
    }
];

// --- 2. Utilities ---
const helpers = {
    getRandomColor: () => THEME_COLORS[Math.floor(Math.random() * THEME_COLORS.length)],
    getColorForKey: (key) => {
        const str = String(key ?? '');
        let hash = 0;
        for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
        return THEME_COLORS[Math.abs(hash) % THEME_COLORS.length];
    },
    generateId: () => `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    formatDateKey,
    getDateOffsetStr,
    isDateKey: (str) => /^\d{4}-\d{2}-\d{2}$/.test(String(str || '')),
    formatKoreanDate: (dateKey) => {
        if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '';
        const [y, m, d] = dateKey.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        return `${y}년 ${m}월 ${d}일 (${CALENDAR_DAYS[dt.getDay()]})`;
    },
    getMonthCells: (year, month) => {
        const firstDay = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells = [];
        for (let i = 0; i < firstDay; i++) cells.push(null);
        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            cells.push({ day, dateKey });
        }
        return cells;
    },
    getRecommendedDates: (coordinations) => {
        const dateStats = {};
        (coordinations || []).forEach(group => {
            const slots = group.slots || {};
            Object.entries(slots).forEach(([key, members]) => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(members) || members.length === 0) return;
                if (!dateStats[key]) dateStats[key] = { count: 0, teams: [] };
                dateStats[key].count += members.length;
                dateStats[key].teams.push({ teamName: group.name, members });
            });
        });
        let maxCount = 0;
        Object.values(dateStats).forEach(s => { if (s.count > maxCount) maxCount = s.count; });
        const topDates = maxCount > 0
            ? Object.keys(dateStats).filter(k => dateStats[k].count === maxCount).sort()
            : [];
        return { maxCount, dateStats, topDates };
    },
    formatSlotTime: (idx) => {
        const totalMinutes = 9 * 60 + idx * 30;
        const h = Math.floor(totalMinutes / 60) % 24;
        const m = totalMinutes % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    },
    formatSlotEndTime: (idx) => helpers.formatSlotTime(idx + 1),
    parseRouteFromPath: (pathname, chatRooms) => {
        const clean = (pathname || '/').replace(/\/+$/, '') || '/';
        if (clean === '/timeline') return { view: 'timeline', activeChatId: null };
        if (clean === '/coordinate') return { view: 'coordinate', activeChatId: null };
        if (clean === '/notices') return { view: 'notices', activeChatId: null };
        if (clean === '/marketplace') return { view: 'marketplace', activeChatId: null };
        if (clean === '/chat') return { view: 'chat_list', activeChatId: null };
        if (clean.startsWith('/chat/')) {
            const rawId = clean.slice('/chat/'.length);
            const matched = chatRooms.find(r => String(r.id) === rawId);
            if (matched) return { view: 'chat_room', activeChatId: matched.id };
            return { view: 'chat_list', activeChatId: null };
        }
        return { view: 'home', activeChatId: null };
    },
    buildPathFromRoute: (view, activeChatId) => {
        if (view === 'timeline') return '/timeline';
        if (view === 'coordinate') return '/coordinate';
        if (view === 'notices') return '/notices';
        if (view === 'marketplace') return '/marketplace';
        if (view === 'chat_list') return '/chat';
        if (view === 'chat_room' && activeChatId != null) return `/chat/${activeChatId}`;
        return '/';
    }
};

// --- 3. Custom Hooks ---
const useStorage = (key, initialValue) => {
    const [state, setState] = useState(() => {
        try {
            const saved = localStorage.getItem(key);
            if (saved === null) return initialValue;
            const parsed = JSON.parse(saved);
            if (Array.isArray(initialValue) && !Array.isArray(parsed)) return initialValue;
            if (initialValue && typeof initialValue === 'object' && !Array.isArray(initialValue) && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
                return initialValue;
            }
            return parsed;
        } catch (e) { return initialValue; }
    });
    useEffect(() => {
        try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {}
    }, [key, state]);
    return [state, setState];
};

// --- 4. Atomic UI Components ---
const Icon = React.memo(({ name, className = "w-5 h-5" }) => {
    const containerRef = useRef(null);
    useEffect(() => {
        const el = containerRef.current;
        if (!el || !window.lucide) return;
        el.innerHTML = '';
        const i = document.createElement('i');
        i.setAttribute('data-lucide', name);
        i.className = className;
        el.appendChild(i);
        window.lucide.createIcons({ targets: [i] });
    }, [name, className]);
    return <span ref={containerRef} className="inline-flex items-center justify-center shrink-0 pointer-events-none" aria-hidden="true"></span>;
});

class ErrorBoundary extends React.Component {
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
                        <button
                            onClick={() => window.location.reload()}
                            className={`w-full py-3.5 ${STYLES.buttonPrimary}`}
                        >
                            페이지 새로고침
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

const SectionHeader = React.memo(({ title, icon, subtitle }) => (
    <div className="mb-6 md:mb-8">
        <div className="flex items-center space-x-3 mb-1.5">
            <div className="p-2.5 bg-white/[0.07] border border-white/[0.1] rounded-2xl text-[#F5F5F7] shrink-0">
                <Icon name={icon} className="w-5 h-5" />
            </div>
            <h2 className={STYLES.sectionTitle}>{title}</h2>
        </div>
        {subtitle && <p className="text-sm text-[#A1A1A6] font-normal sm:ml-[3.25rem] leading-relaxed">{subtitle}</p>}
    </div>
));

const ModalLayout = ({ title, description, onClose, children, footer }) => {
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

    return (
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
};

// --- 5. Modal Components ---
const GroupModal = ({ onSave, onClose }) => {
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!name.trim()) { setError('팀 이름을 입력해 주세요.'); return; }
        onSave(name.trim());
    };
    return (
        <ModalLayout title="새로운 팀 추가" description="조율할 밴드나 팀 이름을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>팀 만들기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="group-name-input">팀 이름</label>
                <input
                    id="group-name-input"
                    type="text"
                    className={STYLES.input}
                    placeholder="예: 데이식스 커버팀"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                    autoFocus
                />
                {error && <p className="text-xs font-normal text-red-500 mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const MemberModal = ({ onSave, onClose }) => {
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!name.trim()) { setError('멤버 이름을 입력해 주세요.'); return; }
        onSave(name.trim());
    };
    return (
        <ModalLayout title="멤버 초대" description="일정을 함께 맞출 팀원 이름을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>멤버 추가</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="member-name-input">멤버 이름</label>
                <input
                    id="member-name-input"
                    type="text"
                    className={STYLES.input}
                    placeholder="예: 홍길동 (보컬)"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                    autoFocus
                />
                {error && <p className="text-xs font-normal text-red-500 mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const NoticeModal = ({ onSave, onClose }) => {
    const [form, setForm] = useState({ title: '', content: '' });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!form.title.trim() || !form.content.trim()) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title: form.title.trim(), content: form.content.trim() });
    };
    return (
        <ModalLayout title="새 소식 작성" description="공지사항이나 게시글을 작성하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="notice-title-input">제목</label>
                    <input id="notice-title-input" type="text" className={STYLES.input} placeholder="공지 제목을 입력하세요" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="notice-content-input">내용</label>
                    <textarea id="notice-content-input" className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({...form, content: e.target.value}); if (error) setError(''); }}></textarea>
                </div>
                {error && <p className="text-xs font-normal text-red-500 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const EditNoticeModal = ({ notice, onSave, onClose }) => {
    const [form, setForm] = useState({ title: notice.title, content: notice.content });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!form.title.trim() || !form.content.trim()) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title: form.title.trim(), content: form.content.trim() });
    };
    return (
        <ModalLayout title="소식 수정하기" description="게시글 내용을 수정하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>수정 완료</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-title">제목</label>
                    <input id="edit-notice-title" type="text" className={STYLES.input} placeholder="제목" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-content">내용</label>
                    <textarea id="edit-notice-content" className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({...form, content: e.target.value}); if (error) setError(''); }}></textarea>
                </div>
                {error && <p className="text-xs font-normal text-red-500 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const CommentModal = ({ onSave, onClose }) => {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        if (!text.trim()) { setError('댓글 내용을 입력해 주세요.'); return; }
        onSave(text.trim());
    };
    return (
        <ModalLayout title="댓글 작성" description="의견을 남겨주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>댓글 달기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="comment-input">댓글 내용</label>
                <textarea id="comment-input" className={`${STYLES.input} h-24 resize-none`} placeholder="댓글 내용..." value={text} onChange={e => { setText(e.target.value); if (error) setError(''); }} autoFocus></textarea>
                {error && <p className="text-xs font-normal text-red-500 mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const ReservationModal = ({ tempData, onSave, onClose }) => {
    const [data, setData] = useState(tempData);
    const [error, setError] = useState('');

    const handleSubmit = () => {
        if (!data.date || !data.title.trim() || !data.name.trim()) {
            setError('날짜, 합주 제목, 예약자 이름을 모두 입력해 주세요.');
            return;
        }
        onSave({ ...data, time: (data.time || '').trim(), title: data.title.trim(), name: data.name.trim() });
    };

    return (
        <ModalLayout title="합주 일정 등록" description="캘린더에 기록할 합주 일정을 입력해 주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>일정 저장하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className={STYLES.label} htmlFor="res-date-input">날짜</label>
                        <input id="res-date-input" type="date" className={STYLES.input} value={data.date || ''} onChange={e => { setData({...data, date: e.target.value}); if (error) setError(''); }} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="res-time-input">시간 (선택)</label>
                        <input id="res-time-input" type="text" className={STYLES.input} placeholder="예: 19:00 ~ 21:00" value={data.time || ''} onChange={e => setData({...data, time: e.target.value})} />
                    </div>
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-title-input">합주 제목 / 팀 이름</label>
                    <input id="res-title-input" type="text" className={STYLES.input} placeholder="예: [정기] 들불 밴드 합주" value={data.title} onChange={e => { setData({...data, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-name-input">예약자 이름</label>
                    <input id="res-name-input" type="text" className={STYLES.input} placeholder="예: 김뮤직" value={data.name} onChange={e => { setData({...data, name: e.target.value}); if (error) setError(''); }} onKeyDown={e => e.key === 'Enter' && handleSubmit()} />
                </div>
                {error && <p role="alert" className="text-xs font-normal text-red-400 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const PostModal = ({ onClose, onSave }) => {
    const [form, setForm] = useState({ title: '', genre: '', appeal: '', instruments: [{ type: '', member: '' }] });
    const [error, setError] = useState('');

    const handleSubmit = () => {
        const cleanInst = form.instruments.filter(i => i.type.trim());
        if (!form.title.trim() || !form.genre.trim() || !form.appeal.trim() || cleanInst.length === 0) {
            setError('공고 제목, 장르, 활동 상세, 최소 1개 이상의 모집 세션을 입력해 주세요.');
            return;
        }
        onSave({
            title: form.title.trim(),
            genre: form.genre.trim(),
            appeal: form.appeal.trim(),
            instruments: cleanInst.map(i => ({ type: i.type.trim(), member: '' }))
        });
    };

    return (
        <ModalLayout title="모집 공고 작성" description="어떤 음악을 함께하고 싶으신가요?" onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>공고 등록</button>
            </>
        }>
            <div className="space-y-5">
                <div><label className={STYLES.label} htmlFor="post-title">공고 제목</label><input id="post-title" type="text" className={STYLES.input} placeholder="예: 90년대 얼터너티브 락 밴드 구합니다" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus /></div>
                <div><label className={STYLES.label} htmlFor="post-genre">주력 장르</label><input id="post-genre" type="text" className={STYLES.input} placeholder="Rock, Jazz 등" value={form.genre} onChange={e => { setForm({...form, genre: e.target.value}); if (error) setError(''); }} /></div>
                <div><label className={STYLES.label} htmlFor="post-appeal">활동 상세 / 어필</label><textarea id="post-appeal" className={`${STYLES.input} h-28 resize-none`} placeholder="연습 주기, 지향점 등을 자유롭게 적어주세요." value={form.appeal} onChange={e => { setForm({...form, appeal: e.target.value}); if (error) setError(''); }}></textarea></div>
                <div>
                    <div className="flex justify-between items-center mb-3"><label className={STYLES.label}>모집 세션</label><button type="button" onClick={() => setForm({...form, instruments: [...form.instruments, { type: '', member: '' }]})} className="text-xs font-medium text-zinc-200 hover:text-white hover:underline">+ 세션 추가</button></div>
                    <div className="space-y-2">
                        {form.instruments.map((inst, idx) => (
                            <div key={idx} className="flex items-center space-x-2">
                                <input type="text" className={STYLES.input} placeholder="기타, 드럼, 베이스 등" value={inst.type} onChange={e => {
                                    const newInst = form.instruments.map((item, i) => i === idx ? { ...item, type: e.target.value } : item);
                                    setForm({...form, instruments: newInst});
                                    if (error) setError('');
                                }} />
                                {form.instruments.length > 1 && (
                                    <button type="button" onClick={() => setForm({...form, instruments: form.instruments.filter((_, i) => i !== idx)})} className="p-3 text-zinc-400 hover:text-red-400 rounded-xl hover:bg-red-500/10 transition-colors" aria-label="세션 삭제" title="세션 삭제">
                                        <Icon name="x" className="w-4 h-4" />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
                {error && <p className="text-xs font-normal text-red-500 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const HelpModal = ({ onClose }) => {
    const guides = [
        {
            icon: 'calendar-days',
            title: '1. 합주실 예약 캘린더',
            desc: '월간 캘린더에서 원하는 날짜를 눌러 합주 일정을 적어둘 수 있습니다. 일정 조율에서 가장 많은 체크를 받은 날짜는 초록색 [★ 추천]으로 강조 표시됩니다.'
        },
        {
            icon: 'layout-grid',
            title: '2. 캘린더 날짜별 일정 조율',
            desc: '팀을 만들고 멤버를 초대한 뒤, 내 이름을 눌러 캘린더에서 가능한 날짜를 체크하세요. 가장 많이 겹치는 날짜가 자동으로 추천 날짜로 연동됩니다.'
        },
        {
            icon: 'users',
            title: '3. 시장통에서 멤버 구하기',
            desc: '상단 [시장통] 메뉴에서 모집 공고를 올리거나, 원하는 악기/세션에 이름을 입력하고 [지원하기] 버튼을 눌러 바로 참여할 수 있습니다.'
        },
        {
            icon: 'message-circle',
            title: '4. 소식통 & 메시지',
            desc: '아지트 소식통에서 공지를 작성·수정하고 댓글을 펼쳐볼 수 있으며, 상단 [메시지] 메뉴에서 커뮤니티 채널에 참여해 대화를 나눌 수 있습니다.'
        }
    ];
    return (
        <ModalLayout title="들불 10초 사용 가이드" description="처음 오신 분들을 위한 핵심 기능 안내입니다." onClose={onClose} footer={
            <button onClick={onClose} className={`w-full py-4 ${STYLES.buttonPrimary}`}>확인했어요</button>
        }>
            <div className="space-y-4">
                {guides.map((g, i) => (
                    <div key={i} className="flex items-start space-x-4 p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800">
                        <div className="p-2.5 bg-zinc-800 text-zinc-200 rounded-xl shrink-0">
                            <Icon name={g.icon} className="w-5 h-5" />
                        </div>
                        <div>
                            <h4 className="font-medium text-zinc-100 text-sm mb-1">{g.title}</h4>
                            <p className="text-xs text-zinc-400 font-normal leading-relaxed">{g.desc}</p>
                        </div>
                    </div>
                ))}
            </div>
        </ModalLayout>
    );
};

// --- 6. UI Components ---
const NAV_ITEMS = [
    { id: 'home', label: '시작 홈', icon: 'home', desc: '전체 메뉴 한눈에 보기' },
    { id: 'timeline', label: '합주실 예약', icon: 'calendar-days', desc: '실시간 예약표 확인·등록' },
    { id: 'coordinate', label: '합주 일정 조율', icon: 'layout-grid', desc: '팀원 가능 시간 히트맵' },
    { id: 'marketplace', label: '시장통', icon: 'users', desc: '밴드 멤버 모집 및 지원' },
    { id: 'notices', label: '아지트 소식통', icon: 'megaphone', desc: '합주실 공지 및 댓글' },
    { id: 'chat_list', label: '메시지', icon: 'message-circle', desc: '커뮤니티 채널 채팅' }
];

const GuestLoginCard = React.memo(({ currentUser, onLogin, onLogout }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');

    if (currentUser) {
        return (
            <div className="mb-8 apple-glass rounded-3xl px-5 py-4 sm:px-6 sm:py-5 border-[#30D158]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in">
                <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] flex items-center justify-center font-medium text-base shrink-0" aria-hidden="true">
                        {currentUser.name.slice(0, 1)}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                            <span className="text-sm sm:text-base font-medium text-[#F5F5F7] truncate">{currentUser.name}님으로 접속 중</span>
                            <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 px-2.5 py-0.5 rounded-full shrink-0">게스트</span>
                        </div>
                        <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                            예약자 이름, 댓글, 채팅, 세션 지원에 내 이름이 자동으로 입력됩니다.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onLogout}
                    className={`${STYLES.buttonSecondary} px-4 py-2 text-xs shrink-0 self-end sm:self-center`}
                >
                    로그아웃 · 사용자 변경
                </button>
            </div>
        );
    }

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName) {
            setError('사용할 이름(닉네임)을 입력해 주세요.');
            return;
        }
        if (password.length < 4) {
            setError('비밀번호는 4자리 이상 입력해 주세요.');
            return;
        }
        const result = onLogin(trimmedName, password);
        if (result && result.error) {
            setError(result.error);
            return;
        }
        setError('');
        setName('');
        setPassword('');
    };

    return (
        <section aria-labelledby="guest-login-heading" className="mb-8 apple-glass rounded-[1.75rem] p-5 sm:p-7 animate-fade-in">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="lg:max-w-sm space-y-2.5">
                    <div className="inline-flex items-center space-x-1.5 text-xs font-medium text-[#30D158] bg-[#30D158]/12 border border-[#30D158]/25 px-3 py-1 rounded-full">
                        <Icon name="user-check" className="w-3.5 h-3.5" />
                        <span>간편 게스트 로그인</span>
                    </div>
                    <h2 id="guest-login-heading" className="text-lg sm:text-xl font-medium text-[#F5F5F7] tracking-tight">
                        이름과 비밀번호만으로 바로 시작
                    </h2>
                    <p id="guest-login-help" className="text-sm text-[#A1A1A6] font-normal leading-relaxed">
                        별도 회원가입 없이 <strong className="text-[#F5F5F7] font-medium">사용할 이름</strong>과 <strong className="text-[#F5F5F7] font-medium">비밀번호(4자 이상)</strong>를 입력하면 바로 입장됩니다. 로그인 없이 아래 메뉴로 먼저 둘러볼 수도 있습니다.
                    </p>
                </div>

                <form onSubmit={handleSubmit} noValidate className="flex-1 lg:max-w-md space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="guest-name-input" className={STYLES.label}>이름 (닉네임)</label>
                            <input
                                id="guest-name-input"
                                type="text"
                                autoComplete="username"
                                aria-required="true"
                                aria-invalid={Boolean(error)}
                                aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                className={STYLES.input}
                                placeholder="예: 김기타"
                                value={name}
                                onChange={e => { setName(e.target.value); if (error) setError(''); }}
                            />
                        </div>
                        <div>
                            <label htmlFor="guest-password-input" className={STYLES.label}>비밀번호 (4자 이상)</label>
                            <div className="relative">
                                <input
                                    id="guest-password-input"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete="current-password"
                                    aria-required="true"
                                    aria-invalid={Boolean(error)}
                                    aria-describedby={error ? 'guest-login-help guest-login-error' : 'guest-login-help'}
                                    className={`${STYLES.input} pr-11`}
                                    placeholder="••••"
                                    value={password}
                                    onChange={e => { setPassword(e.target.value); if (error) setError(''); }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(prev => !prev)}
                                    aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    aria-pressed={showPassword}
                                    title={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                                    className="touch-target absolute right-1 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7] rounded-lg transition-colors flex items-center justify-center"
                                >
                                    <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {error && (
                        <p id="guest-login-error" role="alert" aria-live="assertive" className="text-xs font-medium text-[#FF453A] ml-0.5">
                            {error}
                        </p>
                    )}

                    <button type="submit" className={`w-full py-3 ${STYLES.buttonPrimary}`}>
                        게스트로 시작하기
                    </button>
                </form>
            </div>
        </section>
    );
});

const HomeView = React.memo(({ onNavigate, onOpenHelp, counts, recommendation, currentUser, onLogin, onLogout }) => {
    const topRecLabel = recommendation && recommendation.topDates.length > 0
        ? `추천 ${helpers.formatKoreanDate(recommendation.topDates[0])}`
        : `예약 ${counts.reservations}건`;

    const featuredBlocks = [
        {
            id: 'timeline',
            title: '합주실 예약 캘린더',
            desc: '월간 캘린더에서 합주 일정을 기록하고, 일정 조율에서 가장 많은 체크를 받은 추천 날짜를 바로 확인합니다.',
            icon: 'calendar-days',
            badge: topRecLabel,
            highlight: Boolean(recommendation && recommendation.topDates.length > 0)
        },
        {
            id: 'coordinate',
            title: '합주 일정 조율',
            desc: '팀원들과 캘린더에서 가능한 날짜를 체크해 가장 많은 인원이 모이는 최적의 합주일을 찾습니다.',
            icon: 'layout-grid',
            badge: `팀 ${counts.coordinations}개`,
            highlight: false
        }
    ];

    const secondaryBlocks = [
        {
            id: 'marketplace',
            title: '시장통',
            desc: '밴드 멤버 모집 공고를 올리거나 원하는 악기 세션에 지원하세요.',
            icon: 'users',
            badge: `공고 ${counts.posts}건`
        },
        {
            id: 'notices',
            title: '아지트 소식통',
            desc: '합주실 공지사항과 장비 주의사항을 확인하고 댓글을 남깁니다.',
            icon: 'megaphone',
            badge: `소식 ${counts.notices}개`
        },
        {
            id: 'chat_list',
            title: '메시지',
            desc: '커뮤니티 채널에 참여해 뮤지션들과 실시간으로 소통하세요.',
            icon: 'message-circle',
            badge: `참여 ${counts.joinedRooms}개`
        },
        {
            id: 'help',
            title: '사용 가이드',
            desc: '들불 앱의 핵심 기능을 10초 만에 빠르게 살펴봅니다.',
            icon: 'help-circle',
            badge: '도움말'
        }
    ];

    return (
        <section className="min-h-screen flex flex-col justify-center max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-16 animate-fade-in">
            <h1 className="sr-only">합주실 대시보드</h1>

            <GuestLoginCard currentUser={currentUser} onLogin={onLogin} onLogout={onLogout} />

            <div aria-label="주요 메뉴" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
                {featuredBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-6 sm:p-8 flex flex-col justify-between min-h-[190px] sm:min-h-[215px] lg:col-span-6"
                    >
                        <div className="flex items-start justify-between gap-3 mb-6">
                            <div className="p-3.5 bg-white/[0.08] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.1] transition-colors">
                                <Icon name={block.icon} className="w-6 h-6" />
                            </div>
                            <span className={`text-xs font-medium px-3 py-1 rounded-full tabular-nums ${block.highlight ? 'bg-[#30D158]/18 text-[#30D158] border border-[#30D158]/35' : 'bg-white/[0.08] text-[#F5F5F7] border border-white/[0.1]'}`}>
                                {block.highlight ? `★ ${block.badge}` : block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <h2 className="text-xl sm:text-2xl font-semibold text-[#F5F5F7] tracking-tight">
                                    {block.title}
                                </h2>
                                <Icon name="arrow-right" className="w-5 h-5 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-sm text-[#A1A1A6] font-normal leading-relaxed">
                                {block.desc}
                            </p>
                        </div>
                    </button>
                ))}

                {secondaryBlocks.map(block => (
                    <button
                        key={block.id}
                        type="button"
                        onClick={() => block.id === 'help' ? onOpenHelp() : onNavigate(block.id)}
                        className="group text-left apple-bento-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between min-h-[168px] lg:col-span-3"
                    >
                        <div className="flex items-start justify-between gap-2 mb-5">
                            <div className="p-3 bg-white/[0.07] group-hover:bg-[#F5F5F7] text-[#F5F5F7] group-hover:text-black rounded-2xl border border-white/[0.09] transition-colors">
                                <Icon name={block.icon} className="w-5 h-5" />
                            </div>
                            <span className="text-xs font-medium text-[#A1A1A6] bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 rounded-full tabular-nums">
                                {block.badge}
                            </span>
                        </div>
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <h2 className="text-base sm:text-lg font-semibold text-[#F5F5F7] tracking-tight">
                                    {block.title}
                                </h2>
                                <Icon name="arrow-right" className="w-4 h-4 text-[#7A7A80] group-hover:text-[#30D158] group-hover:translate-x-1 transition-all shrink-0" />
                            </div>
                            <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal leading-relaxed">
                                {block.desc}
                            </p>
                        </div>
                    </button>
                ))}
            </div>
        </section>
    );
});

const Sidebar = React.memo(({ currentView, onNavigate, onOpenHelp, isMobileOpen, onCloseMobile, currentUser, onLogout }) => {
    useEffect(() => {
        if (!isMobileOpen) return;
        const handleEsc = (e) => { if (e.key === 'Escape') onCloseMobile(); };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [isMobileOpen, onCloseMobile]);

    const handleSelect = (id) => {
        onNavigate(id);
        onCloseMobile();
    };

    const isActive = (id) => currentView === id || (id === 'chat_list' && currentView === 'chat_room');
    const primaryNav = NAV_ITEMS.slice(0, 3);
    const communityNav = NAV_ITEMS.slice(3);

    return (
        <>
            {isMobileOpen && (
                <div
                    onClick={onCloseMobile}
                    className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden animate-fade-in"
                    aria-hidden="true"
                />
            )}
            <aside
                aria-label="세로 메뉴바"
                className={`fixed inset-y-0 left-0 z-50 w-[256px] apple-sidebar flex flex-col justify-between p-4 sm:p-5 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shrink-0 ${isMobileOpen ? 'translate-x-0 shadow-2xl shadow-black/70' : '-translate-x-full'}`}
            >
                <div className="space-y-6 overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between px-1.5 pt-1">
                        <div
                            onClick={() => handleSelect('home')}
                            tabIndex="0"
                            role="button"
                            aria-label="시작 페이지로 이동"
                            title="시작 페이지로 이동"
                            onKeyDown={e => e.key === 'Enter' && handleSelect('home')}
                            className="flex items-center space-x-3 cursor-pointer group"
                        >
                            <div className="w-9 h-9 bg-[#F5F5F7] rounded-xl flex items-center justify-center shadow-md shadow-black/30 transition-transform group-hover:scale-105 shrink-0">
                                <Icon name="mic-2" className="text-black w-5 h-5" />
                            </div>
                            <div>
                                <div className="text-base font-medium text-[#F5F5F7] leading-none tracking-tight">들불</div>
                                <span className="text-[11px] font-medium text-[#A1A1A6]">합주실 대시보드</span>
                            </div>
                        </div>
                        <button
                            onClick={onCloseMobile}
                            className="lg:hidden touch-target p-2 rounded-full text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors flex items-center justify-center"
                            aria-label="메뉴 닫기"
                        >
                            <Icon name="x" className="w-5 h-5" />
                        </button>
                    </div>

                    <nav className="space-y-5" aria-label="메인 메뉴">
                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">합주실</div>
                            <div className="space-y-1">
                                {primaryNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-white/[0.13] text-[#F5F5F7] font-medium shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06]'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#30D158]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="px-3 mb-2 text-[11px] font-medium text-[#7A7A80] tracking-wide">커뮤니티</div>
                            <div className="space-y-1">
                                {communityNav.map(item => {
                                    const active = isActive(item.id);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleSelect(item.id)}
                                            title={item.desc}
                                            aria-current={active ? 'page' : undefined}
                                            className={`touch-target w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${active ? 'bg-white/[0.13] text-[#F5F5F7] font-medium shadow-sm' : 'text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/[0.06]'}`}
                                        >
                                            <span className="flex items-center space-x-3 min-w-0">
                                                <Icon name={item.icon} className={`w-4 h-4 shrink-0 ${active ? 'text-[#30D158]' : ''}`} />
                                                <span className="truncate">{item.label}</span>
                                            </span>
                                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#30D158] shrink-0" aria-hidden="true"></span>}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </nav>
                </div>

                <div className="pt-4 border-t border-white/[0.08] space-y-2.5 safe-bottom">
                    {currentUser ? (
                        <div className="p-3 rounded-2xl apple-surface-2 flex items-center justify-between gap-2">
                            <div className="flex items-center space-x-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full bg-[#30D158]/15 border border-[#30D158]/35 text-[#30D158] flex items-center justify-center text-xs font-medium shrink-0" aria-hidden="true">
                                    {currentUser.name.slice(0, 1)}
                                </div>
                                <div className="min-w-0">
                                    <div className="text-xs font-medium text-[#F5F5F7] truncate">{currentUser.name}</div>
                                    <div className="text-[11px] text-[#A1A1A6]">게스트 접속 중</div>
                                </div>
                            </div>
                            <button
                                onClick={() => { onLogout(); onCloseMobile(); }}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] hover:bg-white/10 transition-colors shrink-0"
                                title="로그아웃"
                            >
                                로그아웃
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => handleSelect('home')}
                            className={`w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs ${STYLES.buttonPrimary}`}
                        >
                            <Icon name="user-check" className="w-4 h-4" />
                            <span>게스트 로그인</span>
                        </button>
                    )}
                    <button
                        onClick={() => { onOpenHelp(); onCloseMobile(); }}
                        className={`w-full flex items-center justify-center space-x-2 px-4 py-2.5 text-xs ${STYLES.buttonSecondary}`}
                    >
                        <Icon name="help-circle" className="w-4 h-4" />
                        <span>10초 사용 가이드</span>
                    </button>
                </div>
            </aside>
        </>
    );
});

const MobileTopBar = React.memo(({ currentView, onOpenMenu, onNavigate, onOpenHelp }) => {
    const currentItem = NAV_ITEMS.find(i => i.id === currentView || (i.id === 'chat_list' && currentView === 'chat_room'));
    return (
        <header className="lg:hidden sticky top-0 z-30 apple-topbar px-4 pb-3 flex items-center justify-between gap-2" role="banner">
            <button
                onClick={onOpenMenu}
                aria-label="메뉴 열기"
                className="touch-target flex items-center space-x-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-all"
            >
                <Icon name="menu" className="w-4 h-4" />
                <span>메뉴</span>
            </button>
            <button
                onClick={() => onNavigate('home')}
                className="flex items-center space-x-2 text-sm font-medium text-[#F5F5F7] truncate px-2 py-1"
                title="시작 페이지로 이동"
            >
                <span>{currentItem ? currentItem.label : '들불'}</span>
            </button>
            <button
                onClick={onOpenHelp}
                aria-label="사용법 도움말 열기"
                className="touch-target p-2 rounded-full bg-white/[0.08] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-all flex items-center justify-center"
                title="사용법"
            >
                <Icon name="help-circle" className="w-4 h-4" />
            </button>
        </header>
    );
});

const OnboardingBanner = React.memo(({ onOpenHelp, onDismiss }) => (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6">
        <div className="apple-glass rounded-3xl p-5 md:px-6 md:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-start md:items-center space-x-3.5">
                <div className="p-2.5 bg-[#30D158]/15 border border-[#30D158]/30 text-[#30D158] rounded-2xl shrink-0">
                    <Icon name="info" className="w-5 h-5" />
                </div>
                <div>
                    <div className="text-sm font-medium text-[#F5F5F7]">들불 합주실이 처음이신가요?</div>
                    <p className="text-xs sm:text-sm text-[#A1A1A6] font-normal mt-0.5 leading-relaxed">
                        캘린더에서 <strong className="text-[#F5F5F7] font-medium">날짜를 눌러 합주 일정을 기록</strong>하고, 일정 조율에서 최다 체크를 받은 <strong className="text-[#30D158] font-medium">★ 추천 날짜</strong>를 확인해 보세요.
                    </p>
                </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                <button onClick={onOpenHelp} className={`${STYLES.buttonPrimary} px-4 py-2 text-xs`}>
                    자세히 보기
                </button>
                <button onClick={onDismiss} className={`${STYLES.buttonSecondary} px-3.5 py-2 text-xs`} aria-label="안내 배너 닫기">
                    닫기
                </button>
            </div>
        </div>
    </div>
));

const TimetableSection = React.memo(({ reservations, recommendation, onAddReservationForDate, onDeleteReservation }) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [selectedDate, setSelectedDate] = useState(todayKey);

    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    const reservationsByDate = useMemo(() => {
        const map = {};
        (reservations || []).forEach(res => {
            if (!res.date) return;
            if (!map[res.date]) map[res.date] = [];
            map[res.date].push(res);
        });
        return map;
    }, [reservations]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    const jumpToDate = (dateKey) => {
        if (!helpers.isDateKey(dateKey)) return;
        const [y, m] = dateKey.split('-').map(Number);
        setViewDate({ year: y, month: m - 1 });
        setSelectedDate(dateKey);
    };

    const selectedList = reservationsByDate[selectedDate] || [];
    const selectedRecInfo = recommendation?.dateStats?.[selectedDate];
    const isSelectedTopRec = Boolean(recommendation?.topDates?.includes(selectedDate));

    return (
        <div className="space-y-4">
            {recommendation && recommendation.topDates.length > 0 && (
                <div className="apple-glass border-[#30D158]/35 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
                    <div className="flex items-start sm:items-center space-x-2.5">
                        <Icon name="sparkles" className="w-4 h-4 text-[#30D158] shrink-0 mt-0.5 sm:mt-0" />
                        <div className="text-xs sm:text-sm font-medium text-[#F5F5F7]">
                            <span className="text-[#30D158] font-medium">일정 조율 추천 날짜</span> <span className="text-[#A1A1A6] tabular-nums">(최다 {recommendation.maxCount}명 가능)</span>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {recommendation.topDates.map(dk => (
                            <button
                                key={dk}
                                type="button"
                                onClick={() => jumpToDate(dk)}
                                className="touch-target px-3.5 py-1.5 rounded-full bg-[#30D158]/16 hover:bg-[#30D158]/28 border border-[#30D158]/40 text-[#F5F5F7] text-xs font-medium tabular-nums transition-all"
                            >
                                ★ {helpers.formatKoreanDate(dk)}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className={STYLES.card}>
                <div className="p-4 sm:p-6 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center space-x-2">
                        <button onClick={() => moveMonth(-1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="이전 달">
                            <Icon name="chevron-left" className="w-4 h-4" />
                        </button>
                        <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] min-w-[120px] text-center tabular-nums tracking-tight">
                            {viewDate.year}년 {viewDate.month + 1}월
                        </h3>
                        <button onClick={() => moveMonth(1)} className="touch-target p-2 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] transition-colors flex items-center justify-center" aria-label="다음 달">
                            <Icon name="chevron-right" className="w-4 h-4" />
                        </button>
                        <button onClick={() => jumpToDate(todayKey)} className="touch-target px-3.5 py-1.5 rounded-full bg-white/[0.07] border border-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.14] text-xs font-medium transition-colors">
                            오늘
                        </button>
                    </div>
                    <button
                        onClick={() => onAddReservationForDate(selectedDate)}
                        className={`${STYLES.buttonPrimary} px-4 py-2 text-xs flex items-center space-x-1.5`}
                    >
                        <Icon name="plus-circle" className="w-4 h-4" />
                        <span>합주 일정 추가</span>
                    </button>
                </div>

                <div className="p-3 sm:p-5">
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
                        {CALENDAR_DAYS.map((d, i) => (
                            <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-[#FF453A]/85' : 'text-[#A1A1A6]'}`}>
                                {d}
                            </div>
                        ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                        {cells.map((cell, idx) => {
                            if (!cell) return <div key={`empty-${idx}`} className="min-h-[72px] sm:min-h-[96px] rounded-2xl bg-white/[0.015]"></div>;
                            const dayRes = reservationsByDate[cell.dateKey] || [];
                            const isToday = cell.dateKey === todayKey;
                            const isSelected = cell.dateKey === selectedDate;
                            const isTopRec = Boolean(recommendation?.topDates?.includes(cell.dateKey));
                            const recCount = recommendation?.dateStats?.[cell.dateKey]?.count || 0;

                            return (
                                <button
                                    key={cell.dateKey}
                                    type="button"
                                    onClick={() => setSelectedDate(cell.dateKey)}
                                    onDoubleClick={() => onAddReservationForDate(cell.dateKey)}
                                    aria-label={`${helpers.formatKoreanDate(cell.dateKey)}, 일정 ${dayRes.length}건${isTopRec ? `, 추천 날짜 ${recCount}명 가능` : ''}`}
                                    aria-pressed={isSelected}
                                    className={`min-h-[72px] sm:min-h-[96px] p-1.5 sm:p-2 rounded-2xl border text-left flex flex-col justify-between transition-all touch-manipulation relative ${
                                        isTopRec
                                            ? (isSelected ? 'bg-[#30D158]/20 border-[#30D158] ring-2 ring-[#30D158]/40 shadow-lg shadow-[#30D158]/15' : 'bg-[#30D158]/10 border-[#30D158]/55 hover:bg-[#30D158]/18')
                                            : (isSelected ? 'bg-white/[0.12] border-white/50 shadow-md' : 'bg-white/[0.03] border-white/[0.07] hover:border-white/[0.18] hover:bg-white/[0.06]')
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1 w-full">
                                        <span className={`text-xs font-medium tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${
                                            isToday ? 'bg-[#F5F5F7] text-black font-medium' : isTopRec ? 'text-[#30D158]' : 'text-[#F5F5F7]'
                                        }`}>
                                            {cell.day}
                                        </span>
                                        {isTopRec && (
                                            <span className="text-[11px] font-medium bg-[#30D158] text-black px-1.5 py-0.5 rounded-full leading-none shrink-0">
                                                추천
                                            </span>
                                        )}
                                    </div>
                                    <div className="space-y-1 mt-1 w-full overflow-hidden">
                                        {dayRes.slice(0, 2).map(r => (
                                            <div key={r.id} style={{ backgroundColor: r.color }} className="text-[11px] font-medium text-white px-1.5 py-0.5 rounded-md truncate tabular-nums">
                                                {r.time ? `${r.time.split('~')[0].trim()} ` : ''}{r.title}
                                            </div>
                                        ))}
                                        {dayRes.length > 2 && (
                                            <div className="text-[11px] font-medium text-[#A1A1A6] pl-1 tabular-nums">+{dayRes.length - 2}건</div>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className={`${STYLES.card} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-base sm:text-lg font-medium text-[#F5F5F7] tabular-nums tracking-tight">{helpers.formatKoreanDate(selectedDate)}</h4>
                            {isSelectedTopRec && (
                                <span className="text-xs font-medium bg-[#30D158] text-black px-2.5 py-0.5 rounded-full tabular-nums">
                                    ★ 추천 ({selectedRecInfo.count}명 가능)
                                </span>
                            )}
                        </div>
                        {selectedRecInfo && (
                            <p className="text-xs sm:text-sm text-[#30D158]/90 font-medium mt-1">
                                일정 조율 가능 멤버: {selectedRecInfo.teams.map(t => `${t.teamName}(${t.members.join(', ')})`).join(' · ')}
                            </p>
                        )}
                    </div>
                    <button
                        onClick={() => onAddReservationForDate(selectedDate)}
                        className={`${STYLES.buttonSecondary} px-4 py-2 text-xs`}
                    >
                        + 이 날짜에 일정 적기
                    </button>
                </div>

                {selectedList.length === 0 ? (
                    <div className="py-8 text-center rounded-2xl bg-white/[0.025] border border-dashed border-white/[0.1]">
                        <p className="text-sm font-medium text-[#A1A1A6]">이 날짜에 등록된 합주 일정이 없습니다.</p>
                    </div>
                ) : (
                    <div className="space-y-2.5">
                        {selectedList.map(res => (
                            <div key={res.id} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-4 rounded-2xl apple-surface-2">
                                <div className="flex items-center space-x-3.5 min-w-0">
                                    <div className="w-2.5 h-10 rounded-full shrink-0" style={{ backgroundColor: res.color }}></div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-[#F5F5F7] truncate">{res.title}</div>
                                        <div className="text-xs font-normal text-[#A1A1A6] mt-0.5 tabular-nums">
                                            {res.time ? `${res.time} · ` : ''}예약자 {res.name}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => onDeleteReservation(res.id)}
                                    className="touch-target flex items-center space-x-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#A1A1A6] hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors shrink-0"
                                >
                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                    <span>삭제</span>
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
});

const MarketplaceDetail = React.memo(({ posts, onAddPost, onDeletePost, onJoinSession, onLeaveSession, currentUserName }) => {
    const [isWriting, setIsWriting] = useState(false);
    const [applicantNames, setApplicantNames] = useState({});

    const handleApply = (postId, idx) => {
        const key = `${postId}-${idx}`;
        const raw = applicantNames[key] !== undefined ? applicantNames[key] : (currentUserName || '');
        const name = raw.trim();
        if (!name) return;
        onJoinSession(postId, idx, name);
        setApplicantNames(prev => ({ ...prev, [key]: '' }));
    };

    return (
        <section className="max-w-7xl mx-auto px-4 md:px-8 py-12 animate-fade-in">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-10">
                <SectionHeader title="시장통" icon="users" subtitle="모집 중인 밴드 공고를 확인하거나, 원하는 악기 세션에 이름을 입력해 바로 지원해 보세요." />
                <button onClick={() => setIsWriting(true)} className={`${STYLES.buttonPrimary} px-8 py-4 flex items-center space-x-2 mb-2`}>
                    <Icon name="plus-circle" className="w-5 h-5" />
                    <span>모집 공고 올리기</span>
                </button>
            </div>
            {posts.length === 0 ? (
                <div className={`${STYLES.card} p-16 text-center`}>
                    <p className="text-zinc-400 font-medium mb-4">아직 등록된 모집 공고가 없습니다.</p>
                    <button onClick={() => setIsWriting(true)} className={`${STYLES.buttonPrimary} px-6 py-3`}>첫 공고 올리기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {posts.map(post => (
                        <div key={post.id} className={`${STYLES.card} p-6 md:p-8 flex flex-col h-full border-t-4 border-t-zinc-500`}>
                            <div className="flex justify-between items-start mb-5 md:mb-6">
                                <span className="px-3 py-1.5 bg-zinc-800 text-zinc-300 text-[10px] font-medium rounded-lg uppercase tracking-widest">{post.genre}</span>
                                <button onClick={() => onDeletePost(post.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors" aria-label="공고 삭제" title="공고 삭제">
                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                    <span>삭제</span>
                                </button>
                            </div>
                            <h3 className="text-xl md:text-2xl font-medium text-zinc-100 mb-3">{post.title}</h3>
                            <p className="text-sm text-zinc-400 mb-6 md:mb-8 font-normal leading-relaxed flex-grow">{post.appeal}</p>
                            <div className="space-y-3 bg-zinc-950/60 border border-zinc-800/80 p-4 md:p-5 rounded-2xl">
                                <div className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest mb-1">모집 세션 (이름 입력 후 지원)</div>
                                {post.instruments.map((inst, idx) => {
                                    const key = `${post.id}-${idx}`;
                                    return (
                                        <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-zinc-900 p-3 rounded-xl border border-zinc-800 shadow-sm">
                                            <span className="text-sm font-medium text-zinc-200 shrink-0">{inst.type}</span>
                                            {inst.member ? (
                                                <div className="flex items-center space-x-1.5">
                                                    <span className="text-xs font-medium text-zinc-100 bg-zinc-800 px-2.5 py-1 rounded-lg">완료: {inst.member}</span>
                                                    <button
                                                        onClick={() => onLeaveSession(post.id, idx)}
                                                        className="text-[11px] font-medium text-zinc-400 hover:text-red-400 px-1.5 py-1 rounded-lg hover:bg-red-500/10 transition-colors"
                                                        title="지원 취소"
                                                        aria-label={`${inst.type} 세션 지원 취소`}
                                                    >
                                                        취소
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex space-x-1.5 w-full sm:w-auto">
                                                    <input
                                                        type="text"
                                                        aria-label={`${inst.type} 지원자 이름`}
                                                        className="text-xs bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder:text-zinc-600 rounded-lg px-2.5 py-1.5 outline-none focus:border-zinc-400 min-w-0 flex-1 sm:flex-none sm:w-28 font-medium"
                                                        placeholder="내 이름"
                                                        value={applicantNames[key] !== undefined ? applicantNames[key] : (currentUserName || '')}
                                                        onChange={e => setApplicantNames(prev => ({ ...prev, [key]: e.target.value }))}
                                                        onKeyDown={e => { if (e.key === 'Enter') handleApply(post.id, idx); }}
                                                    />
                                                    <button
                                                        onClick={() => handleApply(post.id, idx)}
                                                        className="text-xs font-medium text-zinc-950 bg-zinc-100 px-3 py-1.5 rounded-lg hover:bg-white transition-all shrink-0"
                                                    >
                                                        지원하기
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {isWriting && <PostModal onClose={() => setIsWriting(false)} onSave={(d) => { onAddPost(d); setIsWriting(false); }} />}
        </section>
    );
});

const ChatPreview = React.memo(({ joinedRooms, messages, onEnterRoom, onSeeAll }) => (
    <div className={`${STYLES.card} h-full flex flex-col`}>
        <div className="p-6 border-b border-zinc-800 flex justify-between items-center bg-zinc-950/40">
            <h3 className="font-medium text-zinc-100 tracking-tight">참여 중인 팀 채널</h3>
            <button onClick={onSeeAll} className="text-xs font-medium text-zinc-300 hover:text-white hover:underline">전체 채널 보기</button>
        </div>
        <div className="flex-grow overflow-y-auto custom-scrollbar p-4 space-y-2">
            {joinedRooms.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                    <Icon name="message-square" className="w-10 h-10 mb-2 text-zinc-600" />
                    <span className="text-xs font-medium text-zinc-400 mb-3">참여 중인 채널이 없습니다</span>
                    <button onClick={onSeeAll} className="text-xs font-medium text-zinc-100 bg-zinc-800 px-4 py-2 rounded-xl hover:bg-zinc-700">채널 찾아보기</button>
                </div>
            ) : joinedRooms.map(room => {
                const roomMsgs = messages[room.id] || [];
                const lastMsg = roomMsgs[roomMsgs.length - 1];
                return (
                    <div
                        key={room.id}
                        onClick={() => onEnterRoom(room.id)}
                        tabIndex="0"
                        role="button"
                        aria-label={`${room.name} 채널 입장`}
                        onKeyDown={e => e.key === 'Enter' && onEnterRoom(room.id)}
                        className="p-4 rounded-2xl hover:bg-zinc-800/70 cursor-pointer transition-colors border border-transparent hover:border-zinc-700 flex items-center space-x-3"
                    >
                        <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center text-zinc-200 font-medium shrink-0">#</div>
                        <div className="min-w-0">
                            <div className="text-sm font-medium text-zinc-100 truncate">{room.name}</div>
                            <div className="text-xs text-zinc-400 font-medium truncate">
                                {lastMsg ? lastMsg.text : '클릭해 대화를 시작하세요'}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    </div>
));

const ChatMainView = React.memo(({ rooms, joinedIds, onJoin, onEnter }) => (
    <section className="max-w-4xl mx-auto px-4 md:px-8 py-12 animate-fade-in">
        <SectionHeader title="커뮤니티 채널" icon="message-circle" subtitle="다른 뮤지션들과 소통하고 정보를 나누세요. 채널 참여 후 바로 대화할 수 있습니다." />
        <div className="grid gap-6">
            {rooms.map(room => (
                <div key={room.id} className={`${STYLES.card} p-6 md:p-8 flex flex-wrap gap-4 justify-between items-center`}>
                    <div className="flex items-center space-x-5">
                        <div className="w-14 h-14 bg-zinc-800 rounded-2xl flex items-center justify-center text-zinc-200 text-xl font-medium shrink-0">#</div>
                        <div>
                            <h4 className="font-medium text-xl text-zinc-100">{room.name}</h4>
                            <p className="text-sm text-zinc-400 font-normal">{room.description}</p>
                        </div>
                    </div>
                    {joinedIds.includes(room.id) ? (
                        <button onClick={() => onEnter(room.id)} className={`${STYLES.buttonPrimary} px-8 py-3`}>입장하기</button>
                    ) : (
                        <button onClick={() => onJoin(room.id)} className={`${STYLES.buttonSecondary} px-8 py-3`}>채널 참여</button>
                    )}
                </div>
            ))}
        </div>
    </section>
));

const ChatRoomView = React.memo(({ room, messages, onSendMessage, onBack, currentUserName }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    const handleSend = () => {
        if (!text.trim() || !room) return;
        onSendMessage(room.id, text.trim());
        setText('');
    };

    return (
        <section className="max-w-3xl mx-3 sm:mx-auto h-[calc(100dvh-145px)] sm:h-[82vh] flex flex-col apple-glass rounded-3xl sm:rounded-[2rem] overflow-hidden my-3 sm:my-6 animate-fade-in">
            <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/[0.08] bg-black/25 text-[#F5F5F7] flex items-center justify-between">
                <div className="flex items-center space-x-3 min-w-0">
                    <button onClick={onBack} className="touch-target flex items-center space-x-1 px-3 py-1.5 hover:bg-white/10 rounded-full transition-colors text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] shrink-0" aria-label="채널 목록으로 돌아가기" title="채널 목록으로 돌아가기">
                        <Icon name="chevron-left" className="w-4 h-4" />
                        <span>목록</span>
                    </button>
                    <div className="min-w-0">
                        <h3 className="font-medium text-base sm:text-lg truncate tracking-tight">#{room?.name}</h3>
                        <p className="text-xs font-normal text-[#A1A1A6] truncate">{room?.description}</p>
                    </div>
                </div>
            </div>
            <div ref={scrollRef} className="flex-grow overflow-y-auto p-4 sm:p-6 space-y-3.5 custom-scrollbar bg-black/15">
                {messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm font-normal text-[#7A7A80]">
                        첫 메시지를 남겨 대화를 시작해 보세요.
                    </div>
                ) : messages.map((m, i) => {
                    const isMineMsg = Boolean(m.isMine || (currentUserName && m.sender === currentUserName));
                    const timeStr = m.time ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                    return (
                        <div key={i} className={`flex flex-col ${isMineMsg ? 'items-end' : 'items-start'}`}>
                            {!isMineMsg && <div className="text-xs font-medium text-[#A1A1A6] mb-1 ml-2">{m.sender}</div>}
                            <div className={`flex items-end gap-2 max-w-[85%] sm:max-w-[75%] ${isMineMsg ? 'flex-row-reverse' : 'flex-row'}`}>
                                <div className={`px-4 py-2.5 rounded-[1.25rem] shadow-sm ${isMineMsg ? 'bg-[#F5F5F7] text-black rounded-br-sm' : 'bg-white/[0.1] text-[#F5F5F7] rounded-bl-sm border border-white/[0.08]'}`}>
                                    <div className="text-sm font-normal leading-relaxed break-words">{m.text}</div>
                                </div>
                                {timeStr && <span className="text-[11px] text-[#7A7A80] tabular-nums shrink-0 pb-0.5">{timeStr}</span>}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="p-3.5 sm:p-5 safe-bottom bg-black/25 border-t border-white/[0.08] flex items-center space-x-2.5">
                <input
                    type="text"
                    aria-label="채팅 메시지 입력"
                    className={`${STYLES.input} rounded-full px-5`}
                    placeholder="메시지 입력..."
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSend()}
                />
                <button onClick={handleSend} title="메시지 전송" aria-label="메시지 전송" className="touch-target bg-[#F5F5F7] text-black px-4 sm:px-5 py-2.5 rounded-full shadow-lg hover:bg-white transition-all active:scale-95 flex items-center justify-center space-x-1.5 font-medium text-sm shrink-0">
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});

const CoordinationSection = React.memo(({ coordinations, onAddGroup, onAddMember, onSetSlot, onGoToReservation }) => {
    const todayKey = helpers.getDateOffsetStr(0);
    const [activeGroupId, setActiveGroupId] = useState(() => coordinations[0]?.id || null);
    const [activeMemberName, setActiveMemberName] = useState(null);
    const [viewDate, setViewDate] = useState(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [inspectedDate, setInspectedDate] = useState(null);
    const activeGroup = coordinations.find(g => g.id === activeGroupId) || null;
    const currentMember = activeGroup?.members?.find(m => m.name === activeMemberName);
    const cells = useMemo(() => helpers.getMonthCells(viewDate.year, viewDate.month), [viewDate.year, viewDate.month]);

    useEffect(() => {
        if (!activeGroupId && coordinations.length > 0) {
            setActiveGroupId(coordinations[0].id);
        } else if (activeGroupId && !coordinations.some(g => g.id === activeGroupId)) {
            setActiveGroupId(coordinations[0]?.id || null);
            setActiveMemberName(null);
        }
    }, [coordinations, activeGroupId]);

    const groupMaxCount = useMemo(() => {
        if (!activeGroup) return 0;
        let max = 0;
        Object.entries(activeGroup.slots || {}).forEach(([k, members]) => {
            if (helpers.isDateKey(k) && Array.isArray(members) && members.length > max) {
                max = members.length;
            }
        });
        return max;
    }, [activeGroup]);

    const moveMonth = (delta) => {
        setViewDate(prev => {
            const d = new Date(prev.year, prev.month + delta, 1);
            return { year: d.getFullYear(), month: d.getMonth() };
        });
    };

    return (
        <section className="animate-fade-in">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-8">
                <SectionHeader title="합주 일정 조율" icon="layout-grid" subtitle="캘린더에서 가능한 날짜를 체크하세요. 가장 많은 체크를 받은 날짜는 합주실 예약 캘린더에 추천으로 강조됩니다." />
                <button onClick={onAddGroup} className={`${STYLES.buttonSecondary} px-6 py-3 mb-2`}>+ 새로운 팀 추가</button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 lg:gap-10">
                <div className="lg:col-span-1 space-y-4">
                    {coordinations.length === 0 ? (
                        <div className="p-6 rounded-[2rem] bg-zinc-900/70 border border-dashed border-zinc-800 text-center">
                            <p className="text-xs font-normal text-zinc-400 mb-3">등록된 팀이 없습니다</p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonPrimary} px-4 py-2.5 text-xs`}>+ 첫 팀 만들기</button>
                        </div>
                    ) : coordinations.map(g => (
                        <div
                            key={g.id}
                            onClick={() => { setActiveGroupId(g.id); setActiveMemberName(null); setInspectedDate(null); }}
                            tabIndex="0"
                            role="button"
                            onKeyDown={e => e.key === 'Enter' && (setActiveGroupId(g.id), setActiveMemberName(null))}
                            className={`p-5 sm:p-6 rounded-[2rem] cursor-pointer border-2 transition-all ${activeGroupId === g.id ? 'border-zinc-200 bg-zinc-900 shadow-xl scale-[1.02]' : 'border-zinc-800/80 bg-zinc-900/60 hover:border-zinc-700'}`}
                        >
                            <div className="font-medium text-zinc-100 truncate text-lg">{g.name}</div>
                            <div className="text-xs text-zinc-400 font-medium mt-1">{g.members?.length || 0}명 참여</div>
                        </div>
                    ))}
                    {activeGroup && (
                        <div className="animate-fade-in bg-zinc-900/80 backdrop-blur-md p-5 sm:p-7 rounded-[2rem] border border-zinc-800 shadow-sm mt-4">
                            <div className="flex justify-between items-center mb-4">
                                <h4 className={STYLES.label}>모드 선택 및 멤버</h4>
                                <button onClick={() => onAddMember(activeGroupId)} className="text-xs font-medium text-zinc-200 hover:underline">+ 멤버 초대</button>
                            </div>
                            <div className="space-y-2.5">
                                <button
                                    onClick={() => setActiveMemberName(null)}
                                    className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === null ? 'bg-zinc-100 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                >
                                    <Icon name="eye" className="w-4 h-4 mr-3 shrink-0" />
                                    <span className="text-sm font-medium">전체 현황 보기</span>
                                </button>
                                <div className="h-px bg-zinc-800 my-2"></div>
                                {(!activeGroup.members || activeGroup.members.length === 0) ? (
                                    <p className="text-xs text-zinc-500 font-normal text-center py-3">
                                        [+ 멤버 초대]를 눌러 내 이름을 먼저 추가해 보세요.
                                    </p>
                                ) : activeGroup.members.map(m => (
                                    <button
                                        key={m.name}
                                        onClick={() => setActiveMemberName(m.name)}
                                        className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === m.name ? 'bg-zinc-200 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                    >
                                        <div className="w-3 h-3 rounded-full mr-3 border-2 border-zinc-900 shrink-0" style={{ backgroundColor: m.color }}></div>
                                        <span className="text-sm font-medium truncate">{m.name} 날짜 체크</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                <div className="lg:col-span-3">
                    {activeGroup ? (
                        <div className={`${STYLES.card} p-5 sm:p-8 relative select-none`}>
                            <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
                                <div className="flex items-center space-x-2">
                                    <button onClick={() => moveMonth(-1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="이전 달">
                                        <Icon name="chevron-left" className="w-4 h-4" />
                                    </button>
                                    <h3 className="text-base sm:text-lg font-medium text-zinc-100 min-w-[115px] text-center">
                                        {viewDate.year}년 {viewDate.month + 1}월
                                    </h3>
                                    <button onClick={() => moveMonth(1)} className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors" aria-label="다음 달">
                                        <Icon name="chevron-right" className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => { const n = new Date(); setViewDate({ year: n.getFullYear(), month: n.getMonth() }); }} className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 text-xs font-medium transition-colors">
                                        오늘
                                    </button>
                                </div>
                                {activeMemberName ? (
                                    <span className="text-xs font-medium text-zinc-100 bg-zinc-800 border border-zinc-700 px-3.5 py-1.5 rounded-full">
                                        {activeMemberName}님 가능한 날짜를 클릭해 체크하세요
                                    </span>
                                ) : (
                                    <span className="text-xs font-medium text-zinc-400 bg-zinc-800/80 px-3.5 py-1.5 rounded-full">
                                        왼쪽에서 내 이름을 눌러 가능한 날짜를 체크하세요
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 mb-2">
                                {CALENDAR_DAYS.map((d, i) => (
                                    <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? 'text-red-400/80' : 'text-zinc-400'}`}>{d}</div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                                {cells.map((cell, idx) => {
                                    if (!cell) return <div key={`c-empty-${idx}`} className="min-h-[68px] sm:min-h-[84px] rounded-2xl bg-zinc-950/20"></div>;
                                    const membersAtDate = activeGroup.slots?.[cell.dateKey] || [];
                                    const count = membersAtDate.length;
                                    const total = activeGroup.members?.length || 1;
                                    const isSelectedByCurrent = Boolean(activeMemberName && membersAtDate.includes(activeMemberName));
                                    const isTopVoted = !activeMemberName && groupMaxCount > 0 && count === groupMaxCount;
                                    const isToday = cell.dateKey === todayKey;
                                    const heatBg = count > 0 ? `rgba(16, 185, 129, ${Math.min(0.65, 0.16 + (count / total) * 0.45)})` : undefined;

                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            aria-pressed={activeMemberName ? isSelectedByCurrent : undefined}
                                            aria-label={
                                                activeMemberName
                                                    ? `${helpers.formatKoreanDate(cell.dateKey)}, ${activeMemberName} ${isSelectedByCurrent ? '체크됨' : '미체크'}. 클릭해 전환`
                                                    : `${helpers.formatKoreanDate(cell.dateKey)}, ${count}명 가능${count > 0 ? `: ${membersAtDate.join(', ')}` : ''}`
                                            }
                                            onClick={() => {
                                                if (activeMemberName) {
                                                    onSetSlot(activeGroupId, cell.dateKey, activeMemberName, isSelectedByCurrent ? 'remove' : 'add');
                                                } else {
                                                    setInspectedDate(cell.dateKey);
                                                }
                                            }}
                                            style={
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? { backgroundColor: currentMember?.color } : undefined)
                                                    : (heatBg ? { backgroundColor: heatBg } : undefined)
                                            }
                                            className={`min-h-[68px] sm:min-h-[84px] p-2 rounded-2xl border-2 text-left flex flex-col justify-between transition-all touch-manipulation ${
                                                activeMemberName
                                                    ? (isSelectedByCurrent ? 'border-white/90 text-white shadow-lg scale-[1.02]' : 'bg-zinc-950/50 border-zinc-800/80 hover:border-zinc-600 text-zinc-200')
                                                    : (isTopVoted ? 'border-emerald-300 shadow-lg shadow-emerald-500/20 text-white' : count > 0 ? 'border-emerald-500/40 text-zinc-100 hover:border-emerald-400' : 'bg-zinc-950/45 border-zinc-800/80 text-zinc-300 hover:border-zinc-700')
                                            }`}
                                            title={count > 0 ? `${count}명 가능: ${membersAtDate.join(', ')}` : '가능 인원 없음'}
                                        >
                                            <div className="flex items-center justify-between gap-1 w-full">
                                                <span className={`text-xs font-medium tabular-nums w-6 h-6 rounded-full flex items-center justify-center ${
                                                    isToday && !isSelectedByCurrent ? 'bg-[#F5F5F7] text-black font-medium' : ''
                                                }`}>
                                                    {cell.day}
                                                </span>
                                                {isTopVoted && (
                                                    <span className="text-[11px] font-medium bg-[#30D158] text-black px-1.5 py-0.5 rounded-full leading-none">
                                                        최다
                                                    </span>
                                                )}
                                                {activeMemberName && isSelectedByCurrent && (
                                                    <Icon name="check" className="w-4 h-4 text-white shrink-0" />
                                                )}
                                            </div>
                                            <div className="w-full">
                                                {!activeMemberName && count > 0 && (
                                                    <div className="text-xs font-medium text-[#30D158] tabular-nums">{count}명 가능</div>
                                                )}
                                                {activeMemberName && !isSelectedByCurrent && count > 0 && (
                                                    <div className="text-[11px] font-medium text-[#A1A1A6] tabular-nums">{count}명 체크</div>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="mt-6 pt-5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                                <div className="text-xs font-medium text-zinc-400">
                                    {inspectedDate ? (
                                        <span>
                                            <strong className="text-zinc-100">{helpers.formatKoreanDate(inspectedDate)}</strong>:{' '}
                                            {(activeGroup.slots?.[inspectedDate] || []).length > 0
                                                ? `${(activeGroup.slots[inspectedDate]).join(', ')} (${activeGroup.slots[inspectedDate].length}명 가능)`
                                                : '아직 체크한 멤버가 없습니다.'}
                                        </span>
                                    ) : (
                                        <span>날짜를 클릭하면 가능한 멤버 목록을 확인할 수 있습니다.</span>
                                    )}
                                </div>
                                {onGoToReservation && (
                                    <button onClick={onGoToReservation} className="text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline">
                                        추천 날짜 예약하러 가기 →
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="min-h-[340px] lg:h-[500px] flex flex-col items-center justify-center text-center bg-zinc-900/70 backdrop-blur-md rounded-3xl sm:rounded-[3rem] border-2 border-dashed border-zinc-800 p-6 sm:p-8">
                            <div className="p-4 bg-zinc-800 text-zinc-200 rounded-2xl mb-4">
                                <Icon name="layout-grid" className="w-8 h-8" />
                            </div>
                            <h3 className="text-lg font-medium text-zinc-100 mb-2">합주 일정을 맞출 팀을 선택하거나 새로 만드세요</h3>
                            <p className="text-sm text-zinc-400 font-normal mb-6 max-w-md leading-relaxed">
                                ① 팀 만들기 → ② 멤버 초대 → ③ 내 이름을 선택한 뒤 캘린더에서 가능한 날짜를 체크하면 가장 많이 겹치는 날짜가 자동으로 추천됩니다.
                            </p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonPrimary} px-6 py-3.5`}>
                                + 첫 팀 만들기
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
});

const NoticeSection = React.memo(({ notices, onAddNotice, onAddComment, onDeleteNotice, onEditNotice }) => {
    const [editingNotice, setEditingNotice] = useState(null);
    const [openCommentIds, setOpenCommentIds] = useState({});

    const toggleComments = (id) => {
        setOpenCommentIds(prev => ({ ...prev, [id]: !prev[id] }));
    };

    return (
        <section className="animate-fade-in pb-20">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-8">
                <SectionHeader title="아지트 소식통" icon="megaphone" subtitle="합주실 공지사항 및 커뮤니티 게시판입니다." />
                <button onClick={onAddNotice} className={`${STYLES.buttonSecondary} px-8 py-3 mb-2`}>+ 글쓰기</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {notices.map(n => {
                    const commentCount = n.comments?.length || 0;
                    const isOpen = Boolean(openCommentIds[n.id]);
                    return (
                        <div key={n.id} className={`${STYLES.card} p-6 md:p-10 flex flex-col justify-between`}>
                            <div>
                                <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
                                    <h4 className="text-lg sm:text-xl md:text-2xl font-medium text-zinc-100">{n.title}</h4>
                                    <div className="flex items-center space-x-1 shrink-0">
                                        <button onClick={() => setEditingNotice(n)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-all" aria-label="소식 수정" title="글 수정">
                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                            <span>수정</span>
                                        </button>
                                        <button onClick={() => onDeleteNotice(n.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all" aria-label="소식 삭제" title="글 삭제">
                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                            <span>삭제</span>
                                        </button>
                                    </div>
                                </div>
                                <p className="text-zinc-400 font-normal leading-relaxed mb-8 whitespace-pre-line">{n.content}</p>
                            </div>
                            <div>
                                <div className="flex items-center justify-between pt-5 border-t border-zinc-800">
                                    <button
                                        onClick={() => toggleComments(n.id)}
                                        className="flex items-center space-x-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
                                    >
                                        <span>댓글 {commentCount}개</span>
                                        <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} className="w-3.5 h-3.5" />
                                    </button>
                                    <button className="text-xs font-medium text-zinc-200 hover:text-white hover:underline" onClick={() => { setOpenCommentIds(prev => ({ ...prev, [n.id]: true })); onAddComment(n.id); }}>
                                        + 댓글 작성
                                    </button>
                                </div>
                                {isOpen && (
                                    <div className="mt-4 pt-4 border-t border-zinc-800/70 space-y-2.5 animate-fade-in">
                                        {commentCount === 0 ? (
                                            <p className="text-xs text-zinc-500 font-medium">아직 댓글이 없습니다. 첫 댓글을 남겨보세요.</p>
                                        ) : n.comments.map((c, idx) => (
                                            <div key={idx} className="bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3 text-xs">
                                                <span className="font-medium text-zinc-200 mr-2">{c.name}</span>
                                                <span className="font-medium text-zinc-400">{c.text}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            {editingNotice && (
                <EditNoticeModal
                    notice={editingNotice}
                    onSave={(data) => { onEditNotice(editingNotice.id, data); setEditingNotice(null); }}
                    onClose={() => setEditingNotice(null)}
                />
            )}
        </section>
    );
});

// --- 7. Main App ---
const App = () => {
    const chatRooms = useMemo(() => [
        {id: 1, name: '자유수다방', description: '뮤지션들끼리 자유롭게 소통하세요'},
        {id: 2, name: '중고장터', description: '악기 및 장비 거래'}
    ], []);

    const initialRoute = useMemo(() => helpers.parseRouteFromPath(window.location.pathname, chatRooms), [chatRooms]);
    const [view, setView] = useState(initialRoute.view);
    const [activeChatId, setActiveChatId] = useState(initialRoute.activeChatId);
    const [toasts, setToasts] = useState([]);
    const [isHelpOpen, setIsHelpOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    const addToast = useCallback((msg, onUndo = null) => {
        const id = helpers.generateId();
        setToasts(prev => [...prev, { id, msg, onUndo }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), onUndo ? 5000 : 3000);
    }, []);

    const [onboardingDismissed, setOnboardingDismissed] = useStorage('band_onboarding_dismissed', false);
    const [guestUsers, setGuestUsers] = useStorage('band_guest_users', {});
    const [currentUser, setCurrentUser] = useStorage('band_current_user', null);
    const [reservations, setReservations] = useStorage('band_reservations', SAMPLE_RESERVATIONS);
    const [posts, setPosts] = useStorage('band_posts', [{ id: 1, title: '합주실 정기 대관 팀원 구합니다', genre: 'Classic Rock', appeal: '주 1회 합주 가능하신 분 연락주세요!', instruments: [{type: '베이스', member: ''}, {type: '건반', member: '이민호'}] }]);
    const [notices, setNotices] = useStorage('band_notices', [{id: 1, title: '앰프 사용 시 주의사항', content: '사용 후 반드시 전원을 꺼주시고 볼륨을 0으로 낮춰주세요.', comments: []}]);
    const [coordinations, setCoordinations] = useStorage('band_coordinations', SAMPLE_COORDINATIONS);
    const [joinedRoomIds, setJoinedRoomIds] = useStorage('band_joined_rooms', [1]);
    const [messages, setMessages] = useStorage('band_messages', {});

    const [selection, setSelection] = useState(null);
    const [isResModalOpen, setIsResModalOpen] = useState(false);
    const [tempRes, setTempRes] = useState(null);
    const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
    const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
    const [activeCoordGroupId, setActiveCoordGroupId] = useState(null);
    const [isNoticeModalOpen, setIsNoticeModalOpen] = useState(false);
    const [isCommentModalOpen, setIsCommentModalOpen] = useState(false);
    const [activeNoticeId, setActiveNoticeId] = useState(null);

    const joinedRooms = chatRooms.filter(r => joinedRoomIds.includes(r.id));
    const recommendation = useMemo(() => helpers.getRecommendedDates(coordinations), [coordinations]);

    const handleGuestLogin = useCallback((name, password) => {
        const existing = guestUsers[name];
        if (existing) {
            if (existing.password !== password) {
                return { error: '이미 등록된 이름이며 비밀번호가 일치하지 않습니다. 비밀번호를 확인하거나 다른 이름을 사용해 주세요.' };
            }
            setCurrentUser({ name });
            addToast(`${name}님, 다시 오신 걸 환영합니다!`);
            return { ok: true };
        }
        setGuestUsers(prev => ({ ...prev, [name]: { password, createdAt: Date.now() } }));
        setCurrentUser({ name });
        addToast(`${name}님으로 게스트 로그인되었습니다!`);
        return { ok: true };
    }, [guestUsers, setGuestUsers, setCurrentUser, addToast]);

    const handleGuestLogout = useCallback(() => {
        setCurrentUser(null);
        addToast('로그아웃되었습니다.');
    }, [setCurrentUser, addToast]);

    const syncDb = useCallback((runQuery) => {
        if (!supabaseClient) return;
        Promise.resolve(runQuery(supabaseClient))
            .then((res) => {
                if (res && res.error) {
                    console.error('Supabase 동기화 오류:', res.error);
                    addToast('DB 저장 중 오류가 발생했습니다. 콘솔을 확인해 주세요.');
                }
            })
            .catch((err) => {
                console.error('Supabase 네트워크 오류:', err);
                addToast('DB 연결에 실패했습니다.');
            });
    }, [addToast]);

    useEffect(() => {
        if (!supabaseClient) return;
        let cancelled = false;
        Promise.all([
            supabaseClient.from('reservations').select('*').order('created_at', { ascending: true }),
            supabaseClient.from('posts').select('*').order('created_at', { ascending: false }),
            supabaseClient.from('notices').select('*').order('created_at', { ascending: false }),
            supabaseClient.from('coordinations').select('*').order('created_at', { ascending: false }),
            supabaseClient.from('messages').select('*').order('time', { ascending: true })
        ]).then(([resQ, postQ, noticeQ, coordQ, msgQ]) => {
            if (cancelled) return;
            if (!resQ.error && resQ.data) setReservations(resQ.data.map(dbMappers.toReservation));
            if (!postQ.error && postQ.data) setPosts(postQ.data.map(dbMappers.toPost));
            if (!noticeQ.error && noticeQ.data) setNotices(noticeQ.data.map(dbMappers.toNotice));
            if (!coordQ.error && coordQ.data) setCoordinations(coordQ.data.map(dbMappers.toCoordination));
            if (!msgQ.error && msgQ.data) setMessages(dbMappers.toMessagesMap(msgQ.data));
        }).catch((err) => {
            console.error('Supabase 초기 데이터 로드 실패:', err);
        });
        return () => { cancelled = true; };
    }, []);

    const navigate = useCallback((nextView, nextChatId = null) => {
        const targetPath = helpers.buildPathFromRoute(nextView, nextChatId);
        setView(nextView);
        setActiveChatId(nextChatId);
        setIsMobileMenuOpen(false);
        if (window.location.pathname !== targetPath) {
            window.history.pushState({ view: nextView, activeChatId: nextChatId }, '', targetPath);
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
    }, []);

    useEffect(() => {
        const canonical = helpers.buildPathFromRoute(initialRoute.view, initialRoute.activeChatId);
        window.history.replaceState({ view: initialRoute.view, activeChatId: initialRoute.activeChatId }, '', canonical);
    }, [initialRoute]);

    useEffect(() => {
        const handlePopState = (e) => {
            const next = e.state && e.state.view
                ? { view: e.state.view, activeChatId: e.state.activeChatId ?? null }
                : helpers.parseRouteFromPath(window.location.pathname, chatRooms);
            setView(next.view);
            setActiveChatId(next.activeChatId);
            setSelection(null);
            setIsMobileMenuOpen(false);
            setIsResModalOpen(false);
            setIsGroupModalOpen(false);
            setIsMemberModalOpen(false);
            setIsNoticeModalOpen(false);
            setIsCommentModalOpen(false);
            setIsHelpOpen(false);
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, [chatRooms]);

    useEffect(() => {
        if (view === 'timeline') document.title = '합주실 예약 - 들불';
        else if (view === 'coordinate') document.title = '합주 일정 조율 - 들불';
        else if (view === 'notices') document.title = '아지트 소식통 - 들불';
        else if (view === 'marketplace') document.title = '시장통 - 들불';
        else if (view === 'chat_list') document.title = '메시지 - 들불';
        else if (view === 'chat_room') {
            const room = chatRooms.find(r => r.id === activeChatId);
            document.title = room ? `#${room.name} - 들불` : '메시지 - 들불';
        } else {
            document.title = '들불 - 합주실 대시보드';
        }
    }, [view, activeChatId, chatRooms]);

    const handleJoinSession = useCallback((postId, instIdx, name) => {
        setPosts(prev => prev.map(p => {
            if (p.id !== postId) return p;
            const updatedInstruments = p.instruments.map((inst, idx) => idx === instIdx ? { ...inst, member: name } : inst);
            syncDb(db => db.from('posts').update({ instruments: updatedInstruments }).eq('id', String(postId)));
            return { ...p, instruments: updatedInstruments };
        }));
        addToast(`${name}님이 합류하셨습니다!`);
    }, [setPosts, addToast, syncDb]);

    const handleLeaveSession = useCallback((postId, instIdx) => {
        setPosts(prev => prev.map(p => {
            if (p.id !== postId) return p;
            const updatedInstruments = p.instruments.map((inst, idx) => idx === instIdx ? { ...inst, member: '' } : inst);
            syncDb(db => db.from('posts').update({ instruments: updatedInstruments }).eq('id', String(postId)));
            return { ...p, instruments: updatedInstruments };
        }));
        addToast('세션 지원이 취소되었습니다.');
    }, [setPosts, addToast, syncDb]);

    const handleDeleteReservation = useCallback((id) => {
        const target = reservations.find(r => r.id === id);
        if (!target) return;
        setReservations(prev => prev.filter(r => r.id !== id));
        syncDb(db => db.from('reservations').delete().eq('id', String(id)));
        addToast(`'${target.title}' 예약이 취소되었습니다.`, () => {
            setReservations(prev => prev.some(r => r.id === target.id) ? prev : [...prev, target]);
            syncDb(db => db.from('reservations').upsert([dbMappers.fromReservation(target)]));
            addToast('예약이 복구되었습니다.');
        });
    }, [reservations, setReservations, addToast, syncDb]);

    const handleDeletePost = useCallback((id) => {
        const idx = posts.findIndex(p => p.id === id);
        if (idx === -1) return;
        const target = posts[idx];
        setPosts(prev => prev.filter(p => p.id !== id));
        syncDb(db => db.from('posts').delete().eq('id', String(id)));
        addToast('모집 공고가 삭제되었습니다.', () => {
            setPosts(prev => {
                if (prev.some(p => p.id === target.id)) return prev;
                const copy = [...prev];
                copy.splice(Math.min(idx, copy.length), 0, target);
                return copy;
            });
            syncDb(db => db.from('posts').upsert([dbMappers.fromPost(target)]));
            addToast('공고가 복구되었습니다.');
        });
    }, [posts, setPosts, addToast, syncDb]);

    const handleDeleteNotice = useCallback((id) => {
        const idx = notices.findIndex(n => n.id === id);
        if (idx === -1) return;
        const target = notices[idx];
        setNotices(prev => prev.filter(n => n.id !== id));
        syncDb(db => db.from('notices').delete().eq('id', String(id)));
        addToast('소식이 삭제되었습니다.', () => {
            setNotices(prev => {
                if (prev.some(n => n.id === target.id)) return prev;
                const copy = [...prev];
                copy.splice(Math.min(idx, copy.length), 0, target);
                return copy;
            });
            syncDb(db => db.from('notices').upsert([dbMappers.fromNotice(target)]));
            addToast('소식이 복구되었습니다.');
        });
    }, [notices, setNotices, addToast, syncDb]);

    const handleSetCoordSlot = useCallback((groupId, key, memberName, mode) => {
        setCoordinations(prev => prev.map(g => {
            if (g.id !== groupId) return g;
            const slots = g.slots || {};
            const current = slots[key] || [];
            const exists = current.includes(memberName);
            if (mode === 'add' && exists) return g;
            if (mode === 'remove' && !exists) return g;
            const updated = mode === 'add' ? [...current, memberName] : current.filter(u => u !== memberName);
            const nextSlots = { ...slots, [key]: updated };
            syncDb(db => db.from('coordinations').update({ slots: nextSlots }).eq('id', String(groupId)));
            return { ...g, slots: nextSlots };
        }));
    }, [setCoordinations, syncDb]);

    const renderSubView = () => {
        switch (view) {
            case 'timeline':
                return (
                    <div className="animate-fade-in space-y-10 pb-20">
                        {!onboardingDismissed && (
                            <OnboardingBanner onOpenHelp={() => setIsHelpOpen(true)} onDismiss={() => setOnboardingDismissed(true)} />
                        )}
                        <section className={`max-w-7xl mx-auto px-4 md:px-8 ${onboardingDismissed ? 'pt-8 md:pt-12' : 'pt-4'}`}>
                            <div className="grid grid-cols-1 xl:grid-cols-4 gap-8 md:gap-10">
                                <div className="xl:col-span-3">
                                    <SectionHeader title="합주실 예약 캘린더" icon="calendar-days" subtitle="날짜를 선택해 합주 일정을 적어두고, 일정 조율 추천 날짜를 확인하세요." />
                                    <TimetableSection
                                        reservations={reservations}
                                        recommendation={recommendation}
                                        onDeleteReservation={handleDeleteReservation}
                                        onAddReservationForDate={(dateKey) => {
                                            setTempRes({
                                                id: helpers.generateId(),
                                                date: dateKey || helpers.getDateOffsetStr(0),
                                                time: '19:00 ~ 21:00',
                                                title: '',
                                                name: currentUser?.name || '',
                                                color: helpers.getRandomColor()
                                            });
                                            setIsResModalOpen(true);
                                        }}
                                    />
                                </div>
                                <div className="xl:col-span-1">
                                    <SectionHeader title="나의 메시지" icon="message-square" subtitle="채널에 바로 입장하세요." />
                                    <div className="h-[300px] xl:h-[650px]">
                                        <ChatPreview joinedRooms={joinedRooms} messages={messages} onEnterRoom={id => navigate('chat_room', id)} onSeeAll={() => navigate('chat_list')} />
                                    </div>
                                </div>
                            </div>
                        </section>
                    </div>
                );
            case 'coordinate':
                return (
                    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12 pb-20">
                        <CoordinationSection
                            coordinations={coordinations}
                            onAddGroup={() => setIsGroupModalOpen(true)}
                            onAddMember={(id) => { setActiveCoordGroupId(id); setIsMemberModalOpen(true); }}
                            onSetSlot={handleSetCoordSlot}
                            onGoToReservation={() => navigate('timeline')}
                        />
                    </div>
                );
            case 'notices':
                return (
                    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 md:py-12">
                        <NoticeSection
                            notices={notices}
                            onAddNotice={() => setIsNoticeModalOpen(true)}
                            onAddComment={(id) => { setActiveNoticeId(id); setIsCommentModalOpen(true); }}
                            onDeleteNotice={handleDeleteNotice}
                            onEditNotice={(id, data) => {
                                setNotices(prev => prev.map(n => n.id === id ? {...n, ...data} : n));
                                syncDb(db => db.from('notices').update({ title: data.title, content: data.content }).eq('id', String(id)));
                                addToast('글이 수정되었습니다.');
                            }}
                        />
                    </div>
                );
            case 'marketplace':
                return <MarketplaceDetail posts={posts} currentUserName={currentUser?.name || ''} onAddPost={d => { const newPost = {...d, id: helpers.generateId()}; setPosts(prev => [newPost, ...prev]); syncDb(db => db.from('posts').upsert([dbMappers.fromPost(newPost)])); addToast('공고가 등록되었습니다.'); }} onDeletePost={handleDeletePost} onJoinSession={handleJoinSession} onLeaveSession={handleLeaveSession} />;
            case 'chat_list':
                return <ChatMainView rooms={chatRooms} joinedIds={joinedRoomIds} onJoin={id => { setJoinedRoomIds(prev => prev.includes(id) ? prev : [...prev, id]); addToast('채널에 참여했습니다.'); }} onEnter={id => navigate('chat_room', id)} />;
            case 'chat_room':
                return activeChatId && <ChatRoomView room={chatRooms.find(r => r.id === activeChatId)} currentUserName={currentUser?.name || ''} messages={messages[activeChatId] || []} onSendMessage={(id, t) => { const senderName = currentUser?.name || '나'; const msg = { id: helpers.generateId(), sender: senderName, text: t, time: Date.now(), isMine: true }; setMessages(prev => ({...prev, [id]: [...(prev[id]||[]), msg]})); syncDb(db => db.from('messages').insert([{ id: msg.id, room_id: id, sender: msg.sender, text: msg.text, time: msg.time }])); }} onBack={() => navigate('chat_list')} />;
            default:
                return null;
        }
    };

    return (
        <div className="min-h-screen bg-transparent text-[#F5F5F7] font-normal">
            <a href="#main-content" className="skip-link">본문으로 바로가기</a>
            {view === 'home' ? (
                <div className="min-h-screen flex flex-col">
                    <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                        <HomeView
                            onNavigate={navigate}
                            onOpenHelp={() => setIsHelpOpen(true)}
                            currentUser={currentUser}
                            onLogin={handleGuestLogin}
                            onLogout={handleGuestLogout}
                            recommendation={recommendation}
                            counts={{
                                reservations: reservations.length,
                                coordinations: coordinations.length,
                                posts: posts.length,
                                notices: notices.length,
                                joinedRooms: joinedRooms.length
                            }}
                        />
                    </main>
                    <footer className="border-t border-white/[0.07] py-10 safe-bottom text-center text-[#7A7A80]">
                        <p className="text-xs font-medium tracking-tight">&copy; 2026 들불. 모든 뮤지션을 위하여.</p>
                    </footer>
                </div>
            ) : (
                <div className="min-h-screen flex">
                    <Sidebar
                        currentView={view}
                        onNavigate={navigate}
                        onOpenHelp={() => setIsHelpOpen(true)}
                        isMobileOpen={isMobileMenuOpen}
                        onCloseMobile={() => setIsMobileMenuOpen(false)}
                        currentUser={currentUser}
                        onLogout={handleGuestLogout}
                    />
                    <div className="flex-1 min-w-0 flex flex-col min-h-screen">
                        <MobileTopBar
                            currentView={view}
                            onOpenMenu={() => setIsMobileMenuOpen(true)}
                            onNavigate={navigate}
                            onOpenHelp={() => setIsHelpOpen(true)}
                        />
                        <main id="main-content" tabIndex="-1" className="flex-grow outline-none">
                            {renderSubView()}
                        </main>
                        <footer className="border-t border-white/[0.07] py-10 safe-bottom text-center text-[#7A7A80]">
                            <div className="mb-2 flex items-center justify-center space-x-2">
                                <div className="w-7 h-7 bg-white/[0.08] border border-white/[0.1] rounded-lg flex items-center justify-center"><Icon name="mic-2" className="w-3.5 h-3.5 text-[#F5F5F7]" /></div>
                                <span className="text-sm font-medium text-[#F5F5F7]">들불</span>
                            </div>
                            <p className="text-xs font-medium tracking-tight">&copy; 2026 들불. 모든 뮤지션을 위하여.</p>
                        </footer>
                    </div>
                </div>
            )}
            {isResModalOpen && <ReservationModal tempData={tempRes} onSave={d => { setReservations(prev => [...prev, d]); syncDb(db => db.from('reservations').upsert([dbMappers.fromReservation(d)])); setIsResModalOpen(false); addToast('예약이 완료되었습니다.'); }} onClose={() => setIsResModalOpen(false)} />}
            {isGroupModalOpen && <GroupModal onSave={n => { const newGroup = {id: helpers.generateId(), name: n, members: [], slots: {}}; setCoordinations(prev => [newGroup, ...prev]); syncDb(db => db.from('coordinations').upsert([dbMappers.fromCoordination(newGroup)])); setIsGroupModalOpen(false); addToast('팀이 추가되었습니다.'); }} onClose={() => setIsGroupModalOpen(false)} />}
            {isMemberModalOpen && <MemberModal onSave={n => {
                const targetGroup = coordinations.find(g => g.id === activeCoordGroupId);
                if (targetGroup && (targetGroup.members || []).some(m => m.name === n)) {
                    addToast('이미 같은 이름의 멤버가 있습니다.');
                    return;
                }
                setCoordinations(prev => prev.map(g => {
                    if (g.id !== activeCoordGroupId) return g;
                    const nextMembers = [...(g.members || []), { name: n, color: helpers.getRandomColor() }];
                    syncDb(db => db.from('coordinations').update({ members: nextMembers }).eq('id', String(g.id)));
                    return { ...g, members: nextMembers };
                }));
                setIsMemberModalOpen(false);
                addToast('멤버가 초대되었습니다.');
            }} onClose={() => setIsMemberModalOpen(false)} />}
            {isNoticeModalOpen && <NoticeModal onSave={d => { const newNotice = {...d, id: helpers.generateId(), comments:[]}; setNotices(prev => [newNotice, ...prev]); syncDb(db => db.from('notices').upsert([dbMappers.fromNotice(newNotice)])); setIsNoticeModalOpen(false); addToast('글이 등록되었습니다.'); }} onClose={() => setIsNoticeModalOpen(false)} />}
            {isCommentModalOpen && <CommentModal onSave={t => {
                setNotices(prev => prev.map(nt => {
                    if (nt.id !== activeNoticeId) return nt;
                    const nextComments = [...(nt.comments || []), { name: currentUser?.name || '익명 뮤지션', text: t, time: Date.now() }];
                    syncDb(db => db.from('notices').update({ comments: nextComments }).eq('id', String(nt.id)));
                    return { ...nt, comments: nextComments };
                }));
                setIsCommentModalOpen(false);
                addToast('댓글이 등록되었습니다.');
            }} onClose={() => setIsCommentModalOpen(false)} />}
            {isHelpOpen && <HelpModal onClose={() => setIsHelpOpen(false)} />}
            <div className="toast-container">
                {toasts.map(t => (
                    <div key={t.id} className="toast" role="status" aria-live="polite">
                        <span>{t.msg}</span>
                        {t.onUndo && (
                            <button
                                onClick={() => {
                                    t.onUndo();
                                    setToasts(prev => prev.filter(item => item.id !== t.id));
                                }}
                                className="px-3 py-1 bg-[#30D158] hover:bg-[#38e063] text-black rounded-full text-xs font-medium transition-colors flex items-center space-x-1 shrink-0"
                            >
                                <Icon name="rotate-ccw" className="w-3 h-3" />
                                <span>되돌리기</span>
                            </button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<ErrorBoundary><App /></ErrorBoundary>);
