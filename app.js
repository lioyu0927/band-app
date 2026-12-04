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
    toReservation: (row) => ({ id: row.id, day: row.day, startIdx: row.start_idx, endIdx: row.end_idx, title: row.title, name: row.name, color: row.color }),
    fromReservation: (r) => ({ id: String(r.id), day: r.day, start_idx: r.startIdx, end_idx: r.endIdx, title: r.title, name: r.name, color: r.color }),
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

const STYLES = {
    card: "bg-zinc-900/75 backdrop-blur-md rounded-3xl border border-zinc-800/90 shadow-xl shadow-black/40 overflow-hidden transition-all hover:border-zinc-700",
    input: "w-full bg-zinc-950/80 border-2 border-zinc-800 rounded-xl px-4 py-3 text-sm font-bold text-zinc-100 focus:border-zinc-400 outline-none transition-all placeholder:text-zinc-600",
    buttonPrimary: "bg-zinc-100 text-zinc-950 rounded-2xl text-sm font-black shadow-lg shadow-black/30 hover:bg-white transition-all active:scale-95 disabled:opacity-50",
    buttonSecondary: "bg-zinc-800/90 text-zinc-200 border border-zinc-700/80 rounded-2xl text-sm font-black hover:bg-zinc-700 transition-all active:scale-95",
    sectionTitle: "text-xl md:text-2xl font-black text-zinc-100 tracking-tight",
    label: "block text-[10px] font-black text-zinc-400 uppercase tracking-widest mb-1.5 ml-1"
};

const SAMPLE_RESERVATIONS = [
    { id: 'sample-res-1', day: 2, startIdx: 20, endIdx: 23, title: '[예시] 들불 정기 합주', name: '김뮤직 (클릭해 취소 가능)', color: '#6366f1' }
];

const SAMPLE_COORDINATIONS = [
    {
        id: 'sample-coord-1',
        name: '예시: 들불 밴드 1기',
        members: [
            { name: '김기타', color: '#6366f1' },
            { name: '박드럼', color: '#10b981' }
        ],
        slots: {
            '2-10': ['김기타', '박드럼'],
            '2-11': ['김기타', '박드럼'],
            '4-11': ['김기타'],
            '5-5': ['김기타', '박드럼'],
            '5-6': ['박드럼']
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
    formatSlotTime: (idx) => {
        const totalMinutes = 9 * 60 + idx * 30;
        const h = Math.floor(totalMinutes / 60) % 24;
        const m = totalMinutes % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    },
    formatSlotEndTime: (idx) => helpers.formatSlotTime(idx + 1),
    parseRouteFromPath: (pathname, chatRooms) => {
        const clean = (pathname || '/').replace(/\/+$/, '') || '/';
        if (clean === '/marketplace') return { view: 'marketplace', activeChatId: null };
        if (clean === '/chat') return { view: 'chat_list', activeChatId: null };
        if (clean.startsWith('/chat/')) {
            const rawId = clean.slice('/chat/'.length);
            const matched = chatRooms.find(r => String(r.id) === rawId);
            if (matched) return { view: 'chat_room', activeChatId: matched.id };
            return { view: 'chat_list', activeChatId: null };
        }
        return { view: 'main', activeChatId: null };
    },
    buildPathFromRoute: (view, activeChatId) => {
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
                        <h2 className="text-xl font-black text-zinc-100">화면을 불러오는 중 문제가 발생했습니다</h2>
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
    <div className="mb-5 md:mb-8">
        <div className="flex items-center space-x-2 mb-1">
            <div className="p-2 bg-zinc-800/90 border border-zinc-700/60 rounded-xl text-zinc-200 shrink-0">
                <Icon name={icon} className="w-5 h-5 md:w-6 md:h-6" />
            </div>
            <h2 className={STYLES.sectionTitle}>{title}</h2>
        </div>
        {subtitle && <p className="text-xs sm:text-sm text-zinc-400 font-medium ml-0 sm:ml-12 mt-1.5 sm:mt-0 leading-relaxed">{subtitle}</p>}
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
            className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
        >
            <div
                ref={dialogRef}
                onClick={e => e.stopPropagation()}
                className="bg-zinc-900 border border-zinc-800 rounded-3xl sm:rounded-[2.5rem] shadow-2xl w-full max-w-lg overflow-hidden transform animate-zoom-in flex flex-col max-h-[90dvh]"
            >
                <div className="p-5 sm:p-8 border-b border-zinc-800 flex justify-between items-center gap-3 bg-zinc-900/80">
                    <div className="min-w-0">
                        <h3 id="modal-title" className="text-xl sm:text-2xl font-black text-zinc-100 tracking-tight">{title}</h3>
                        {description && <p className="text-xs sm:text-sm text-zinc-400 mt-1 font-bold">{description}</p>}
                    </div>
                    <button onClick={onClose} className="p-2.5 sm:p-3 hover:bg-white/10 rounded-full text-zinc-400 transition-colors shrink-0" aria-label="창 닫기" title="창 닫기 (ESC)">
                        <Icon name="x" className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                </div>
                <div className="p-5 sm:p-8 space-y-5 sm:space-y-6 overflow-y-auto custom-scrollbar">{children}</div>
                {footer && <div className="p-5 sm:p-8 bg-zinc-950/60 border-t border-zinc-800 flex space-x-3 sm:space-x-4">{footer}</div>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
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
                {error && <p className="text-xs font-bold text-red-500 mt-2 ml-1">{error}</p>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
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
                {error && <p className="text-xs font-bold text-red-500 mt-2 ml-1">{error}</p>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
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
                {error && <p className="text-xs font-bold text-red-500 ml-1">{error}</p>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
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
                {error && <p className="text-xs font-bold text-red-500 ml-1">{error}</p>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>댓글 달기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="comment-input">댓글 내용</label>
                <textarea id="comment-input" className={`${STYLES.input} h-24 resize-none`} placeholder="댓글 내용..." value={text} onChange={e => { setText(e.target.value); if (error) setError(''); }} autoFocus></textarea>
                {error && <p className="text-xs font-bold text-red-500 mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const ReservationModal = ({ tempData, onSave, onClose }) => {
    const [data, setData] = useState(tempData);
    const [error, setError] = useState('');
    const timeSummary = `${DAYS[data.day]}요일 ${helpers.formatSlotTime(data.startIdx)} ~ ${helpers.formatSlotEndTime(data.endIdx)}`;

    const handleSubmit = () => {
        if (!data.title.trim() || !data.name.trim()) {
            setError('합주 제목과 예약자 정보를 모두 입력해 주세요.');
            return;
        }
        onSave({ ...data, title: data.title.trim(), name: data.name.trim() });
    };

    return (
        <ModalLayout title="합주 예약하기" description="선택한 시간의 예약 정보를 입력해 주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>예약 확정하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="flex items-center space-x-2 bg-zinc-800/80 border border-zinc-700 text-zinc-200 px-4 py-3 rounded-2xl text-sm font-black">
                    <Icon name="clock" className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>선택 시간: {timeSummary}</span>
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-title-input">합주 제목 / 팀 이름</label>
                    <input id="res-title-input" type="text" className={STYLES.input} placeholder="예: [정기] 들불 밴드" value={data.title} onChange={e => { setData({...data, title: e.target.value}); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-name-input">예약자 연락처 / 이름</label>
                    <input id="res-name-input" type="text" className={STYLES.input} placeholder="예: 김뮤직 (010-1234-5678)" value={data.name} onChange={e => { setData({...data, name: e.target.value}); if (error) setError(''); }} onKeyDown={e => e.key === 'Enter' && handleSubmit()} />
                </div>
                {error && <p className="text-xs font-bold text-red-500 ml-1">{error}</p>}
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
                <button onClick={onClose} className="flex-1 py-4 text-sm font-black text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonPrimary}`}>공고 등록</button>
            </>
        }>
            <div className="space-y-5">
                <div><label className={STYLES.label} htmlFor="post-title">공고 제목</label><input id="post-title" type="text" className={STYLES.input} placeholder="예: 90년대 얼터너티브 락 밴드 구합니다" value={form.title} onChange={e => { setForm({...form, title: e.target.value}); if (error) setError(''); }} autoFocus /></div>
                <div><label className={STYLES.label} htmlFor="post-genre">주력 장르</label><input id="post-genre" type="text" className={STYLES.input} placeholder="Rock, Jazz 등" value={form.genre} onChange={e => { setForm({...form, genre: e.target.value}); if (error) setError(''); }} /></div>
                <div><label className={STYLES.label} htmlFor="post-appeal">활동 상세 / 어필</label><textarea id="post-appeal" className={`${STYLES.input} h-28 resize-none`} placeholder="연습 주기, 지향점 등을 자유롭게 적어주세요." value={form.appeal} onChange={e => { setForm({...form, appeal: e.target.value}); if (error) setError(''); }}></textarea></div>
                <div>
                    <div className="flex justify-between items-center mb-3"><label className={STYLES.label}>모집 세션</label><button type="button" onClick={() => setForm({...form, instruments: [...form.instruments, { type: '', member: '' }]})} className="text-xs font-black text-zinc-200 hover:text-white hover:underline">+ 세션 추가</button></div>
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
                {error && <p className="text-xs font-bold text-red-500 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

const HelpModal = ({ onClose }) => {
    const guides = [
        {
            icon: 'calendar-days',
            title: '1. 합주실 예약하기',
            desc: '예약표에서 시작 시간과 종료 시간을 순서대로 두 번 클릭하세요. 이미 예약된 칸을 누르면 취소할 수 있고, 실수해도 하단 알림의 [되돌리기]로 바로 복구됩니다.'
        },
        {
            icon: 'layout-grid',
            title: '2. 합주 일정 조율하기',
            desc: '팀을 만들고 멤버를 초대한 뒤, 내 이름을 눌러 가능한 시간 칸을 클릭하거나 드래그하세요. "전체 현황 보기"에서 가장 많은 팀원이 겹치는 진한 초록색 시간을 한눈에 찾습니다.'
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
                            <h4 className="font-black text-zinc-100 text-sm mb-1">{g.title}</h4>
                            <p className="text-xs text-zinc-400 font-medium leading-relaxed">{g.desc}</p>
                        </div>
                    </div>
                ))}
            </div>
        </ModalLayout>
    );
};

// --- 6. UI Components ---
const Header = React.memo(({ setView, currentView, onOpenHelp }) => (
    <header className="sticky top-0 z-50 bg-zinc-950/80 backdrop-blur-md border-b border-zinc-800/80 px-4 md:px-8 py-3 md:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" role="banner">
        <div className="flex items-center justify-between w-full sm:w-auto">
            <div className="flex items-center space-x-3 cursor-pointer group" onClick={() => setView('main')} tabIndex="0" role="button" aria-label="메인 페이지로 이동" title="메인 대시보드로 이동" onKeyDown={e => e.key === 'Enter' && setView('main')}>
                <div className="w-9 h-9 sm:w-10 sm:h-10 bg-zinc-100 rounded-2xl flex items-center justify-center shadow-lg shadow-black/40 group-hover:rotate-12 transition-transform shrink-0">
                    <Icon name="mic-2" className="text-zinc-950 w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div>
                    <h1 className="text-base sm:text-lg font-black text-zinc-100 leading-none">들불</h1>
                    <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest">합주실 대시보드</span>
                </div>
            </div>
            <button
                onClick={onOpenHelp}
                title="기능 사용법 보기"
                aria-label="사용법 도움말 열기"
                className="sm:hidden px-3 py-2 rounded-xl bg-zinc-800/90 text-zinc-200 border border-zinc-700/80 hover:bg-zinc-700 text-xs font-black flex items-center space-x-1.5 transition-all"
            >
                <Icon name="help-circle" className="w-4 h-4" />
                <span>사용법</span>
            </button>
        </div>
        <div className="flex items-center space-x-2 md:space-x-3 w-full sm:w-auto">
            <nav className="flex flex-1 sm:flex-none space-x-1 bg-zinc-900 border border-zinc-800 p-1 rounded-2xl" aria-label="메인 메뉴">
                {[
                    {id: 'main', label: '타임라인', icon: 'calendar', desc: '예약표 · 일정조율 · 소식통'},
                    {id: 'marketplace', label: '시장통', icon: 'users', desc: '밴드 멤버 모집'},
                    {id: 'chat_list', label: '메시지', icon: 'message-circle', desc: '커뮤니티 채널 채팅'}
                ].map(item => (
                    <button 
                        key={item.id}
                        onClick={() => setView(item.id)} 
                        title={item.desc}
                        className={`flex-1 sm:flex-none justify-center px-3 md:px-5 py-2 sm:py-2.5 rounded-xl text-xs md:text-sm font-black transition-all flex items-center space-x-1.5 md:space-x-2 ${currentView === item.id || (item.id === 'chat_list' && currentView === 'chat_room') ? 'bg-zinc-100 text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                        aria-current={currentView === item.id ? 'page' : undefined}
                    >
                        <Icon name={item.icon} className="w-4 h-4" />
                        <span>{item.label}</span>
                    </button>
                ))}
            </nav>
            <button
                onClick={onOpenHelp}
                title="기능 사용법 보기"
                aria-label="사용법 도움말 열기"
                className="hidden sm:flex px-3.5 py-2.5 rounded-2xl bg-zinc-800/90 text-zinc-200 border border-zinc-700/80 hover:bg-zinc-700 text-xs font-black items-center space-x-1.5 transition-all shrink-0"
            >
                <Icon name="help-circle" className="w-4 h-4" />
                <span>사용법</span>
            </button>
        </div>
    </header>
));

const OnboardingBanner = React.memo(({ onOpenHelp, onDismiss }) => (
    <div className="max-w-7xl mx-auto px-4 md:px-8 pt-6">
        <div className="bg-zinc-900/85 backdrop-blur-md border border-zinc-700/80 text-zinc-100 rounded-3xl p-5 md:px-7 md:py-5 shadow-2xl shadow-black/50 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-start md:items-center space-x-3.5">
                <div className="p-2.5 bg-zinc-800 text-emerald-400 rounded-2xl shrink-0">
                    <Icon name="info" className="w-5 h-5" />
                </div>
                <div>
                    <div className="text-sm font-black text-zinc-100">들불 합주실이 처음이신가요?</div>
                    <p className="text-xs text-zinc-400 font-medium mt-0.5">
                        예약표에서 <strong className="text-zinc-200">시작·종료 시간을 두 번 클릭</strong>해 예약하고, 아래에서 팀 일정을 드래그로 조율해 보세요. (삭제 시 하단 버튼으로 되돌릴 수 있어요)
                    </p>
                </div>
            </div>
            <div className="flex items-center space-x-2 shrink-0 self-end md:self-center">
                <button onClick={onOpenHelp} className="px-4 py-2 bg-zinc-100 text-zinc-950 rounded-xl text-xs font-black hover:bg-white transition-all">
                    자세히 보기
                </button>
                <button onClick={onDismiss} className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-black transition-all" aria-label="안내 배너 닫기">
                    닫기
                </button>
            </div>
        </div>
    </div>
));

const TimetableSection = React.memo(({ reservations, onSlotClick, onCancelSelection, selection, onDeleteReservation }) => {
    const [hoverCell, setHoverCell] = useState(null); // { day, idx }
    const timeSlots = useMemo(() => {
        const slots = [];
        for (let h = 9; h <= 23; h++) { slots.push({ h, m: 0, label: `${h}:00` }); slots.push({ h, m: 30, label: "" }); }
        slots.push({ h: 0, m: 0, label: "00:00" });
        return slots;
    }, []);

    const reservationMap = useMemo(() => {
        const map = {};
        reservations.forEach(res => { for (let i = res.startIdx; i <= res.endIdx; i++) map[`${res.day}-${i}`] = res; });
        return map;
    }, [reservations]);

    return (
        <div className="space-y-3">
            {selection ? (
                <div key="selecting" className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/90 border border-emerald-500/40 text-zinc-100 px-5 py-3 rounded-2xl animate-fade-in">
                    <div className="flex items-center space-x-2 text-xs md:text-sm font-black">
                        <Icon name="clock" className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                            선택 중: <strong>{DAYS[selection.day]}요일 {helpers.formatSlotTime(selection.startIdx)}</strong> 시작 → 같은 요일의 종료 시간을 클릭하세요
                        </span>
                    </div>
                    <button onClick={onCancelSelection} className="px-3 py-1.5 bg-zinc-800 text-zinc-100 border border-zinc-700 rounded-xl text-xs font-black hover:bg-zinc-700 transition-all">
                        선택 취소
                    </button>
                </div>
            ) : (
                <div key="idle" className="flex items-center space-x-2 text-xs text-zinc-400 font-bold bg-zinc-900/70 backdrop-blur-sm border border-zinc-800 px-4 py-2.5 rounded-2xl">
                    <Icon name="info" className="w-4 h-4 text-zinc-300 shrink-0" />
                    <span>빈 칸을 <strong className="text-zinc-200">시작 시간 → 종료 시간</strong> 순으로 2번 클릭해 예약하세요. 예약된 블록을 누르면 취소할 수 있습니다.</span>
                </div>
            )}

            <div className={STYLES.card}>
                <div className="sm:hidden px-4 py-2 bg-zinc-950/80 border-b border-zinc-800/80 text-[11px] font-bold text-zinc-400 text-center">
                    ← 표를 좌우로 밀어 월~일 전체를 확인하세요 →
                </div>
                <div className="overflow-x-auto custom-scrollbar">
                    <div className="min-w-[580px]">
                        <div className="grid grid-cols-8 divide-x divide-zinc-800/70 border-b border-zinc-800 bg-zinc-950/60 text-center font-black text-zinc-400 text-[10px] sticky top-0 z-20 tracking-widest">
                            <div className="py-3.5 sm:py-4 px-2">시간</div>
                            {DAYS.map((d, i) => <div key={i} className={`py-3.5 sm:py-4 px-2 flex-1 ${i >= 5 ? 'text-zinc-500' : 'text-zinc-300'}`}>{d}</div>)}
                        </div>
                        <div className="overflow-y-auto custom-scrollbar h-[480px] sm:h-[580px] lg:h-[650px] relative bg-zinc-900/40" onMouseLeave={() => setHoverCell(null)}>
                            {timeSlots.map((slot, idx) => (
                                <div key={idx} className={`grid grid-cols-8 divide-x divide-zinc-800/50 h-12 items-stretch ${slot.m === 0 ? 'border-t border-zinc-800/80' : 'border-t border-zinc-800/30'}`}>
                                    <div className="flex items-start justify-center pt-3 bg-zinc-950/40 text-[10px] text-zinc-500 font-black">{slot.label}</div>
                            {DAYS.map((dayName, dayIdx) => {
                                const res = reservationMap[`${dayIdx}-${idx}`];
                                const isSelecting = selection && selection.day === dayIdx;
                                const isInRange = isSelecting && hoverCell && (idx >= Math.min(selection.startIdx, hoverCell.idx) && idx <= Math.max(selection.startIdx, hoverCell.idx));
                                const isHoveredRes = res && hoverCell && reservationMap[`${hoverCell.day}-${hoverCell.idx}`]?.id === res.id;
                                const slotTime = helpers.formatSlotTime(idx);
                                const slotAria = res
                                    ? `${dayName}요일 ${slotTime}, ${res.title} (${res.name}) 예약됨. 클릭하여 예약 취소`
                                    : `${dayName}요일 ${slotTime} 빈 시간. ${isSelecting ? '클릭하여 종료 시간 선택' : '클릭하여 예약 시작'}`;

                                return (
                                    <div
                                        key={dayIdx}
                                        onClick={() => res ? onDeleteReservation(res.id) : onSlotClick(dayIdx, idx)}
                                        onMouseEnter={() => setHoverCell({ day: dayIdx, idx })}
                                        className="flex-1 relative cursor-pointer group"
                                        tabIndex="0"
                                        role="button"
                                        aria-label={slotAria}
                                        title={res ? `${res.title} (${res.name}) — 클릭해 예약 취소` : `${dayName}요일 ${slotTime} 선택`}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                res ? onDeleteReservation(res.id) : onSlotClick(dayIdx, idx);
                                            }
                                        }}
                                    >
                                        {res && (
                                            <div style={{ backgroundColor: res.color }} className={`absolute inset-x-0 inset-y-0.5 z-10 flex flex-col justify-center px-2 shadow-sm transition-all ${idx === res.startIdx ? 'rounded-t-xl mt-1' : ''} ${idx === res.endIdx ? 'rounded-b-xl mb-1' : ''} ${isHoveredRes ? 'brightness-90' : ''}`}>
                                                {idx === res.startIdx && (
                                                    <div className="animate-fade-in text-white pointer-events-none">
                                                        <div className="text-[11px] font-black truncate drop-shadow-sm">{res.title}</div>
                                                        <div className="text-[9px] opacity-85 truncate font-black">{res.name}</div>
                                                    </div>
                                                )}
                                                {idx === res.startIdx && (
                                                    <div className={`absolute inset-0 bg-black/45 transition-opacity flex items-center justify-center space-x-1 rounded-t-xl pointer-events-none ${isHoveredRes ? 'opacity-100' : 'opacity-0'}`}>
                                                        <Icon name="trash-2" className="text-white w-3.5 h-3.5" />
                                                        <span className="text-[10px] font-black text-white">클릭해 취소</span>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        {isInRange && !res && (
                                            <div className={`absolute inset-0 z-[5] bg-white/15 border-x-2 border-zinc-300/50 pointer-events-none ${idx === Math.min(selection.startIdx, hoverCell.idx) ? 'rounded-t-xl' : ''} ${idx === Math.max(selection.startIdx, hoverCell.idx) ? 'rounded-b-xl' : ''}`}></div>
                                        )}
                                        {!res && (
                                            <div className="w-full h-full group-hover:bg-white/5 transition-all flex items-center justify-center">
                                                <span className="text-[10px] font-black text-zinc-300 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                                                    {slotTime}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
});

const MarketplaceDetail = React.memo(({ posts, onAddPost, onDeletePost, onJoinSession, onLeaveSession }) => {
    const [isWriting, setIsWriting] = useState(false);
    const [applicantNames, setApplicantNames] = useState({});

    const handleApply = (postId, idx) => {
        const key = `${postId}-${idx}`;
        const name = (applicantNames[key] || '').trim();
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
                    <p className="text-zinc-400 font-bold mb-4">아직 등록된 모집 공고가 없습니다.</p>
                    <button onClick={() => setIsWriting(true)} className={`${STYLES.buttonPrimary} px-6 py-3`}>첫 공고 올리기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {posts.map(post => (
                        <div key={post.id} className={`${STYLES.card} p-6 md:p-8 flex flex-col h-full border-t-4 border-t-zinc-500`}>
                            <div className="flex justify-between items-start mb-5 md:mb-6">
                                <span className="px-3 py-1.5 bg-zinc-800 text-zinc-300 text-[10px] font-black rounded-lg uppercase tracking-widest">{post.genre}</span>
                                <button onClick={() => onDeletePost(post.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors" aria-label="공고 삭제" title="공고 삭제">
                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                    <span>삭제</span>
                                </button>
                            </div>
                            <h3 className="text-xl md:text-2xl font-black text-zinc-100 mb-3">{post.title}</h3>
                            <p className="text-sm text-zinc-400 mb-6 md:mb-8 font-medium leading-relaxed flex-grow">{post.appeal}</p>
                            <div className="space-y-3 bg-zinc-950/60 border border-zinc-800/80 p-4 md:p-5 rounded-2xl">
                                <div className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1">모집 세션 (이름 입력 후 지원)</div>
                                {post.instruments.map((inst, idx) => {
                                    const key = `${post.id}-${idx}`;
                                    return (
                                        <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-zinc-900 p-3 rounded-xl border border-zinc-800 shadow-sm">
                                            <span className="text-sm font-black text-zinc-200 shrink-0">{inst.type}</span>
                                            {inst.member ? (
                                                <div className="flex items-center space-x-1.5">
                                                    <span className="text-xs font-bold text-zinc-100 bg-zinc-800 px-2.5 py-1 rounded-lg">완료: {inst.member}</span>
                                                    <button
                                                        onClick={() => onLeaveSession(post.id, idx)}
                                                        className="text-[11px] font-bold text-zinc-400 hover:text-red-400 px-1.5 py-1 rounded-lg hover:bg-red-500/10 transition-colors"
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
                                                        className="text-xs bg-zinc-950 border border-zinc-700 text-zinc-100 placeholder:text-zinc-600 rounded-lg px-2.5 py-1.5 outline-none focus:border-zinc-400 min-w-0 flex-1 sm:flex-none sm:w-28 font-bold"
                                                        placeholder="내 이름"
                                                        value={applicantNames[key] || ''}
                                                        onChange={e => setApplicantNames(prev => ({ ...prev, [key]: e.target.value }))}
                                                        onKeyDown={e => { if (e.key === 'Enter') handleApply(post.id, idx); }}
                                                    />
                                                    <button
                                                        onClick={() => handleApply(post.id, idx)}
                                                        className="text-xs font-black text-zinc-950 bg-zinc-100 px-3 py-1.5 rounded-lg hover:bg-white transition-all shrink-0"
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
            <h3 className="font-black text-zinc-100 tracking-tight">참여 중인 팀 채널</h3>
            <button onClick={onSeeAll} className="text-xs font-black text-zinc-300 hover:text-white hover:underline">전체 채널 보기</button>
        </div>
        <div className="flex-grow overflow-y-auto custom-scrollbar p-4 space-y-2">
            {joinedRooms.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                    <Icon name="message-square" className="w-10 h-10 mb-2 text-zinc-600" />
                    <span className="text-xs font-bold text-zinc-400 mb-3">참여 중인 채널이 없습니다</span>
                    <button onClick={onSeeAll} className="text-xs font-black text-zinc-100 bg-zinc-800 px-4 py-2 rounded-xl hover:bg-zinc-700">채널 찾아보기</button>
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
                        <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center text-zinc-200 font-black shrink-0">#</div>
                        <div className="min-w-0">
                            <div className="text-sm font-black text-zinc-100 truncate">{room.name}</div>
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
                        <div className="w-14 h-14 bg-zinc-800 rounded-2xl flex items-center justify-center text-zinc-200 text-xl font-black shrink-0">#</div>
                        <div>
                            <h4 className="font-black text-xl text-zinc-100">{room.name}</h4>
                            <p className="text-sm text-zinc-400 font-bold">{room.description}</p>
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

const ChatRoomView = React.memo(({ room, messages, onSendMessage, onBack }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    const handleSend = () => {
        if (!text.trim() || !room) return;
        onSendMessage(room.id, text.trim());
        setText('');
    };

    return (
        <section className="max-w-3xl mx-3 sm:mx-auto h-[calc(100dvh-145px)] sm:h-[82vh] flex flex-col bg-zinc-900/90 backdrop-blur-md shadow-2xl rounded-3xl sm:rounded-[3rem] overflow-hidden my-3 sm:my-6 border border-zinc-800 animate-fade-in">
            <div className="p-4 sm:p-6 md:p-8 bg-zinc-950 border-b border-zinc-800 text-zinc-100 flex items-center justify-between">
                <div className="flex items-center space-x-3 sm:space-x-4 min-w-0">
                    <button onClick={onBack} className="flex items-center space-x-1 px-2.5 sm:px-3 py-2 hover:bg-white/10 rounded-xl transition-colors text-xs font-black text-zinc-300 shrink-0" aria-label="채널 목록으로 돌아가기" title="채널 목록으로 돌아가기">
                        <Icon name="chevron-left" className="w-5 h-5" />
                        <span>목록</span>
                    </button>
                    <div className="min-w-0">
                        <h3 className="font-black text-lg sm:text-xl truncate">#{room?.name}</h3>
                        <p className="text-xs font-bold text-zinc-400 truncate">{room?.description}</p>
                    </div>
                </div>
            </div>
            <div ref={scrollRef} className="flex-grow overflow-y-auto p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-6 custom-scrollbar bg-zinc-950/40">
                {messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm font-bold text-zinc-500">
                        첫 메시지를 남겨 대화를 시작해 보세요!
                    </div>
                ) : messages.map((m, i) => (
                    <div key={i} className={`flex ${m.isMine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] sm:max-w-[75%] p-3.5 sm:p-4 rounded-2xl shadow-sm ${m.isMine ? 'bg-zinc-100 text-zinc-950 rounded-tr-none' : 'bg-zinc-800 text-zinc-100 rounded-tl-none border border-zinc-700'}`}>
                            {!m.isMine && <div className="text-[10px] font-black text-zinc-400 mb-1">{m.sender}</div>}
                            <div className="text-sm font-bold leading-relaxed break-words">{m.text}</div>
                        </div>
                    </div>
                ))}
            </div>
            <div className="p-4 sm:p-6 md:p-8 bg-zinc-900 border-t border-zinc-800 flex space-x-2.5 sm:space-x-3">
                <input
                    type="text"
                    aria-label="채팅 메시지 입력"
                    className={STYLES.input}
                    placeholder="메시지를 입력하고 Enter를 누르세요..."
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSend()}
                />
                <button onClick={handleSend} title="메시지 전송" aria-label="메시지 전송" className="bg-zinc-100 text-zinc-950 px-4 sm:px-5 py-3.5 sm:py-4 rounded-xl shadow-lg hover:bg-white transition-all active:scale-90 flex items-center space-x-1.5 font-black text-sm shrink-0">
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});

const CoordinationSection = React.memo(({ coordinations, onAddGroup, onAddMember, onSetSlot }) => {
    const [activeGroupId, setActiveGroupId] = useState(() => coordinations[0]?.id || null);
    const [activeMemberName, setActiveMemberName] = useState(null);
    const [dragState, setDragState] = useState(null); // { mode: 'add' | 'remove' }
    const activeGroup = coordinations.find(g => g.id === activeGroupId) || null;
    const currentMember = activeGroup?.members?.find(m => m.name === activeMemberName);
    const timeLabels = Array.from({ length: 15 }, (_, i) => `${i + 9}:00`);

    useEffect(() => {
        if (!activeGroupId && coordinations.length > 0) {
            setActiveGroupId(coordinations[0].id);
        } else if (activeGroupId && !coordinations.some(g => g.id === activeGroupId)) {
            setActiveGroupId(coordinations[0]?.id || null);
            setActiveMemberName(null);
        }
    }, [coordinations, activeGroupId]);

    useEffect(() => {
        const stopDrag = () => setDragState(null);
        window.addEventListener('mouseup', stopDrag);
        return () => window.removeEventListener('mouseup', stopDrag);
    }, []);

    return (
        <section className="animate-fade-in">
            <div className="flex flex-wrap gap-4 justify-between items-end mb-8">
                <SectionHeader title="합주 일정 조율" icon="layout-grid" subtitle="팀원들의 가능한 시간을 모아 최적의 합주 타임을 찾아보세요 (초록색이 진할수록 많이 겹칩니다)." />
                <button onClick={onAddGroup} className={`${STYLES.buttonSecondary} px-6 py-3 mb-2`}>+ 새로운 팀 추가</button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">
                <div className="lg:col-span-1 space-y-4">
                    {coordinations.length === 0 ? (
                        <div className="p-6 rounded-[2rem] bg-zinc-900/70 border border-dashed border-zinc-800 text-center">
                            <p className="text-xs font-bold text-zinc-400 mb-3">등록된 팀이 없습니다</p>
                            <button onClick={onAddGroup} className={`${STYLES.buttonPrimary} px-4 py-2.5 text-xs`}>+ 첫 팀 만들기</button>
                        </div>
                    ) : coordinations.map(g => (
                        <div
                            key={g.id}
                            onClick={() => { setActiveGroupId(g.id); setActiveMemberName(null); }}
                            tabIndex="0"
                            role="button"
                            onKeyDown={e => e.key === 'Enter' && (setActiveGroupId(g.id), setActiveMemberName(null))}
                            className={`p-6 rounded-[2rem] cursor-pointer border-2 transition-all ${activeGroupId === g.id ? 'border-zinc-200 bg-zinc-900 shadow-xl scale-[1.02]' : 'border-zinc-800/80 bg-zinc-900/60 hover:border-zinc-700'}`}
                        >
                            <div className="font-black text-zinc-100 truncate text-lg">{g.name}</div>
                            <div className="text-xs text-zinc-400 font-bold mt-1">{g.members?.length || 0}명 참여</div>
                        </div>
                    ))}
                    {activeGroup && (
                        <div className="animate-fade-in bg-zinc-900/80 backdrop-blur-md p-6 md:p-8 rounded-[2rem] border border-zinc-800 shadow-sm mt-6">
                            <div className="flex justify-between items-center mb-4">
                                <h4 className={STYLES.label}>모드 선택 및 멤버</h4>
                                <button onClick={() => onAddMember(activeGroupId)} className="text-xs font-black text-zinc-200 hover:underline">+ 멤버 초대</button>
                            </div>
                            <div className="space-y-2.5">
                                <button
                                    onClick={() => setActiveMemberName(null)}
                                    className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === null ? 'bg-zinc-100 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                >
                                    <Icon name="eye" className="w-4 h-4 mr-3 shrink-0" />
                                    <span className="text-sm font-black">전체 현황 보기</span>
                                </button>
                                <div className="h-px bg-zinc-800 my-2"></div>
                                {(!activeGroup.members || activeGroup.members.length === 0) ? (
                                    <p className="text-xs text-zinc-500 font-medium text-center py-3">
                                        [+ 멤버 초대]를 눌러 내 이름을 먼저 추가해 보세요.
                                    </p>
                                ) : activeGroup.members.map(m => (
                                    <button
                                        key={m.name}
                                        onClick={() => setActiveMemberName(m.name)}
                                        className={`w-full flex items-center p-3.5 rounded-xl cursor-pointer transition-all text-left ${activeMemberName === m.name ? 'bg-zinc-200 text-zinc-950 shadow-lg' : 'bg-zinc-800/70 hover:bg-zinc-800 text-zinc-300'}`}
                                    >
                                        <div className="w-3 h-3 rounded-full mr-3 border-2 border-zinc-900 shrink-0" style={{ backgroundColor: m.color }}></div>
                                        <span className="text-sm font-black truncate">{m.name} 시간 편집</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                <div className="lg:col-span-3">
                    {activeGroup ? (
                        <div className={`${STYLES.card} p-6 md:p-10 relative select-none`}>
                            <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
                                <div className="flex items-center space-x-3">
                                    <span className="text-xs font-black text-zinc-400">겹치는 인원:</span>
                                    <span className="text-[11px] font-bold text-zinc-500">적음</span>
                                    <div className="flex items-center space-x-1">
                                        {[0.2, 0.4, 0.7, 1].map((op, i) => (
                                            <div key={i} className="w-4 h-4 rounded-sm bg-emerald-400" style={{ opacity: op }}></div>
                                        ))}
                                    </div>
                                    <span className="text-[11px] font-bold text-zinc-500">많음</span>
                                </div>
                                {activeMemberName ? (
                                    <span className="text-xs font-black text-zinc-100 bg-zinc-800 border border-zinc-700 px-3.5 py-1.5 rounded-full">
                                        {activeMemberName}님 가용 시간 편집 중 (클릭 또는 드래그)
                                    </span>
                                ) : (
                                    <span className="text-xs font-bold text-zinc-400 bg-zinc-800/80 px-3.5 py-1.5 rounded-full">
                                        왼쪽에서 멤버 이름을 누르면 내 시간을 입력할 수 있습니다
                                    </span>
                                )}
                            </div>
                            
                            <div className="sm:hidden text-[11px] font-bold text-zinc-400 text-center mb-3">
                                ← 표를 좌우로 밀어 요일을 확인하고 눌러 선택하세요 →
                            </div>
                            <div className="overflow-x-auto custom-scrollbar pb-1">
                                <div className="min-w-[460px]">
                                    <div className="grid grid-cols-8 gap-2 md:gap-3 mb-4">
                                        <div></div>
                                        {DAYS.map(d => <div key={d} className="text-center text-xs font-black text-zinc-400">{d}</div>)}
                                    </div>
                                    <div className="space-y-2.5">
                                        {timeLabels.map((time, rowIdx) => (
                                            <div key={rowIdx} className="grid grid-cols-8 gap-2 md:gap-3 h-11">
                                                <div className="flex items-center justify-center text-[11px] font-black text-zinc-500">{time}</div>
                                        {DAYS.map((dayName, colIdx) => {
                                            const key = `${colIdx}-${rowIdx}`;
                                            const membersAtSlot = activeGroup.slots?.[key] || [];
                                            const count = membersAtSlot.length;
                                            const total = activeGroup.members?.length || 1;
                                            const isSelectedByCurrent = Boolean(activeMemberName && membersAtSlot.includes(activeMemberName));
                                            const heatmapOpacity = count > 0 ? Math.max(0.25, count / total) : 0;

                                            return (
                                                <div
                                                    key={colIdx}
                                                    role="button"
                                                    tabIndex="0"
                                                    aria-pressed={activeMemberName ? isSelectedByCurrent : undefined}
                                                    aria-label={
                                                        activeMemberName
                                                            ? `${dayName}요일 ${time}, ${activeMemberName} ${isSelectedByCurrent ? '가능함' : '미선택'}. 클릭하여 전환`
                                                            : `${dayName}요일 ${time}, ${count}명 가능${count > 0 ? `: ${membersAtSlot.join(', ')}` : ''}`
                                                    }
                                                    onMouseDown={(e) => {
                                                        if (!activeMemberName) return;
                                                        e.preventDefault();
                                                        const mode = isSelectedByCurrent ? 'remove' : 'add';
                                                        setDragState({ mode });
                                                        onSetSlot(activeGroupId, key, activeMemberName, mode);
                                                    }}
                                                    onMouseEnter={() => {
                                                        if (activeMemberName && dragState) {
                                                            onSetSlot(activeGroupId, key, activeMemberName, dragState.mode);
                                                        }
                                                    }}
                                                    onKeyDown={e => {
                                                        if ((e.key === 'Enter' || e.key === ' ') && activeMemberName) {
                                                            e.preventDefault();
                                                            onSetSlot(activeGroupId, key, activeMemberName, isSelectedByCurrent ? 'remove' : 'add');
                                                        }
                                                    }}
                                                    style={{
                                                        backgroundColor: activeMemberName
                                                            ? (isSelectedByCurrent ? currentMember?.color : '#27272a')
                                                            : (count > 0 ? '#10b981' : '#27272a'),
                                                        opacity: activeMemberName ? (isSelectedByCurrent ? 1 : 0.65) : (count > 0 ? heatmapOpacity : 0.8)
                                                    }}
                                                    className={`rounded-xl transition-all border-2 flex items-center justify-center relative touch-manipulation ${activeMemberName ? 'cursor-pointer' : 'cursor-default'} ${isSelectedByCurrent || (!activeMemberName && count > 0) ? 'border-zinc-200/80 shadow-md scale-[1.03]' : 'border-transparent hover:bg-zinc-700'}`}
                                                    title={
                                                        activeMemberName
                                                            ? `${dayName}요일 ${time} — 클릭 또는 드래그해 선택`
                                                            : (count > 0 ? `${count}명 가능: ${membersAtSlot.join(', ')}` : '가능한 인원 없음')
                                                    }
                                                >
                                                    {!activeMemberName && count > 0 && (
                                                        <span className="text-[11px] font-black text-white drop-shadow-sm">{count}</span>
                                                    )}
                                                    {activeMemberName && isSelectedByCurrent && (
                                                        <Icon name="check" className="w-3.5 h-3.5 text-white" />
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="min-h-[340px] lg:h-[500px] flex flex-col items-center justify-center text-center bg-zinc-900/70 backdrop-blur-md rounded-3xl sm:rounded-[3rem] border-2 border-dashed border-zinc-800 p-6 sm:p-8">
                            <div className="p-4 bg-zinc-800 text-zinc-200 rounded-2xl mb-4">
                                <Icon name="layout-grid" className="w-8 h-8" />
                            </div>
                            <h3 className="text-lg font-black text-zinc-100 mb-2">합주 일정을 맞출 팀을 선택하거나 새로 만드세요</h3>
                            <p className="text-sm text-zinc-400 font-medium mb-6 max-w-md leading-relaxed">
                                ① 팀 만들기 → ② 멤버 초대 → ③ 내 이름을 선택한 뒤 가능한 시간을 클릭하거나 드래그하면 팀원들과 겹치는 시간이 자동 계산됩니다.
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
                                    <h4 className="text-lg sm:text-xl md:text-2xl font-black text-zinc-100">{n.title}</h4>
                                    <div className="flex items-center space-x-1 shrink-0">
                                        <button onClick={() => setEditingNotice(n)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-all" aria-label="소식 수정" title="글 수정">
                                            <Icon name="edit-3" className="w-3.5 h-3.5" />
                                            <span>수정</span>
                                        </button>
                                        <button onClick={() => onDeleteNotice(n.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all" aria-label="소식 삭제" title="글 삭제">
                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                            <span>삭제</span>
                                        </button>
                                    </div>
                                </div>
                                <p className="text-zinc-400 font-medium leading-relaxed mb-8 whitespace-pre-line">{n.content}</p>
                            </div>
                            <div>
                                <div className="flex items-center justify-between pt-5 border-t border-zinc-800">
                                    <button
                                        onClick={() => toggleComments(n.id)}
                                        className="flex items-center space-x-1.5 text-xs font-black text-zinc-400 hover:text-zinc-100 transition-colors"
                                    >
                                        <span>댓글 {commentCount}개</span>
                                        <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} className="w-3.5 h-3.5" />
                                    </button>
                                    <button className="text-xs font-black text-zinc-200 hover:text-white hover:underline" onClick={() => { setOpenCommentIds(prev => ({ ...prev, [n.id]: true })); onAddComment(n.id); }}>
                                        + 댓글 작성
                                    </button>
                                </div>
                                {isOpen && (
                                    <div className="mt-4 pt-4 border-t border-zinc-800/70 space-y-2.5 animate-fade-in">
                                        {commentCount === 0 ? (
                                            <p className="text-xs text-zinc-500 font-medium">아직 댓글이 없습니다. 첫 댓글을 남겨보세요.</p>
                                        ) : n.comments.map((c, idx) => (
                                            <div key={idx} className="bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3 text-xs">
                                                <span className="font-black text-zinc-200 mr-2">{c.name}</span>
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

    const addToast = useCallback((msg, onUndo = null) => {
        const id = helpers.generateId();
        setToasts(prev => [...prev, { id, msg, onUndo }]);
        setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), onUndo ? 5000 : 3000);
    }, []);

    const [onboardingDismissed, setOnboardingDismissed] = useStorage('band_onboarding_dismissed', false);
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
        if (view === 'marketplace') document.title = '시장통 - 들불';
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

    const renderView = () => {
        switch (view) {
            case 'marketplace':
                return <MarketplaceDetail posts={posts} onAddPost={d => { const newPost = {...d, id: helpers.generateId()}; setPosts(prev => [newPost, ...prev]); syncDb(db => db.from('posts').upsert([dbMappers.fromPost(newPost)])); addToast('공고가 등록되었습니다.'); }} onDeletePost={handleDeletePost} onJoinSession={handleJoinSession} onLeaveSession={handleLeaveSession} />;
            case 'chat_list':
                return <ChatMainView rooms={chatRooms} joinedIds={joinedRoomIds} onJoin={id => { setJoinedRoomIds(prev => prev.includes(id) ? prev : [...prev, id]); addToast('채널에 참여했습니다.'); }} onEnter={id => navigate('chat_room', id)} />;
            case 'chat_room':
                return activeChatId && <ChatRoomView room={chatRooms.find(r => r.id === activeChatId)} messages={messages[activeChatId] || []} onSendMessage={(id, t) => { const msg = { id: helpers.generateId(), sender: '나', text: t, time: Date.now(), isMine: true }; setMessages(prev => ({...prev, [id]: [...(prev[id]||[]), msg]})); syncDb(db => db.from('messages').insert([{ id: msg.id, room_id: id, sender: msg.sender, text: msg.text, time: msg.time }])); }} onBack={() => navigate('chat_list')} />;
            default:
                return null;
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-transparent text-zinc-100 font-medium">
            <Header setView={navigate} currentView={view} onOpenHelp={() => setIsHelpOpen(true)} />
            <main className="flex-grow">
                {view === 'main' ? (
                    <div className="animate-fade-in space-y-12 pb-24">
                        {!onboardingDismissed && (
                            <OnboardingBanner onOpenHelp={() => setIsHelpOpen(true)} onDismiss={() => setOnboardingDismissed(true)} />
                        )}
                        <section className={`max-w-7xl mx-auto px-4 md:px-8 ${onboardingDismissed ? 'pt-12' : 'pt-4'}`}>
                            <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">
                                <div className="lg:col-span-3">
                                    <SectionHeader title="합주실 예약 현황" icon="calendar-days" subtitle="실시간 합주실 예약표입니다." />
                                    <TimetableSection
                                        reservations={reservations}
                                        selection={selection}
                                        onCancelSelection={() => setSelection(null)}
                                        onDeleteReservation={handleDeleteReservation}
                                        onSlotClick={(d, i) => {
                                            if (!selection || selection.day !== d) {
                                                setSelection({ day: d, startIdx: i });
                                                return;
                                            }
                                            const startIdx = Math.min(selection.startIdx, i);
                                            const endIdx = Math.max(selection.startIdx, i);
                                            const overlaps = reservations.some(r => r.day === d && !(endIdx < r.startIdx || startIdx > r.endIdx));
                                            if (overlaps) {
                                                addToast('이미 예약된 시간과 겹칩니다. 다른 시간을 선택해 주세요.');
                                                setSelection(null);
                                                return;
                                            }
                                            setTempRes({ id: helpers.generateId(), day: d, startIdx, endIdx, title: '', name: '', color: helpers.getRandomColor() });
                                            setIsResModalOpen(true);
                                            setSelection(null);
                                        }}
                                    />
                                </div>
                                <div className="lg:col-span-1">
                                    <SectionHeader title="나의 메시지" icon="message-square" subtitle="채널에 바로 입장하세요." />
                                    <div className="h-[300px] lg:h-[650px]">
                                        <ChatPreview joinedRooms={joinedRooms} messages={messages} onEnterRoom={id => navigate('chat_room', id)} onSeeAll={() => navigate('chat_list')} />
                                    </div>
                                </div>
                            </div>
                        </section>
                        <section className="bg-zinc-950/55 backdrop-blur-md py-12 md:py-20 border-y border-zinc-800/80 shadow-sm">
                            <div className="max-w-7xl mx-auto px-4 md:px-8">
                                <div className="flex flex-wrap gap-3 justify-between items-end mb-8 md:mb-10">
                                    <SectionHeader title="새로운 시장통" icon="users-2" subtitle="현재 팀원을 구하고 있는 공고들입니다. 카드를 누르면 시장통으로 이동합니다." />
                                    <button onClick={() => navigate('marketplace')} className="text-xs sm:text-sm font-black text-zinc-200 hover:text-white hover:underline mb-2 shrink-0">공고 전체보기 →</button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
                                    {posts.slice(0, 3).map(p => (
                                        <div key={p.id} onClick={() => navigate('marketplace')} tabIndex="0" role="button" onKeyDown={e => e.key === 'Enter' && navigate('marketplace')} className={`${STYLES.card} p-6 md:p-8 cursor-pointer group`}>
                                            <span className="text-[10px] font-black text-zinc-300 bg-zinc-800 px-2.5 py-1 rounded-lg mb-3 inline-block">모집중 · {p.genre}</span>
                                            <h3 className="text-lg md:text-xl font-black text-zinc-100 group-hover:text-white transition-colors">{p.title}</h3>
                                            <p className="text-sm text-zinc-400 mt-2 line-clamp-2 font-bold">{p.appeal}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </section>
                        <div className="max-w-7xl mx-auto px-4 md:px-8 space-y-12 md:space-y-16">
                            <CoordinationSection
                                coordinations={coordinations}
                                onAddGroup={() => setIsGroupModalOpen(true)}
                                onAddMember={(id) => { setActiveCoordGroupId(id); setIsMemberModalOpen(true); }}
                                onSetSlot={handleSetCoordSlot}
                            />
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
                    </div>
                ) : renderView()}
            </main>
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
                    const nextComments = [...(nt.comments || []), { name: '익명 뮤지션', text: t, time: Date.now() }];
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
                                className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 rounded-lg text-xs font-black transition-colors flex items-center space-x-1"
                            >
                                <Icon name="rotate-ccw" className="w-3 h-3" />
                                <span>되돌리기</span>
                            </button>
                        )}
                    </div>
                ))}
            </div>
            <footer className="bg-zinc-950/90 border-t border-zinc-900 py-16 text-center text-zinc-500">
                <div className="mb-4 flex items-center justify-center space-x-2">
                    <div className="w-8 h-8 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-center"><Icon name="mic-2" className="w-4 h-4 text-zinc-300" /></div>
                    <span className="text-lg font-black text-zinc-200">들불</span>
                </div>
                <p className="text-[10px] font-black uppercase tracking-widest">&copy; 2026 들불. 모든 뮤지션을 위하여.</p>
            </footer>
        </div>
    );
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<ErrorBoundary><App /></ErrorBoundary>);
