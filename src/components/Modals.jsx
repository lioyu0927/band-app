import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from './Icon.jsx';
import { ModalLayout } from './Common.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';
import { FEEDBACK_CATEGORIES, FEEDBACK_MOODS } from '../utils/feedback.js';

export const ServerPasscodeModal = ({ server, onVerify, onClose }) => {
    const [passcode, setPasscode] = useState('');
    const [show, setShow] = useState(false);
    const [error, setError] = useState('');
    const [isChecking, setIsChecking] = useState(false);

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        if (!passcode) {
            setError('서버 입장 비밀번호를 입력해 주세요.');
            return;
        }
        setIsChecking(true);
        setError('');
        try {
            const res = await onVerify(server, passcode);
            if (res && res.error) setError(res.error);
        } finally {
            setIsChecking(false);
        }
    };

    return (
        <ModalLayout
            title={`${server.name} 입장`}
            description="비밀번호로 보호된 서버입니다. 입장 비밀번호를 입력해 주세요."
            onClose={onClose}
            footer={
                <>
                    <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                    <button onClick={handleSubmit} disabled={isChecking} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>
                        {isChecking ? '확인 중...' : '입장하기'}
                    </button>
                </>
            }
        >
            <form onSubmit={handleSubmit} className="space-y-3">
                <label className={STYLES.label} htmlFor="server-passcode-input">입장 비밀번호</label>
                <div className="relative">
                    <input
                        id="server-passcode-input"
                        type={show ? 'text' : 'password'}
                        maxLength={64}
                        className={`${STYLES.input} pr-11`}
                        placeholder="비밀번호 입력"
                        value={passcode}
                        onChange={e => { setPasscode(e.target.value); if (error) setError(''); }}
                        autoFocus
                    />
                    <button
                        type="button"
                        onClick={() => setShow(p => !p)}
                        aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7]"
                    >
                        <Icon name={show ? 'eye-off' : 'eye'} className="w-4 h-4" />
                    </button>
                </div>
                {error && <p role="alert" className="text-xs text-[#FF453A] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

export const AuthRequiredModal = ({ actionLabel, onLogin, onAdminAccess, onClose }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isBusy, setIsBusy] = useState(false);

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        const trimmedName = security.clampText(name.trim(), 24);
        if (!trimmedName && password && onAdminAccess) {
            const ok = await security.verifyAdminPasscode(password);
            if (ok) {
                onClose();
                onAdminAccess();
                return;
            }
        }
        if (!trimmedName) {
            setError('사용할 이름(닉네임)을 입력해 주세요.');
            return;
        }
        if (password.length < 4) {
            setError('비밀번호는 4자리 이상 입력해 주세요.');
            return;
        }
        setIsBusy(true);
        try {
            const res = await onLogin(trimmedName, password);
            if (res && res.error) {
                setError(res.error);
                return;
            }
            onClose(true);
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <ModalLayout
            title="로그인 후 이용해 주세요"
            description={`${actionLabel || '작성 및 편집'}은 작성자 본인 보호를 위해 로그인 후 이용할 수 있습니다.`}
            onClose={() => onClose(false)}
            footer={
                <>
                    <button onClick={() => onClose(false)} className="flex-1 py-3.5 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                    <button onClick={handleSubmit} disabled={isBusy} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>
                        {isBusy ? '확인 중...' : '로그인하고 계속하기'}
                    </button>
                </>
            }
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label htmlFor="modal-guest-name" className={STYLES.label}>이름 (닉네임)</label>
                    <input
                        id="modal-guest-name"
                        type="text"
                        maxLength={24}
                        className={STYLES.input}
                        placeholder="예: 김기타"
                        value={name}
                        onChange={e => { setName(e.target.value); if (error) setError(''); }}
                        autoFocus
                    />
                </div>
                <div>
                    <label htmlFor="modal-guest-pw" className={STYLES.label}>비밀번호 (4자 이상)</label>
                    <div className="relative">
                        <input
                            id="modal-guest-pw"
                            type={showPassword ? 'text' : 'password'}
                            maxLength={64}
                            className={`${STYLES.input} pr-11`}
                            placeholder="••••"
                            value={password}
                            onChange={e => {
                                const val = e.target.value;
                                setPassword(val);
                                if (error) setError('');
                                if (!name.trim() && val.length === 6 && onAdminAccess) {
                                    security.verifyAdminPasscode(val).then((ok) => {
                                        if (ok) {
                                            onClose(false);
                                            onAdminAccess();
                                        }
                                    });
                                }
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(p => !p)}
                            aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#A1A1A6] hover:text-[#F5F5F7]"
                        >
                            <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                        </button>
                    </div>
                </div>
                {error && <p role="alert" className="text-xs text-[#FF453A] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

export const GroupModal = ({ onSave, onClose }) => {
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const clean = security.clampText(name.trim(), 40);
        if (!clean) { setError('팀 이름을 입력해 주세요.'); return; }
        onSave(clean);
    };
    return (
        <ModalLayout title="새로운 팀 추가" description="조율할 밴드나 팀 이름을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>팀 만들기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="group-name-input">팀 이름</label>
                <input
                    id="group-name-input"
                    type="text"
                    maxLength={40}
                    className={STYLES.input}
                    placeholder="예: 데이식스 커버팀"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    autoFocus
                />
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const MemberModal = ({ defaultName = '', onSave, onClose }) => {
    const [name, setName] = useState(defaultName);
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const clean = security.clampText(name.trim(), 24);
        if (!clean) { setError('멤버 이름을 입력해 주세요.'); return; }
        onSave(clean);
    };
    return (
        <ModalLayout title="멤버 초대" description="일정을 함께 맞출 팀원 이름(로그인 닉네임)을 입력하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>멤버 추가</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="member-name-input">멤버 이름</label>
                <input
                    id="member-name-input"
                    type="text"
                    maxLength={24}
                    className={STYLES.input}
                    placeholder="예: 김기타"
                    value={name}
                    onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    autoFocus
                />
                <p className="text-[11px] text-[#7A7A80] mt-2 ml-0.5">해당 닉네임으로 로그인한 본인만 날짜를 체크하거나 수정할 수 있습니다.</p>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const NoticeModal = ({ onSave, onClose }) => {
    const [form, setForm] = useState({ title: '', content: '' });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const title = security.clampText(form.title.trim(), 100);
        const content = security.clampText(form.content.trim(), 3000);
        if (!title || !content) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title, content });
    };
    return (
        <ModalLayout title="새 소식 작성" description="공지사항이나 게시글을 작성하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="notice-title-input">제목</label>
                    <input id="notice-title-input" type="text" maxLength={100} className={STYLES.input} placeholder="공지 제목을 입력하세요" value={form.title} onChange={e => { setForm({ ...form, title: e.target.value }); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="notice-content-input">내용</label>
                    <textarea id="notice-content-input" maxLength={3000} className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({ ...form, content: e.target.value }); if (error) setError(''); }}></textarea>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const EditNoticeModal = ({ notice, onSave, onClose }) => {
    const [form, setForm] = useState({ title: notice.title, content: notice.content });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const title = security.clampText(form.title.trim(), 100);
        const content = security.clampText(form.content.trim(), 3000);
        if (!title || !content) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title, content });
    };
    return (
        <ModalLayout title="소식 수정하기" description="게시글 내용을 수정하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>수정 완료</button>
            </>
        }>
            <div className="space-y-4">
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-title">제목</label>
                    <input id="edit-notice-title" type="text" maxLength={100} className={STYLES.input} placeholder="제목" value={form.title} onChange={e => { setForm({ ...form, title: e.target.value }); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="edit-notice-content">내용</label>
                    <textarea id="edit-notice-content" maxLength={3000} className={`${STYLES.input} h-32 resize-none`} placeholder="내용을 입력하세요." value={form.content} onChange={e => { setForm({ ...form, content: e.target.value }); if (error) setError(''); }}></textarea>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const CommentModal = ({ onSave, onClose }) => {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const clean = security.clampText(text.trim(), 500);
        if (!clean) { setError('댓글 내용을 입력해 주세요.'); return; }
        onSave(clean);
    };
    return (
        <ModalLayout title="댓글 작성" description="의견을 남겨주세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>댓글 달기</button>
            </>
        }>
            <div>
                <label className={STYLES.label} htmlFor="comment-input">댓글 내용</label>
                <textarea id="comment-input" maxLength={500} className={`${STYLES.input} h-24 resize-none`} placeholder="댓글 내용..." value={text} onChange={e => { setText(e.target.value); if (error) setError(''); }} autoFocus></textarea>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] mt-2 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const ReservationModal = ({ tempData, existingReservations = [], isEdit = false, lockedUserName = '', onSave, onClose }) => {
    const [data, setData] = useState(() => ({
        ...tempData,
        name: lockedUserName || tempData.name || ''
    }));
    const [error, setError] = useState('');

    const conflicts = useMemo(
        () => helpers.findOverlappingReservations(existingReservations, data.date, data.time, isEdit ? data.id : null),
        [existingReservations, data.date, data.time, isEdit, data.id]
    );

    const handleSubmit = () => {
        const title = security.clampText((data.title || '').trim(), 80);
        const name = security.clampText((lockedUserName || data.name || '').trim(), 30);
        const time = security.clampText((data.time || '').trim(), 30);
        if (!helpers.isDateKey(data.date) || !title || !name) {
            setError('날짜, 합주 제목, 예약자 이름을 모두 입력해 주세요.');
            return;
        }
        onSave({ ...data, time, title, name, createdBy: lockedUserName || data.createdBy || name });
    };

    return (
        <ModalLayout
            title={isEdit ? '확정 합주 수정' : '합주 일정 확정'}
            description={isEdit ? '확정된 합주 일정의 날짜, 시간, 제목을 수정합니다.' : '조율한 날짜와 시간으로 합주 일정을 캘린더에 확정합니다.'}
            onClose={onClose}
            footer={
                <>
                    <button onClick={onClose} className="flex-1 py-4 text-sm font-medium text-zinc-400 hover:text-zinc-100 transition-colors">취소</button>
                    <button onClick={handleSubmit} className={`flex-[2] py-4 ${STYLES.buttonAccent}`}>
                        {isEdit ? '수정 저장하기' : conflicts.length > 0 ? '겹침 확인 후 확정' : '합주 확정하기'}
                    </button>
                </>
            }
        >
            <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className={STYLES.label} htmlFor="res-date-input">날짜</label>
                        <input id="res-date-input" type="date" className={STYLES.input} value={data.date || ''} onChange={e => { setData({ ...data, date: e.target.value }); if (error) setError(''); }} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="res-time-input">시간 (예: 19:00 ~ 21:00)</label>
                        <input id="res-time-input" type="text" maxLength={30} className={STYLES.input} placeholder="예: 19:00 ~ 21:00" value={data.time || ''} onChange={e => setData({ ...data, time: e.target.value })} />
                    </div>
                </div>

                {conflicts.length > 0 && (
                    <div role="alert" className="p-3.5 rounded-2xl bg-amber-400/12 border border-amber-400/35 flex items-start space-x-2.5 text-xs text-amber-200 animate-fade-in">
                        <Icon name="alert-triangle" className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <div className="font-medium text-amber-300">같은 날짜에 시간이 겹치는 예약이 있습니다</div>
                            {conflicts.map(c => (
                                <div key={c.id} className="text-amber-100/90">
                                    · {c.title} ({c.time || '시간 미정'} · {c.name})
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div>
                    <label className={STYLES.label} htmlFor="res-title-input">합주 제목 / 팀 이름</label>
                    <input id="res-title-input" type="text" maxLength={80} className={STYLES.input} placeholder="예: [정기] 밴드 합주" value={data.title} onChange={e => { setData({ ...data, title: e.target.value }); if (error) setError(''); }} autoFocus />
                </div>
                <div>
                    <label className={STYLES.label} htmlFor="res-name-input">예약자 (로그인 계정)</label>
                    <input
                        id="res-name-input"
                        type="text"
                        maxLength={30}
                        readOnly={Boolean(lockedUserName)}
                        className={`${STYLES.input} ${lockedUserName ? 'opacity-75 cursor-not-allowed' : ''}`}
                        placeholder="예: 김뮤직"
                        value={lockedUserName || data.name}
                        onChange={e => { if (!lockedUserName) { setData({ ...data, name: e.target.value }); if (error) setError(''); } }}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    />
                </div>
                {error && <p role="alert" className="text-xs font-normal text-red-400 ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const SongAddModal = ({ onClose, onSave, currentUserName, existingSongs = [] }) => {
    const [mode, setMode] = useState('search');
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [selectedTrack, setSelectedTrack] = useState(null);
    const [manualForm, setManualForm] = useState({ title: '', artist: '' });
    const [memo, setMemo] = useState('');
    const [error, setError] = useState('');
    const [previewingId, setPreviewingId] = useState(null);
    const previewAudioRef = useRef(null);
    const searchReqRef = useRef(0);

    const existingKeys = useMemo(
        () => new Set((existingSongs || []).map(s => helpers.normalizeSongKey(s.title, s.artist))),
        [existingSongs]
    );

    useEffect(() => {
        return () => {
            searchReqRef.current++;
            if (previewAudioRef.current) {
                previewAudioRef.current.pause();
                previewAudioRef.current = null;
            }
        };
    }, []);

    const stopPreview = () => {
        if (previewAudioRef.current) {
            previewAudioRef.current.pause();
            previewAudioRef.current = null;
        }
        setPreviewingId(null);
    };

    const toggleResultPreview = (item) => {
        const safePreview = security.sanitizeHttpsUrl(item.previewUrl);
        if (!safePreview) return;
        if (previewingId === item.trackId) {
            stopPreview();
            return;
        }
        stopPreview();
        const audio = new Audio(safePreview);
        audio.volume = 0.75;
        audio.onended = () => { if (previewAudioRef.current === audio) setPreviewingId(null); };
        audio.onerror = () => { if (previewAudioRef.current === audio) setPreviewingId(null); };
        previewAudioRef.current = audio;
        setPreviewingId(item.trackId);
        audio.play().catch(() => { if (previewAudioRef.current === audio) setPreviewingId(null); });
    };

    const runSearch = async (termOverride) => {
        const q = (termOverride !== undefined ? termOverride : query).trim();
        if (!q) return;
        const reqId = ++searchReqRef.current;
        setIsSearching(true);
        setSearchError('');
        stopPreview();
        try {
            const list = await helpers.searchSongsItunes(q, 8);
            if (reqId !== searchReqRef.current) return;
            setResults(list);
            if (list.length === 0) setSearchError('검색 결과가 없습니다. 다른 키워드나 "직접 입력"을 이용해 보세요.');
        } catch {
            if (reqId !== searchReqRef.current) return;
            setSearchError('음악 검색 중 오류가 발생했습니다. 네트워크를 확인하거나 직접 입력해 주세요.');
        } finally {
            if (reqId === searchReqRef.current) setIsSearching(false);
        }
    };

    const handleSubmit = () => {
        stopPreview();
        const by = security.clampText(currentUserName || '익명 뮤지션', 30);
        const safeMemo = security.clampText(memo.trim(), 200);
        if (mode === 'search') {
            if (!selectedTrack) {
                setError('검색 결과에서 추천할 곡을 먼저 선택해 주세요.');
                return;
            }
            if (existingKeys.has(helpers.normalizeSongKey(selectedTrack.title, selectedTrack.artist))) {
                setError('이미 추천 목록에 등록된 곡입니다. 기존 곡에 좋아요를 눌러보세요!');
                return;
            }
            onSave({
                title: selectedTrack.title,
                artist: selectedTrack.artist,
                album: selectedTrack.album,
                artworkUrl: selectedTrack.artworkUrl,
                previewUrl: selectedTrack.previewUrl,
                trackViewUrl: selectedTrack.trackViewUrl,
                recommendedBy: by,
                memo: safeMemo
            });
            return;
        }
        const title = security.clampText(manualForm.title.trim(), 100);
        const artist = security.clampText(manualForm.artist.trim(), 100);
        if (!title || !artist) {
            setError('곡 제목과 아티스트를 모두 입력해 주세요.');
            return;
        }
        if (existingKeys.has(helpers.normalizeSongKey(title, artist))) {
            setError('이미 추천 목록에 등록된 곡입니다. 기존 곡에 좋아요를 눌러보세요!');
            return;
        }
        onSave({
            title,
            artist,
            album: '',
            artworkUrl: '',
            previewUrl: '',
            trackViewUrl: '',
            recommendedBy: by,
            memo: safeMemo
        });
    };

    return (
        <ModalLayout title="하고 싶은 곡 추천하기" description="음악을 검색해 바로 등록하고 함께 들어보세요." onClose={() => { stopPreview(); onClose(); }} footer={
            <>
                <button onClick={() => { stopPreview(); onClose(); }} className="flex-1 py-3 text-sm font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-3 ${STYLES.buttonAccent}`}>곡 등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="flex p-1 rounded-full bg-white/[0.06] border border-white/[0.08]">
                    <button
                        type="button"
                        onClick={() => { setMode('search'); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'search' ? 'bg-[#F5F5F7] text-black' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'}`}
                    >
                        음악 검색으로 등록
                    </button>
                    <button
                        type="button"
                        onClick={() => { setMode('manual'); stopPreview(); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'manual' ? 'bg-[#F5F5F7] text-black' : 'text-[#A1A1A6] hover:text-[#F5F5F7]'}`}
                    >
                        직접 입력
                    </button>
                </div>

                {mode === 'search' ? (
                    <div className="space-y-3">
                        <div className="flex space-x-2">
                            <input
                                type="text"
                                maxLength={80}
                                className={STYLES.input}
                                placeholder="곡명 또는 아티스트 검색 (예: 데이식스)"
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); runSearch(); } }}
                                autoFocus
                            />
                            <button type="button" onClick={() => runSearch()} disabled={isSearching} className={`${STYLES.buttonAccent} px-5 shrink-0`}>
                                {isSearching ? '검색중' : '검색'}
                            </button>
                        </div>

                        {results.length === 0 && !isSearching && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-[#7A7A80]">추천 검색:</span>
                                {['데이식스', '잔나비', '실리카겔', '검정치마'].map(kw => (
                                    <button
                                        key={kw}
                                        type="button"
                                        onClick={() => { setQuery(kw); runSearch(kw); }}
                                        className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                                    >
                                        {kw}
                                    </button>
                                ))}
                            </div>
                        )}

                        {searchError && <p className="text-xs text-[#FF453A]">{searchError}</p>}

                        {selectedTrack && (
                            <div className="p-3 rounded-2xl bg-[#6EE7B7]/12 border border-[#6EE7B7]/35 flex items-center justify-between gap-3">
                                <div className="flex items-center space-x-3 min-w-0">
                                    {security.sanitizeHttpsUrl(selectedTrack.artworkUrl) ? (
                                        <img src={security.sanitizeHttpsUrl(selectedTrack.artworkUrl)} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                                    ) : (
                                        <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon name="music" className="w-5 h-5" /></div>
                                    )}
                                    <div className="min-w-0">
                                        <div className="text-xs text-[#6EE7B7] font-medium">선택된 곡</div>
                                        <div className="text-sm font-medium text-[#F5F5F7] truncate">{selectedTrack.title}</div>
                                        <div className="text-xs text-[#A1A1A6] truncate">{selectedTrack.artist}</div>
                                    </div>
                                </div>
                                <button type="button" onClick={() => setSelectedTrack(null)} className="p-1.5 text-[#A1A1A6] hover:text-[#F5F5F7]" aria-label="선택 해제">
                                    <Icon name="x" className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {results.length > 0 && (
                            <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                                {results.map(item => {
                                    const isChosen = selectedTrack && selectedTrack.trackId === item.trackId;
                                    const isPreviewing = previewingId === item.trackId;
                                    const isDuplicate = existingKeys.has(helpers.normalizeSongKey(item.title, item.artist));
                                    return (
                                        <div
                                            key={item.trackId}
                                            onClick={() => { setSelectedTrack(item); if (error) setError(''); }}
                                            className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${isChosen ? 'bg-white/[0.12] border-[#6EE7B7]/60' : 'bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.08]'}`}
                                        >
                                            <div className="flex items-center space-x-3 min-w-0">
                                                {security.sanitizeHttpsUrl(item.artworkUrl) ? (
                                                    <img src={security.sanitizeHttpsUrl(item.artworkUrl)} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                                                ) : (
                                                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Icon name="music" className="w-4 h-4" /></div>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="text-sm font-medium text-[#F5F5F7] truncate">{item.title}</div>
                                                    <div className="text-xs text-[#A1A1A6] truncate">{item.artist}</div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-1.5 shrink-0">
                                                {item.previewUrl && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); toggleResultPreview(item); }}
                                                        aria-label={isPreviewing ? '미리듣기 중지' : '미리듣기'}
                                                        className={`p-2 rounded-full border transition-colors ${isPreviewing ? 'bg-[#6EE7B7] text-[#042117] border-[#6EE7B7]' : 'bg-white/[0.07] text-[#F5F5F7] border-white/[0.1] hover:bg-white/[0.16]'}`}
                                                    >
                                                        <Icon name={isPreviewing ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${isDuplicate ? 'bg-amber-400/20 text-amber-300' : isChosen ? 'bg-[#6EE7B7] text-[#042117]' : 'bg-white/[0.08] text-[#F5F5F7]'}`}>
                                                    {isDuplicate ? '등록됨' : isChosen ? '선택됨' : '선택'}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div>
                            <label className={STYLES.label} htmlFor="manual-song-title">곡 제목</label>
                            <input id="manual-song-title" type="text" maxLength={100} className={STYLES.input} placeholder="예: 한 페이지가 될 수 있게" value={manualForm.title} onChange={e => { setManualForm({ ...manualForm, title: e.target.value }); if (error) setError(''); }} autoFocus />
                        </div>
                        <div>
                            <label className={STYLES.label} htmlFor="manual-song-artist">아티스트</label>
                            <input id="manual-song-artist" type="text" maxLength={100} className={STYLES.input} placeholder="예: DAY6" value={manualForm.artist} onChange={e => { setManualForm({ ...manualForm, artist: e.target.value }); if (error) setError(''); }} />
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.08]">
                    <div>
                        <label className={STYLES.label} htmlFor="song-recommender">추천한 사람 (로그인 계정)</label>
                        <input id="song-recommender" type="text" readOnly className={`${STYLES.input} opacity-75 cursor-not-allowed`} value={currentUserName || ''} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="song-memo">추천 한마디 (선택)</label>
                        <input id="song-memo" type="text" maxLength={200} className={STYLES.input} placeholder="예: 다음 합주 오프닝으로 추천!" value={memo} onChange={e => setMemo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }} />
                    </div>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF453A] ml-0.5">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const FeedbackModal = ({ currentUserName = '', server = null, onSubmitFeedback, onClose }) => {
    const [category, setCategory] = useState('feature');
    const [mood, setMood] = useState('');
    const [author, setAuthor] = useState(currentUserName || '');
    const [content, setContent] = useState('');
    const [error, setError] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        const trimmed = content.trim();
        if (!trimmed) {
            setError('남기실 의견을 입력해 주세요.');
            return;
        }
        setIsSending(true);
        setError('');
        try {
            const res = await onSubmitFeedback({
                category,
                mood,
                author,
                content: trimmed,
                server
            });
            if (res && res.error) {
                setError(res.error);
                return;
            }
            setSubmitted(true);
        } finally {
            setIsSending(false);
        }
    };

    if (submitted) {
        return (
            <ModalLayout
                title="의견이 전달되었습니다"
                onClose={onClose}
                footer={
                    <button onClick={onClose} className={`w-full py-3.5 ${STYLES.buttonAccent}`}>확인</button>
                }
            >
                <div className="py-5 text-center space-y-3 animate-fade-in">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6EE7B7]/18 border border-[#6EE7B7]/40 text-[#6EE7B7] flex items-center justify-center">
                        <Icon name="check-circle-2" className="w-6 h-6" />
                    </div>
                    <h4 className="text-base font-semibold text-[#F5F5F7]">소중한 의견 감사합니다!</h4>
                    <p className="text-xs sm:text-sm text-[#A1A1A6] leading-relaxed">
                        남겨주신 내용은 꼼꼼히 확인해서<br />웹사이트 업그레이드에 적극 반영하겠습니다.
                    </p>
                </div>
            </ModalLayout>
        );
    }

    return (
        <ModalLayout
            title="사용자 의견함"
            description="불편한 점이나 추가됐으면 하는 기능을 편하게 남겨주세요."
            onClose={onClose}
            footer={
                <>
                    <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors">취소</button>
                    <button onClick={handleSubmit} disabled={isSending} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>
                        {isSending ? '보내는 중...' : '의견 보내기'}
                    </button>
                </>
            }
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <span className={STYLES.label}>어떤 의견인가요?</span>
                    <div className="flex flex-wrap gap-1.5">
                        {FEEDBACK_CATEGORIES.map(c => {
                            const active = category === c.id;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => setCategory(c.id)}
                                    aria-pressed={active}
                                    className={`px-3 py-2 rounded-full text-xs font-medium border transition-all ${
                                        active
                                            ? 'bg-[#6EE7B7] text-[#042117] border-[#6EE7B7] font-semibold'
                                            : 'bg-white/[0.05] text-[#A1A1A6] border-white/[0.1] hover:text-[#F5F5F7] hover:bg-white/[0.1]'
                                    }`}
                                >
                                    {c.badge}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <label htmlFor="feedback-content-input" className="text-xs font-medium text-[#A1A1A6] ml-0.5">의견 내용</label>
                        <span className="text-[11px] text-[#7A7A80] tabular-nums">{content.length} / 500</span>
                    </div>
                    <textarea
                        id="feedback-content-input"
                        maxLength={500}
                        className={`${STYLES.input} h-28 resize-none`}
                        placeholder="예: 합주 일정에 연습실 위치도 같이 적고 싶어요 / 모바일에서 이 부분이 불편해요"
                        value={content}
                        onChange={e => { setContent(e.target.value); if (error) setError(''); }}
                        autoFocus
                    />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label htmlFor="feedback-author-input" className={STYLES.label}>작성자 (선택 · 비우면 익명)</label>
                        <input
                            id="feedback-author-input"
                            type="text"
                            maxLength={24}
                            className={STYLES.input}
                            placeholder="익명"
                            value={author}
                            onChange={e => setAuthor(e.target.value)}
                        />
                    </div>
                    <div>
                        <span className={STYLES.label}>사용 만족도 (선택)</span>
                        <div className="flex items-center gap-1.5">
                            {FEEDBACK_MOODS.map(m => {
                                const active = mood === m.id;
                                return (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setMood(active ? '' : m.id)}
                                        aria-pressed={active}
                                        className={`flex-1 py-2.5 rounded-xl text-xs font-medium border transition-all ${
                                            active
                                                ? 'bg-[#6EE7B7]/18 border-[#6EE7B7]/55 text-[#F5F5F7]'
                                                : 'bg-white/[0.04] border-white/[0.1] text-[#A1A1A6] hover:text-[#F5F5F7]'
                                        }`}
                                    >
                                        {m.emoji} {m.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {error && <p role="alert" className="text-xs font-medium text-[#FF453A] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

export const HelpModal = ({ onClose }) => {
    const guides = [
        {
            icon: 'calendar-days',
            title: '1. 합주 일정 · 조율 (한 화면에서 끝)',
            desc: '별도 팀 만들기 없이 바로 내 가능일 체크를 켜고 달력 날짜를 톡톡 누르세요. 필요할 때만 하단 칩으로 오전·오후·저녁·직접 입력 시간대를 고르고, 바로 합주를 확정할 수 있습니다.'
        },
        {
            icon: 'music',
            title: '2. 합주곡 추천 · 투표',
            desc: '하고 싶은 곡을 음악 검색으로 올려두고, 블록을 눌러 미리듣기와 좋아요 투표를 진행하세요. 중복 등록이 자동 방지되며 추천 본인만 삭제할 수 있습니다.'
        },
        {
            icon: 'message-circle',
            title: '3. 공지사항 · 팀 실시간 채팅',
            desc: '모든 일정·곡·공지·채팅이 같은 밴드 서버 멤버들과 실시간으로 동기화됩니다. 내가 작성한 항목만 안전하게 수정·삭제할 수 있습니다.'
        }
    ];
    return (
        <ModalLayout title="사용 방법 안내" description="처음 오신 분들을 위한 핵심 기능 안내입니다." onClose={onClose} footer={
            <button onClick={onClose} className={`w-full py-4 ${STYLES.buttonAccent}`}>확인했어요</button>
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
