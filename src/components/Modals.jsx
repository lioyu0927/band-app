import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from './Icon.jsx';
import { ModalLayout } from './Common.jsx';
import { ServerAvatar } from './ServerAvatar.jsx';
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
                    <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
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
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#86868B] hover:text-[#1D1D1F]"
                    >
                        <Icon name={show ? 'eye-off' : 'eye'} className="w-4 h-4" />
                    </button>
                </div>
                {error && <p role="alert" className="text-xs text-[#FF3B30] ml-0.5">{error}</p>}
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
                    <button onClick={() => onClose(false)} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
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
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#86868B] hover:text-[#1D1D1F]"
                        >
                            <Icon name={showPassword ? 'eye-off' : 'eye'} className="w-4 h-4" />
                        </button>
                    </div>
                </div>
                {error && <p role="alert" className="text-xs text-[#FF3B30] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

export const NoticeModal = ({ onSave, onClose }) => {
    const [form, setForm] = useState({ title: '', content: '', pinned: false });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const title = security.clampText(form.title.trim(), 100);
        const content = security.clampText(form.content.trim(), 3000);
        if (!title || !content) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title, content, pinned: Boolean(form.pinned) });
    };
    return (
        <ModalLayout title="새 소식 작성" description="공지사항이나 게시글을 작성하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>등록하기</button>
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
                <label className="inline-flex items-center space-x-2 text-xs font-medium text-[#1D1D1F] cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={form.pinned}
                        onChange={e => setForm({ ...form, pinned: e.target.checked })}
                        className="w-4 h-4 rounded accent-[#10B981]"
                    />
                    <span>상단 고정 (필독 공지로 맨 위에 표시)</span>
                </label>
                {error && <p role="alert" className="text-xs font-normal text-[#FF3B30] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const EditNoticeModal = ({ notice, onSave, onClose }) => {
    const [form, setForm] = useState({ title: notice.title, content: notice.content, pinned: Boolean(notice.pinned) });
    const [error, setError] = useState('');
    const handleSubmit = () => {
        const title = security.clampText(form.title.trim(), 100);
        const content = security.clampText(form.content.trim(), 3000);
        if (!title || !content) {
            setError('제목과 내용을 모두 입력해 주세요.');
            return;
        }
        onSave({ title, content, pinned: Boolean(form.pinned) });
    };
    return (
        <ModalLayout title="소식 수정하기" description="게시글 내용을 수정하세요." onClose={onClose} footer={
            <>
                <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>수정 완료</button>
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
                <label className="inline-flex items-center space-x-2 text-xs font-medium text-[#1D1D1F] cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={form.pinned}
                        onChange={e => setForm({ ...form, pinned: e.target.checked })}
                        className="w-4 h-4 rounded accent-[#10B981]"
                    />
                    <span>상단 고정 (필독 공지로 맨 위에 표시)</span>
                </label>
                {error && <p role="alert" className="text-xs font-normal text-[#FF3B30] ml-1">{error}</p>}
            </div>
        </ModalLayout>
    );
};

export const ReservationModal = ({
    tempData,
    existingReservations = [],
    favoriteStudios = [],
    isEdit = false,
    lockedUserName = '',
    onSave,
    onClose
}) => {
    const [data, setData] = useState(() => ({
        room: '',
        mapUrl: '',
        doorCode: '',
        ...tempData,
        name: lockedUserName || tempData.name || ''
    }));
    const [error, setError] = useState('');
    const [studioQuery, setStudioQuery] = useState('');
    const [studioResults, setStudioResults] = useState([]);
    const [isSearchingStudio, setIsSearchingStudio] = useState(false);
    const [isLocatingNearby, setIsLocatingNearby] = useState(false);
    const [studioSearchMsg, setStudioSearchMsg] = useState('');
    const [copiedStudioId, setCopiedStudioId] = useState(null);

    const recentStudios = useMemo(() => {
        const favNames = new Set((favoriteStudios || []).map(f => (f.name || '').trim().toLowerCase()));
        const seen = new Set();
        const sorted = [...(existingReservations || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        const list = [];
        for (const r of sorted) {
            const loc = (r.location || '').trim();
            if (!loc) continue;
            const key = loc.toLowerCase();
            if (favNames.has(key) || seen.has(key)) continue;
            seen.add(key);
            list.push({ name: loc, room: r.room || '', mapUrl: r.mapUrl || '' });
            if (list.length >= 4) break;
        }
        return list;
    }, [existingReservations, favoriteStudios]);

    const runStudioSearch = async (queryText, coords = null) => {
        const q = (queryText || '').trim();
        if (!q) {
            setStudioSearchMsg('검색할 합주실 이름이나 지역을 입력해 주세요.');
            return;
        }
        setIsSearchingStudio(true);
        setStudioSearchMsg('');
        try {
            const res = await helpers.searchStudiosNaver(q, coords);
            setStudioResults(res.results || []);
            if (!res.configured) {
                setStudioSearchMsg('지도 검색 API 키 설정 전입니다. 카카오맵으로 바로 찾거나 직접 입력할 수 있어요.');
            } else if (res.error) {
                setStudioSearchMsg(res.error);
            } else if ((res.results || []).length === 0) {
                setStudioSearchMsg('검색 결과가 없습니다. 다른 키워드로 시도하거나 직접 입력해 주세요.');
            }
        } finally {
            setIsSearchingStudio(false);
        }
    };

    const handleSearchStudio = () => runStudioSearch(studioQuery || data.location || '');

    const handleNearbyStudioSearch = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setStudioSearchMsg('이 브라우저에서는 위치 정보를 사용할 수 없습니다.');
            return;
        }
        setIsLocatingNearby(true);
        setStudioSearchMsg('');
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                setIsLocatingNearby(false);
                await runStudioSearch('합주실', { x: pos.coords.longitude, y: pos.coords.latitude });
            },
            () => {
                setIsLocatingNearby(false);
                setStudioSearchMsg('위치 권한을 허용하면 내 주변 합주실을 거리순으로 찾을 수 있어요.');
            },
            { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
        );
    };

    useEffect(() => {
        const q = studioQuery.trim();
        if (q.length < 2) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            setIsSearchingStudio(true);
            setStudioSearchMsg('');
            try {
                const res = await helpers.searchStudiosNaver(q);
                if (cancelled) return;
                setStudioResults(res.results || []);
                if (!res.configured) {
                    setStudioSearchMsg('지도 검색 API 키 설정 전입니다. 카카오맵으로 바로 찾거나 직접 입력할 수 있어요.');
                } else if (res.error) {
                    setStudioSearchMsg(res.error);
                } else if ((res.results || []).length === 0) {
                    setStudioSearchMsg('검색 결과가 없습니다.');
                }
            } finally {
                if (!cancelled) setIsSearchingStudio(false);
            }
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [studioQuery]);

    const conflicts = useMemo(
        () => helpers.findOverlappingReservations(existingReservations, data.date, data.time, isEdit ? data.id : null),
        [existingReservations, data.date, data.time, isEdit, data.id]
    );

    const handleSubmit = () => {
        const title = security.clampText((data.title || '').trim(), 80);
        const name = security.clampText((lockedUserName || data.name || '').trim(), 30);
        const time = security.clampText((data.time || '').trim(), 30);
        const location = security.clampText((data.location || '').trim(), 60);
        const room = security.clampText((data.room || '').trim(), 30);
        const mapUrl = security.sanitizeHttpsUrl((data.mapUrl || '').trim());
        const doorCode = security.clampText((data.doorCode || '').trim(), 30);
        if (!helpers.isDateKey(data.date) || !title || !name) {
            setError('날짜, 합주 제목, 예약자 이름을 모두 입력해 주세요.');
            return;
        }
        onSave({ ...data, time, location, room, mapUrl, doorCode, title, name, createdBy: lockedUserName || data.createdBy || name });
    };

    return (
        <ModalLayout
            title={isEdit ? '확정 합주 수정' : '합주 일정 확정'}
            description={isEdit ? '합주 일정과 합주실·방 번호·시간 정보를 수정합니다.' : '날짜, 시간, 합주실과 방 번호를 입력해 일정을 확정합니다.'}
            onClose={onClose}
            footer={
                <>
                    <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
                    <button onClick={handleSubmit} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>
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
                    <div role="alert" className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start space-x-2.5 text-xs text-amber-900 animate-fade-in">
                        <Icon name="alert-triangle" className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <div className="font-semibold text-amber-900">같은 날짜에 시간이 겹치는 일정이 있습니다</div>
                            {conflicts.map(c => (
                                <div key={c.id} className="text-amber-800">
                                    · {c.title} ({c.time || '시간 미정'} · {c.name})
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div>
                    <label className={STYLES.label} htmlFor="res-title-input">합주 제목</label>
                    <input id="res-title-input" type="text" maxLength={80} className={STYLES.input} placeholder="예: 정기 합주" value={data.title} onChange={e => { setData({ ...data, title: e.target.value }); if (error) setError(''); }} autoFocus />
                </div>

                {(favoriteStudios.length > 0 || recentStudios.length > 0) && (
                    <div className="space-y-1.5">
                        <span className="text-[11px] font-medium text-[#6E6E73]">즐겨찾기 · 최근 합주실 빠른 입력</span>
                        <div className="flex flex-wrap gap-1.5">
                            {favoriteStudios.map(st => (
                                <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => setData(prev => ({
                                        ...prev,
                                        location: st.name,
                                        room: st.room || prev.room,
                                        mapUrl: st.mapUrl || prev.mapUrl
                                    }))}
                                    className="px-2.5 py-1 rounded-full bg-[#F5F5F7] hover:bg-[#6EE7B7]/35 text-[11px] font-medium text-[#1D1D1F] transition-colors"
                                >
                                    ★ {st.name}{st.room ? ` (${st.room})` : ''}
                                </button>
                            ))}
                            {recentStudios.map(st => (
                                <button
                                    key={`recent-${st.name}`}
                                    type="button"
                                    onClick={() => setData(prev => ({
                                        ...prev,
                                        location: st.name,
                                        room: st.room || prev.room,
                                        mapUrl: st.mapUrl || prev.mapUrl
                                    }))}
                                    className="px-2.5 py-1 rounded-full bg-white border border-black/[0.08] hover:border-[#047857]/40 text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                                >
                                    최근 · {st.name}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* 카카오맵 합주실 검색 */}
                <div className="p-3 rounded-2xl bg-[#F5F5F7] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#1D1D1F] inline-flex items-center space-x-1">
                            <Icon name="search" className="w-3.5 h-3.5 text-[#047857]" />
                            <span>합주실 검색 (카카오맵)</span>
                        </span>
                        <button
                            type="button"
                            onClick={handleNearbyStudioSearch}
                            disabled={isLocatingNearby || isSearchingStudio}
                            className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-white text-[11px] font-medium text-[#047857] hover:bg-[#6EE7B7]/25 transition-colors disabled:opacity-50"
                        >
                            <Icon name="navigation" className="w-3 h-3" />
                            <span>{isLocatingNearby ? '위치 확인 중' : '내 주변'}</span>
                        </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <input
                            type="text"
                            maxLength={60}
                            className={`${STYLES.input} bg-white py-2 text-xs min-h-[38px]`}
                            placeholder="예: 홍대 드림합주실, 합정 합주실"
                            value={studioQuery}
                            onChange={e => { setStudioQuery(e.target.value); if (studioSearchMsg) setStudioSearchMsg(''); }}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSearchStudio(); } }}
                        />
                        <button
                            type="button"
                            onClick={handleSearchStudio}
                            disabled={isSearchingStudio}
                            className="px-3.5 py-2 rounded-xl bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-xs font-semibold shrink-0 min-h-[38px] disabled:opacity-50"
                        >
                            {isSearchingStudio ? '검색중' : '검색'}
                        </button>
                    </div>
                    {studioSearchMsg && <p className="text-[11px] text-[#6E6E73]">{studioSearchMsg}</p>}
                    {studioResults.length > 0 && (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                            {studioResults.map(item => {
                                const addr = item.roadAddress || item.address;
                                const distLabel = helpers.formatDistance(item.distance);
                                return (
                                    <div key={item.id} className="px-3 py-2 rounded-xl bg-white hover:bg-[#6EE7B7]/15 transition-colors">
                                        <div className="flex items-center justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setData(prev => ({
                                                        ...prev,
                                                        location: item.name,
                                                        mapUrl: item.mapUrl || prev.mapUrl
                                                    }));
                                                    setStudioResults([]);
                                                    setStudioQuery('');
                                                    setStudioSearchMsg('');
                                                }}
                                                className="min-w-0 flex-1 text-left"
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-xs font-semibold text-[#1D1D1F] truncate">{item.name}</span>
                                                    {distLabel && <span className="text-[10px] font-semibold text-[#047857] shrink-0">{distLabel}</span>}
                                                </div>
                                                {addr && <div className="text-[10px] text-[#86868B] truncate">{addr}</div>}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setData(prev => ({
                                                        ...prev,
                                                        location: item.name,
                                                        mapUrl: item.mapUrl || prev.mapUrl
                                                    }));
                                                    setStudioResults([]);
                                                    setStudioQuery('');
                                                    setStudioSearchMsg('');
                                                }}
                                                className="px-2 py-1 rounded-lg bg-[#6EE7B7]/40 hover:bg-[#6EE7B7] text-[10px] font-semibold text-[#052E1E] shrink-0"
                                            >
                                                선택
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2 mt-1.5 pt-1.5 border-t border-black/[0.04] text-[10px] text-[#6E6E73]">
                                            {item.phone && (
                                                <a href={`tel:${item.phone}`} className="inline-flex items-center gap-0.5 hover:text-[#1D1D1F]">
                                                    <Icon name="phone" className="w-3 h-3" />
                                                    <span>{item.phone}</span>
                                                </a>
                                            )}
                                            {addr && (
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await helpers.copyText(addr);
                                                        setCopiedStudioId(item.id);
                                                        setTimeout(() => setCopiedStudioId(prev => (prev === item.id ? null : prev)), 1500);
                                                    }}
                                                    className="inline-flex items-center gap-0.5 hover:text-[#1D1D1F]"
                                                >
                                                    <Icon name={copiedStudioId === item.id ? 'check' : 'copy'} className="w-3 h-3" />
                                                    <span>{copiedStudioId === item.id ? '복사됨' : '주소 복사'}</span>
                                                </button>
                                            )}
                                            {item.mapUrl && (
                                                <a href={item.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[#047857] hover:underline ml-auto">
                                                    <Icon name="external-link" className="w-3 h-3" />
                                                    <span>지도</span>
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-7">
                        <label className={STYLES.label} htmlFor="res-location-input">합주실 이름 (선택)</label>
                        <input id="res-location-input" type="text" maxLength={60} className={STYLES.input} placeholder="예: 홍대 드림합주실" value={data.location || ''} onChange={e => setData({ ...data, location: e.target.value })} />
                    </div>
                    <div className="sm:col-span-5">
                        <label className={STYLES.label} htmlFor="res-room-input">방 번호 / 룸명 (선택)</label>
                        <input id="res-room-input" type="text" maxLength={30} className={STYLES.input} placeholder="예: B동 3번방" value={data.room || ''} onChange={e => setData({ ...data, room: e.target.value })} />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className={STYLES.label} htmlFor="res-door-input">출입문 / 방 비번 메모 (선택)</label>
                        <input id="res-door-input" type="text" maxLength={30} className={STYLES.input} placeholder="예: 현관 1234*" value={data.doorCode || ''} onChange={e => setData({ ...data, doorCode: e.target.value })} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="res-map-input">지도 링크 (선택)</label>
                        <input id="res-map-input" type="url" className={STYLES.input} placeholder="https://map.naver.com/..." value={data.mapUrl || ''} onChange={e => setData({ ...data, mapUrl: e.target.value })} />
                    </div>
                </div>

                <div>
                    <label className={STYLES.label} htmlFor="res-name-input">확정자 (로그인 계정)</label>
                    <input
                        id="res-name-input"
                        type="text"
                        maxLength={30}
                        readOnly={Boolean(lockedUserName)}
                        className={`${STYLES.input} ${lockedUserName ? 'opacity-70 cursor-not-allowed' : ''}`}
                        placeholder="예: 김뮤직"
                        value={lockedUserName || data.name}
                        onChange={e => { if (!lockedUserName) { setData({ ...data, name: e.target.value }); if (error) setError(''); } }}
                        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }}
                    />
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF3B30] ml-1">{error}</p>}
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
                <button onClick={() => { stopPreview(); onClose(); }} className="flex-1 py-3 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
                <button onClick={handleSubmit} className={`flex-[2] py-3 ${STYLES.buttonAccent}`}>곡 등록하기</button>
            </>
        }>
            <div className="space-y-4">
                <div className="flex p-1 rounded-full bg-[#F5F5F7]">
                    <button
                        type="button"
                        onClick={() => { setMode('search'); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'search' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                    >
                        음악 검색으로 등록
                    </button>
                    <button
                        type="button"
                        onClick={() => { setMode('manual'); stopPreview(); setError(''); }}
                        className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${mode === 'manual' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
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
                                <span className="text-xs text-[#86868B]">추천 검색:</span>
                                {['데이식스', '잔나비', '실리카겔', '검정치마'].map(kw => (
                                    <button
                                        key={kw}
                                        type="button"
                                        onClick={() => { setQuery(kw); runSearch(kw); }}
                                        className="px-2.5 py-1 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                                    >
                                        {kw}
                                    </button>
                                ))}
                            </div>
                        )}

                        {searchError && <p className="text-xs text-[#FF3B30]">{searchError}</p>}

                        {selectedTrack && (
                            <div className="p-3 rounded-2xl bg-[#6EE7B7]/28 border border-[#10B981]/35 flex items-center justify-between gap-3">
                                <div className="flex items-center space-x-3 min-w-0">
                                    {security.sanitizeHttpsUrl(selectedTrack.artworkUrl) ? (
                                        <img src={security.sanitizeHttpsUrl(selectedTrack.artworkUrl)} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                                    ) : (
                                        <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shrink-0"><Icon name="music" className="w-5 h-5 text-[#6E6E73]" /></div>
                                    )}
                                    <div className="min-w-0">
                                        <div className="text-xs text-[#047857] font-semibold">선택된 곡</div>
                                        <div className="text-sm font-semibold text-[#1D1D1F] truncate">{selectedTrack.title}</div>
                                        <div className="text-xs text-[#6E6E73] truncate">{selectedTrack.artist}</div>
                                    </div>
                                </div>
                                <button type="button" onClick={() => setSelectedTrack(null)} className="p-1.5 text-[#6E6E73] hover:text-[#1D1D1F]" aria-label="선택 해제">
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
                                            className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 cursor-pointer transition-all ${
                                                isChosen ? 'bg-[#6EE7B7]/25 border-[#10B981]/50' : 'bg-[#F5F5F7] border-transparent hover:bg-[#EBEBF0]'
                                            }`}
                                        >
                                            <div className="flex items-center space-x-3 min-w-0">
                                                {security.sanitizeHttpsUrl(item.artworkUrl) ? (
                                                    <img src={security.sanitizeHttpsUrl(item.artworkUrl)} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
                                                ) : (
                                                    <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0"><Icon name="music" className="w-4 h-4 text-[#86868B]" /></div>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="text-sm font-semibold text-[#1D1D1F] truncate">{item.title}</div>
                                                    <div className="text-xs text-[#6E6E73] truncate">{item.artist}</div>
                                                </div>
                                            </div>
                                            <div className="flex items-center space-x-1.5 shrink-0">
                                                {item.previewUrl && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); toggleResultPreview(item); }}
                                                        aria-label={isPreviewing ? '미리듣기 중지' : '미리듣기'}
                                                        className={`p-2 rounded-full transition-colors ${isPreviewing ? 'bg-[#6EE7B7] text-[#052E1E]' : 'bg-white text-[#1D1D1F] hover:bg-[#E8E8ED]'}`}
                                                    >
                                                        <Icon name={isPreviewing ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${isDuplicate ? 'bg-amber-100 text-amber-800' : isChosen ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'bg-white text-[#6E6E73]'}`}>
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/[0.06]">
                    <div>
                        <label className={STYLES.label} htmlFor="song-recommender">추천한 사람</label>
                        <input id="song-recommender" type="text" readOnly className={`${STYLES.input} opacity-70 cursor-not-allowed`} value={currentUserName || ''} />
                    </div>
                    <div>
                        <label className={STYLES.label} htmlFor="song-memo">추천 한마디 (선택)</label>
                        <input id="song-memo" type="text" maxLength={200} className={STYLES.input} placeholder="예: 다음 합주 오프닝으로 추천!" value={memo} onChange={e => setMemo(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSubmit(); } }} />
                    </div>
                </div>
                {error && <p role="alert" className="text-xs font-normal text-[#FF3B30] ml-0.5">{error}</p>}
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
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6EE7B7]/35 text-[#047857] flex items-center justify-center">
                        <Icon name="check-circle-2" className="w-6 h-6" />
                    </div>
                    <h4 className="text-base font-semibold text-[#1D1D1F]">소중한 의견 감사합니다!</h4>
                    <p className="text-xs sm:text-sm text-[#6E6E73] leading-relaxed">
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
                    <button onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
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
                                    className={`px-3 py-2 rounded-full text-xs font-medium transition-all ${
                                        active
                                            ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold'
                                            : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#E8E8ED]'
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
                        <label htmlFor="feedback-content-input" className="text-xs font-medium text-[#6E6E73] ml-0.5">의견 내용</label>
                        <span className="text-[11px] text-[#86868B] tabular-nums">{content.length} / 500</span>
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
                                        className={`flex-1 py-2.5 rounded-xl text-xs font-medium transition-all ${
                                            active
                                                ? 'bg-[#6EE7B7]/40 text-[#052E1E] font-semibold'
                                                : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                                        }`}
                                    >
                                        {m.emoji} {m.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {error && <p role="alert" className="text-xs font-medium text-[#FF3B30] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

const AVATAR_PRESETS = [
    { id: 'rock', label: '록/밴드', emoji: '🎸', from: '#10B981', to: '#047857' },
    { id: 'drum', label: '드럼/리듬', emoji: '🥁', from: '#6366F1', to: '#4338CA' },
    { id: 'keys', label: '건반/재즈', emoji: '🎹', from: '#0EA5E9', to: '#0369A1' },
    { id: 'vocal', label: '어쿠스틱', emoji: '🎤', from: '#EC4899', to: '#BE185D' },
    { id: 'fire', label: '들불/인디', emoji: '🔥', from: '#F59E0B', to: '#D97706' },
    { id: 'night', label: '나이트합주', emoji: '🌙', from: '#1D1D1F', to: '#3F3F46' }
];

const buildPresetAvatarDataUrl = (preset) => {
    try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';
        const grad = ctx.createLinearGradient(0, 0, 160, 160);
        grad.addColorStop(0, preset.from);
        grad.addColorStop(1, preset.to);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 160, 160);
        ctx.font = '72px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(preset.emoji, 80, 86);
        return canvas.toDataURL('image/png');
    } catch {
        return '';
    }
};

export const ServerProfileModal = ({ server, onSave, onClose }) => {
    const [name, setName] = useState(server?.name || '');
    const [avatarUrl, setAvatarUrl] = useState(server?.avatarUrl || '');
    const [urlDraft, setUrlDraft] = useState(() => (server?.avatarUrl && !server.avatarUrl.startsWith('data:') ? server.avatarUrl : ''));
    const [isUploading, setIsUploading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState('');
    const fileInputRef = useRef(null);

    const previewServer = useMemo(() => ({
        ...server,
        name: name.trim() || server?.name || '밴드 서버',
        avatarUrl
    }), [server, name, avatarUrl]);

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setIsUploading(true);
        setError('');
        try {
            const compressed = await helpers.compressImageFile(file, 240, 0.82);
            const clean = security.sanitizeAvatarUrl(compressed);
            if (!clean) {
                setError('이미지 용량이 너무 크거나 지원하지 않는 형식입니다.');
                return;
            }
            setAvatarUrl(clean);
            setUrlDraft('');
        } catch (err) {
            setError(err?.message || '이미지를 불러오지 못했습니다.');
        } finally {
            setIsUploading(false);
        }
    };

    const handleApplyUrl = () => {
        const clean = security.sanitizeHttpsUrl(urlDraft);
        if (!clean) {
            setError('https:// 로 시작하는 올바른 이미지 주소를 입력해 주세요.');
            return;
        }
        setError('');
        setAvatarUrl(clean);
    };

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        const cleanName = security.clampText(name.trim(), 40);
        if (!cleanName) {
            setError('서버 이름을 입력해 주세요.');
            return;
        }
        setIsSaving(true);
        setError('');
        try {
            const res = await onSave({
                name: cleanName,
                avatarUrl: security.sanitizeAvatarUrl(avatarUrl),
                description: ''
            });
            if (res && res.error) {
                setError(res.error);
                return;
            }
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <ModalLayout
            title="서버 프로필 설정"
            description="서버 목록과 상단 프로필에 표시될 사진과 이름을 설정합니다."
            onClose={onClose}
            footer={
                <>
                    <button type="button" onClick={onClose} className="flex-1 py-3.5 text-sm font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors">취소</button>
                    <button type="button" onClick={handleSubmit} disabled={isSaving || isUploading} className={`flex-[2] py-3.5 ${STYLES.buttonAccent}`}>
                        {isSaving ? '저장 중...' : '저장하기'}
                    </button>
                </>
            }
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#F5F5F7]">
                    <ServerAvatar server={previewServer} size="lg" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleFileChange}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading}
                                className="px-3 py-1.5 rounded-xl bg-[#1D1D1F] text-white text-xs font-medium hover:bg-[#333336] transition-colors inline-flex items-center space-x-1.5"
                            >
                                <Icon name="image" className="w-3.5 h-3.5" />
                                <span>{isUploading ? '처리 중...' : '사진 업로드'}</span>
                            </button>
                            {avatarUrl && (
                                <button
                                    type="button"
                                    onClick={() => { setAvatarUrl(''); setUrlDraft(''); }}
                                    className="px-2.5 py-1.5 rounded-xl bg-white text-[#6E6E73] hover:text-[#FF3B30] text-xs font-medium transition-colors"
                                >
                                    사진 제거
                                </button>
                            )}
                        </div>
                        <p className="text-[11px] text-[#86868B]">정사각형으로 자동 맞춤·압축됩니다.</p>
                    </div>
                </div>

                <div>
                    <span className={STYLES.label}>기본 아이콘 프리셋</span>
                    <div className="grid grid-cols-6 gap-2">
                        {AVATAR_PRESETS.map(p => (
                            <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                    const dataUrl = buildPresetAvatarDataUrl(p);
                                    if (dataUrl) {
                                        setAvatarUrl(dataUrl);
                                        setUrlDraft('');
                                        setError('');
                                    }
                                }}
                                title={p.label}
                                aria-label={`${p.label} 아이콘 선택`}
                                className="h-11 rounded-xl flex items-center justify-center text-lg shadow-sm hover:scale-105 active:scale-95 transition-transform border border-black/[0.06]"
                                style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
                            >
                                <span>{p.emoji}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <label htmlFor="server-avatar-url-input" className={STYLES.label}>이미지 URL 직접 입력 (선택)</label>
                    <div className="flex gap-2">
                        <input
                            id="server-avatar-url-input"
                            type="url"
                            className={`${STYLES.input} py-2.5 text-xs`}
                            placeholder="https://example.com/band-photo.jpg"
                            value={urlDraft}
                            onChange={e => setUrlDraft(e.target.value)}
                        />
                        <button
                            type="button"
                            onClick={handleApplyUrl}
                            className="px-3.5 py-2 rounded-xl bg-[#E8E8ED] hover:bg-[#DCDCE2] text-xs font-medium text-[#1D1D1F] shrink-0"
                        >
                            적용
                        </button>
                    </div>
                </div>

                <div>
                    <label htmlFor="server-profile-name" className={STYLES.label}>서버 이름</label>
                    <input
                        id="server-profile-name"
                        type="text"
                        maxLength={40}
                        className={STYLES.input}
                        placeholder="서버 이름을 입력하세요"
                        value={name}
                        onChange={e => { setName(e.target.value); if (error) setError(''); }}
                    />
                </div>

                {error && <p role="alert" className="text-xs font-medium text-[#FF3B30] ml-0.5">{error}</p>}
            </form>
        </ModalLayout>
    );
};

export const ServerShareModal = ({ server, currentView = 'home', onClose, onCopied }) => {
    const [scope, setScope] = useState(currentView && currentView !== 'home' ? 'current' : 'home');
    const [copiedType, setCopiedType] = useState(null);

    const targetView = scope === 'current' && currentView ? currentView : 'home';
    const shareUrl = typeof window !== 'undefined'
        ? `${window.location.origin}${helpers.buildServerPath(server, targetView)}`
        : '';

    const isLocked = Boolean(server?.isLocked || server?.passcodeHash);
    const inviteText = [
        `[${server?.name || 'SYNC ON'}] 밴드 공간에 초대합니다!`,
        isLocked ? '· 입장 비밀번호가 설정된 서버입니다.' : '',
        `· 바로가기: ${shareUrl}`
    ].filter(Boolean).join('\n');

    const handleCopy = async (text, type) => {
        const ok = await helpers.copyText(text);
        if (ok) {
            setCopiedType(type);
            setTimeout(() => setCopiedType(null), 1800);
        }
        if (onCopied) onCopied(ok, type);
    };

    const handleNativeShare = async () => {
        if (!navigator.share) return;
        try {
            await navigator.share({
                title: `${server?.name || 'SYNC ON'} · 밴드 아지트`,
                text: `${server?.name} 합주 공간에 참여하세요.`,
                url: shareUrl
            });
        } catch {}
    };

    return (
        <ModalLayout
            title="서버 링크 공유"
            description="링크를 복사해 팀원들에게 공유하면 바로 입장할 수 있습니다."
            onClose={onClose}
            footer={
                <button type="button" onClick={onClose} className={`w-full py-3.5 ${STYLES.buttonPrimary}`}>닫기</button>
            }
        >
            <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[#F5F5F7] flex items-center gap-3.5">
                    <ServerAvatar server={server} size="md" />
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                            <span className="text-base font-semibold text-[#1D1D1F] truncate">{server?.name}</span>
                            {isLocked && <Icon name="lock" className="w-3.5 h-3.5 text-[#86868B] shrink-0" />}
                        </div>
                        <p className="text-xs text-[#6E6E73] truncate mt-0.5">
                            {`초대 코드 #${server?.code || ''}`}
                        </p>
                    </div>
                </div>

                {currentView && currentView !== 'home' && (
                    <div className="flex p-1 rounded-full bg-[#F5F5F7]">
                        <button
                            type="button"
                            onClick={() => setScope('home')}
                            className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${scope === 'home' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73]'}`}
                        >
                            서버 홈 링크
                        </button>
                        <button
                            type="button"
                            onClick={() => setScope('current')}
                            className={`flex-1 py-2 rounded-full text-xs font-medium transition-all ${scope === 'current' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73]'}`}
                        >
                            현재 메뉴 바로가기
                        </button>
                    </div>
                )}

                <div>
                    <label htmlFor="share-server-url-box" className={STYLES.label}>초대 URL</label>
                    <div className="flex items-center gap-2">
                        <input
                            id="share-server-url-box"
                            type="text"
                            readOnly
                            value={shareUrl}
                            onFocus={e => e.target.select()}
                            className={`${STYLES.input} font-mono text-xs bg-[#F5F5F7]`}
                        />
                        <button
                            type="button"
                            onClick={() => handleCopy(shareUrl, 'url')}
                            className={`px-4 py-3 rounded-xl text-xs font-semibold shrink-0 min-h-[44px] inline-flex items-center space-x-1.5 transition-all ${
                                copiedType === 'url'
                                    ? 'bg-[#052E1E] text-[#6EE7B7] animate-copy-pop'
                                    : 'bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E]'
                            }`}
                        >
                            <Icon name={copiedType === 'url' ? 'check' : 'copy'} className="w-3.5 h-3.5" />
                            <span>{copiedType === 'url' ? '복사됨' : '복사'}</span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                        type="button"
                        onClick={() => handleCopy(inviteText, 'invite')}
                        className={`py-3 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center space-x-1.5 transition-all ${
                            copiedType === 'invite'
                                ? 'bg-[#052E1E] text-[#6EE7B7] animate-copy-pop'
                                : 'bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F]'
                        }`}
                    >
                        <Icon name={copiedType === 'invite' ? 'check' : 'message-square-plus'} className="w-4 h-4" />
                        <span>{copiedType === 'invite' ? '초대 문구 복사 완료' : '단톡방 초대 문구 복사'}</span>
                    </button>

                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                        <button
                            type="button"
                            onClick={handleNativeShare}
                            className="py-3 px-4 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] text-xs font-semibold inline-flex items-center justify-center space-x-1.5 transition-colors"
                        >
                            <Icon name="share-2" className="w-4 h-4" />
                            <span>다른 앱으로 공유</span>
                        </button>
                    )}
                </div>
            </div>
        </ModalLayout>
    );
};
