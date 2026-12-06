import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from './Icon.jsx';
import { ModalLayout } from './Common.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

const STUDIO_REGIONS = ['홍대 합정', '신촌', '강남', '사당', '건대 성수', '이수', '혜화'];

export const StudioFinderModal = ({
    favoriteStudios = [],
    onSaveFavorites,
    onSelectStudioForReservation,
    onClose
}) => {
    const [regionQuery, setRegionQuery] = useState('홍대 합정');
    const [naverResults, setNaverResults] = useState([]);
    const [isSearchingNaver, setIsSearchingNaver] = useState(false);
    const [isLocatingNearby, setIsLocatingNearby] = useState(false);
    const [naverMsg, setNaverMsg] = useState('');
    const [copiedId, setCopiedId] = useState(null);
    const [showAddForm, setShowAddForm] = useState(false);
    const [form, setForm] = useState({ name: '', room: '', hourlyRate: '20000', mapUrl: '' });
    const [error, setError] = useState('');

    const q = (regionQuery || '').trim() || '홍대';
    const searchKeyword = q.includes('합주실') ? q : `${q} 합주실`;

    const runSearch = async (keyword, coords = null) => {
        setIsSearchingNaver(true);
        setNaverMsg('');
        try {
            const res = await helpers.searchStudiosNaver(keyword, coords);
            setNaverResults(res.results || []);
            if (!res.configured) {
                setNaverMsg('지도 검색 API 키 설정 전입니다. 아래 카카오맵/네이버지도 버튼으로 바로 찾을 수 있어요.');
            } else if (res.error) {
                setNaverMsg(res.error);
            } else if ((res.results || []).length === 0) {
                setNaverMsg('검색 결과가 없습니다.');
            }
        } finally {
            setIsSearchingNaver(false);
        }
    };

    const handleNaverSearch = () => runSearch(searchKeyword);

    const handleNearbySearch = () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setNaverMsg('이 브라우저에서는 위치 정보를 사용할 수 없습니다.');
            return;
        }
        setIsLocatingNearby(true);
        setNaverMsg('');
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                setIsLocatingNearby(false);
                await runSearch('합주실', { x: pos.coords.longitude, y: pos.coords.latitude });
            },
            () => {
                setIsLocatingNearby(false);
                setNaverMsg('위치 권한을 허용하면 내 주변 합주실을 거리순으로 찾을 수 있어요.');
            },
            { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
        );
    };

    useEffect(() => {
        const trimmed = (regionQuery || '').trim();
        if (trimmed.length < 2) return;
        const kw = trimmed.includes('합주실') ? trimmed : `${trimmed} 합주실`;
        let cancelled = false;
        const timer = setTimeout(async () => {
            setIsSearchingNaver(true);
            setNaverMsg('');
            try {
                const res = await helpers.searchStudiosNaver(kw);
                if (cancelled) return;
                setNaverResults(res.results || []);
                if (!res.configured) {
                    setNaverMsg('지도 검색 API 키 설정 전입니다. 아래 카카오맵/네이버지도 버튼으로 바로 찾을 수 있어요.');
                } else if (res.error) {
                    setNaverMsg(res.error);
                } else if ((res.results || []).length === 0) {
                    setNaverMsg('검색 결과가 없습니다.');
                }
            } finally {
                if (!cancelled) setIsSearchingNaver(false);
            }
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [regionQuery]);

    const naverUrl = `https://map.naver.com/p/search/${encodeURIComponent(searchKeyword)}`;
    const kakaoUrl = `https://map.kakao.com/?q=${encodeURIComponent(searchKeyword)}`;
    const spaceCloudUrl = `https://www.spacecloud.kr/search?q=${encodeURIComponent(searchKeyword)}`;

    const handleAddFavorite = (e) => {
        if (e) e.preventDefault();
        const name = security.clampText(form.name.trim(), 50);
        if (!name) {
            setError('합주실 이름을 입력해 주세요.');
            return;
        }
        const newStudio = {
            id: helpers.generateId(),
            name,
            room: security.clampText(form.room.trim(), 30),
            hourlyRate: Math.max(0, parseInt(String(form.hourlyRate).replace(/[^\d]/g, ''), 10) || 0),
            mapUrl: security.sanitizeHttpsUrl(form.mapUrl.trim())
        };
        if (onSaveFavorites) {
            onSaveFavorites([newStudio, ...favoriteStudios].slice(0, 20));
        }
        setForm({ name: '', room: '', hourlyRate: '20000', mapUrl: '' });
        setError('');
        setShowAddForm(false);
    };

    const handleRemoveFavorite = (id) => {
        if (onSaveFavorites) {
            onSaveFavorites(favoriteStudios.filter(s => String(s.id) !== String(id)));
        }
    };

    return (
        <ModalLayout
            title="합주실 찾기 · 즐겨찾기"
            description="지역별 합주실을 지도에서 바로 찾거나, 자주 가는 합주실을 저장해 일정에 바로 적용하세요."
            onClose={onClose}
            footer={<button type="button" onClick={onClose} className={`w-full py-3.5 ${STYLES.buttonPrimary}`}>닫기</button>}
        >
            <div className="space-y-5">
                {/* 1. 지역별 지도 바로 검색 + 카카오맵 앱 내 검색 */}
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <label htmlFor="studio-region-input" className={`${STYLES.label} mb-0`}>지역 / 합주실 이름으로 검색</label>
                        <button
                            type="button"
                            onClick={handleNearbySearch}
                            disabled={isLocatingNearby || isSearchingNaver}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-[#F5F5F7] hover:bg-[#6EE7B7]/30 text-[11px] font-semibold text-[#047857] transition-colors disabled:opacity-50"
                        >
                            <Icon name="navigation" className="w-3 h-3" />
                            <span>{isLocatingNearby ? '위치 확인 중' : '내 주변'}</span>
                        </button>
                    </div>
                    <div className="flex gap-2">
                        <input
                            id="studio-region-input"
                            type="text"
                            maxLength={40}
                            className={STYLES.input}
                            placeholder="예: 홍대입구, 사당역, 합정 합주실"
                            value={regionQuery}
                            onChange={e => setRegionQuery(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleNaverSearch(); } }}
                        />
                        <button
                            type="button"
                            onClick={handleNaverSearch}
                            disabled={isSearchingNaver}
                            className={`${STYLES.buttonAccent} px-4 shrink-0`}
                        >
                            {isSearchingNaver ? '검색중' : '검색'}
                        </button>
                    </div>
                    {naverMsg && <p className="text-[11px] text-[#6E6E73]">{naverMsg}</p>}
                    {naverResults.length > 0 && (
                        <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                            {naverResults.map(item => {
                                const addr = item.roadAddress || item.address;
                                const distLabel = helpers.formatDistance(item.distance);
                                return (
                                    <div key={item.id} className="p-2.5 rounded-xl bg-[#F5F5F7] space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-xs font-semibold text-[#1D1D1F] truncate">{item.name}</span>
                                                    {distLabel && <span className="text-[10px] font-semibold text-[#047857] shrink-0">{distLabel}</span>}
                                                </div>
                                                {addr && <div className="text-[10px] text-[#86868B] truncate">{addr}</div>}
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {onSelectStudioForReservation && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            onClose();
                                                            onSelectStudioForReservation({ name: item.name, room: '', mapUrl: item.mapUrl });
                                                        }}
                                                        className="px-2 py-1 rounded-lg bg-[#6EE7B7] text-[#052E1E] text-[10px] font-semibold"
                                                    >
                                                        일정 잡기
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (onSaveFavorites && !favoriteStudios.some(s => s.name === item.name)) {
                                                            onSaveFavorites([{ id: helpers.generateId(), name: item.name, room: '', hourlyRate: 0, mapUrl: item.mapUrl }, ...favoriteStudios].slice(0, 20));
                                                        }
                                                    }}
                                                    className="px-2 py-1 rounded-lg bg-white text-[10px] font-medium text-[#6E6E73] hover:text-[#1D1D1F]"
                                                >
                                                    ★ 저장
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2.5 pt-1 border-t border-black/[0.05] text-[10px] text-[#6E6E73]">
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
                                                        setCopiedId(item.id);
                                                        setTimeout(() => setCopiedId(prev => (prev === item.id ? null : prev)), 1500);
                                                    }}
                                                    className="inline-flex items-center gap-0.5 hover:text-[#1D1D1F]"
                                                >
                                                    <Icon name={copiedId === item.id ? 'check' : 'copy'} className="w-3 h-3" />
                                                    <span>{copiedId === item.id ? '복사됨' : '주소 복사'}</span>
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
                    <div className="flex flex-wrap gap-1.5">
                        {STUDIO_REGIONS.map(r => (
                            <button
                                key={r}
                                type="button"
                                onClick={() => setRegionQuery(r)}
                                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                                    regionQuery === r
                                        ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold'
                                        : 'bg-[#F5F5F7] text-[#6E6E73] hover:text-[#1D1D1F]'
                                }`}
                            >
                                {r}
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                        <a
                            href={naverUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-2.5 px-2 rounded-xl bg-[#03C75A]/12 hover:bg-[#03C75A]/20 text-[#028A3E] text-xs font-semibold flex items-center justify-center space-x-1 no-underline transition-colors"
                        >
                            <Icon name="map" className="w-3.5 h-3.5" />
                            <span>네이버지도</span>
                        </a>
                        <a
                            href={kakaoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-2.5 px-2 rounded-xl bg-[#FEE500]/35 hover:bg-[#FEE500]/55 text-[#3C1E1E] text-xs font-semibold flex items-center justify-center space-x-1 no-underline transition-colors"
                        >
                            <Icon name="navigation" className="w-3.5 h-3.5" />
                            <span>카카오맵</span>
                        </a>
                        <a
                            href={spaceCloudUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-2.5 px-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center justify-center space-x-1 no-underline transition-colors"
                        >
                            <Icon name="building-2" className="w-3.5 h-3.5" />
                            <span>스페이스</span>
                        </a>
                    </div>
                </div>

                {/* 2. 우리 밴드 즐겨찾기 합주실 */}
                <div className="pt-3 border-t border-black/[0.06] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-1.5">
                            <Icon name="star" className="w-4 h-4 text-amber-500" />
                            <span className="text-xs font-semibold text-[#1D1D1F]">우리 밴드 즐겨찾기 ({favoriteStudios.length})</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowAddForm(p => !p)}
                            className="px-2.5 py-1 rounded-full bg-[#6EE7B7]/35 hover:bg-[#6EE7B7] text-[#052E1E] text-xs font-semibold transition-colors"
                        >
                            {showAddForm ? '닫기' : '+ 합주실 추가'}
                        </button>
                    </div>

                    {showAddForm && (
                        <form onSubmit={handleAddFavorite} className="p-3.5 rounded-2xl bg-[#F5F5F7] space-y-2.5 animate-fade-in">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    maxLength={50}
                                    className={`${STYLES.input} bg-white py-2 text-xs min-h-[38px]`}
                                    placeholder="합주실 이름 (예: 홍대 A합주실)"
                                    value={form.name}
                                    onChange={e => { setForm(p => ({ ...p, name: e.target.value })); if (error) setError(''); }}
                                />
                                <input
                                    type="text"
                                    maxLength={30}
                                    className={`${STYLES.input} bg-white py-2 text-xs min-h-[38px]`}
                                    placeholder="자주 쓰는 방 (예: 3번방)"
                                    value={form.room}
                                    onChange={e => setForm(p => ({ ...p, room: e.target.value }))}
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                    type="number"
                                    min="0"
                                    step="1000"
                                    className={`${STYLES.input} bg-white py-2 text-xs min-h-[38px]`}
                                    placeholder="시간당 요금 (원)"
                                    value={form.hourlyRate}
                                    onChange={e => setForm(p => ({ ...p, hourlyRate: e.target.value }))}
                                />
                                <input
                                    type="url"
                                    className={`${STYLES.input} bg-white py-2 text-xs min-h-[38px]`}
                                    placeholder="지도 링크 (https://..., 선택)"
                                    value={form.mapUrl}
                                    onChange={e => setForm(p => ({ ...p, mapUrl: e.target.value }))}
                                />
                            </div>
                            {error && <p className="text-[11px] text-[#FF3B30]">{error}</p>}
                            <button type="submit" className={`w-full py-2 min-h-[38px] text-xs ${STYLES.buttonAccent}`}>
                                즐겨찾기에 저장
                            </button>
                        </form>
                    )}

                    {favoriteStudios.length === 0 ? (
                        <p className="text-xs text-[#86868B] py-4 text-center bg-[#F5F5F7] rounded-2xl">
                            자주 가는 합주실을 저장해 두면 일정 확정 시 1초 만에 입력할 수 있어요.
                        </p>
                    ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-0.5">
                            {favoriteStudios.map(st => (
                                <div key={st.id} className="p-3 rounded-2xl bg-[#F5F5F7] flex items-center justify-between gap-2.5">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-sm font-semibold text-[#1D1D1F] truncate">{st.name}</span>
                                            {st.room && (
                                                <span className="px-1.5 py-0.5 rounded-md bg-white text-[10px] font-semibold text-[#047857] shrink-0">
                                                    {st.room}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-[11px] text-[#6E6E73] mt-0.5 tabular-nums flex items-center gap-2">
                                            {st.hourlyRate > 0 && <span>시간당 {st.hourlyRate.toLocaleString()}원</span>}
                                            {st.mapUrl && (
                                                <a
                                                    href={st.mapUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[#047857] hover:underline"
                                                >
                                                    지도 보기
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {onSelectStudioForReservation && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onClose();
                                                    onSelectStudioForReservation(st);
                                                }}
                                                className="px-2.5 py-1.5 rounded-lg bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] text-[11px] font-semibold"
                                            >
                                                일정 잡기
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveFavorite(st.id)}
                                            aria-label="즐겨찾기 삭제"
                                            className="p-1.5 rounded-lg text-[#86868B] hover:text-[#FF3B30]"
                                        >
                                            <Icon name="trash-2" className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </ModalLayout>
    );
};

export const SettlementModal = ({
    reservation,
    members = [],
    favoriteStudios = [],
    defaultAccount = null,
    currentUserName = '',
    onSaveSettlement,
    onSaveDefaultAccount,
    onClose,
    addToast
}) => {
    const existing = reservation?.settlement || null;
    const parsedRange = helpers.parseTimeRangeMinutes(reservation?.time || '');
    const defaultHours = parsedRange ? Math.max(0.5, Number(((parsedRange[1] - parsedRange[0]) / 60).toFixed(1))) : 2;
    const matchedStudio = useMemo(() => {
        const loc = (reservation?.location || '').trim().toLowerCase();
        if (!loc) return null;
        return (favoriteStudios || []).find(st => {
            const name = (st.name || '').trim().toLowerCase();
            return Number(st.hourlyRate) > 0 && name && (loc === name || loc.includes(name) || name.includes(loc));
        }) || null;
    }, [reservation?.location, favoriteStudios]);

    const [mode, setMode] = useState(existing?.mode || 'hourly'); // 'hourly' | 'total'
    const [hourlyRate, setHourlyRate] = useState(String(existing?.hourlyRate ?? matchedStudio?.hourlyRate ?? 20000));
    const [hours, setHours] = useState(String(existing?.hours ?? defaultHours));
    const [directTotal, setDirectTotal] = useState(String(existing?.totalAmount ?? Math.round((matchedStudio?.hourlyRate ?? 20000) * defaultHours)));
    const [extraCost, setExtraCost] = useState(String(existing?.extraCost ?? 0));
    const [roundMode, setRoundMode] = useState(existing?.roundMode || 'ceil100'); // 'exact' | 'ceil100'
    const [payer, setPayer] = useState(existing?.payer || defaultAccount?.holder || currentUserName || '');
    const [bank, setBank] = useState(existing?.bank || defaultAccount?.bank || '');
    const [accountNumber, setAccountNumber] = useState(existing?.accountNumber || defaultAccount?.accountNumber || '');
    const [saveAsDefault, setSaveAsDefault] = useState(false);

    const initialParticipants = useMemo(() => {
        if (Array.isArray(existing?.participants) && existing.participants.length > 0) {
            return existing.participants;
        }
        const names = (members || []).map(m => m.name).filter(Boolean);
        if (names.length > 0) return names.map(name => ({ name, paid: name === (existing?.payer || currentUserName) }));
        return currentUserName ? [{ name: currentUserName, paid: true }] : [];
    }, [existing, members, currentUserName]);

    const [participants, setParticipants] = useState(initialParticipants);
    const [customMemberDraft, setCustomMemberDraft] = useState('');

    const totalAmount = useMemo(() => {
        const extra = Math.max(0, Number(extraCost) || 0);
        if (mode === 'hourly') {
            const base = Math.round((Math.max(0, Number(hourlyRate) || 0)) * (Math.max(0, Number(hours) || 0)));
            return base + extra;
        }
        return Math.max(0, Number(directTotal) || 0) + extra;
    }, [mode, hourlyRate, hours, directTotal, extraCost]);

    const perPerson = useMemo(() => {
        const cnt = participants.length;
        if (cnt === 0 || totalAmount <= 0) return 0;
        const raw = totalAmount / cnt;
        if (roundMode === 'ceil100') return Math.ceil(raw / 100) * 100;
        return Math.round(raw);
    }, [totalAmount, participants.length, roundMode]);

    const paidCount = participants.filter(p => p.paid).length;
    const paidPct = participants.length > 0 ? Math.round((paidCount / participants.length) * 100) : 0;

    const toggleMemberInList = (name) => {
        setParticipants(prev => {
            if (prev.some(p => p.name === name)) return prev.filter(p => p.name !== name);
            return [...prev, { name, paid: name === payer }];
        });
    };

    const togglePaid = (name) => {
        setParticipants(prev => prev.map(p => p.name === name ? { ...p, paid: !p.paid } : p));
    };

    const handleAddCustomMember = () => {
        const clean = security.clampText(customMemberDraft.trim(), 24);
        if (!clean) return;
        if (!participants.some(p => p.name === clean)) {
            setParticipants(prev => [...prev, { name: clean, paid: false }]);
        }
        setCustomMemberDraft('');
    };

    const handleCopyAccount = async () => {
        const acc = [bank, accountNumber, payer].filter(Boolean).join(' ');
        if (!acc) return;
        const ok = await helpers.copyText(acc);
        if (addToast) addToast(ok ? '입금 계좌가 복사되었습니다.' : '복사에 실패했습니다.');
    };

    const handleCopyNotice = async () => {
        const unpaidNames = participants.filter(p => !p.paid).map(p => p.name);
        const lines = [
            `[합주 정산] ${reservation?.title || '합주'} (${helpers.formatKoreanDate(reservation?.date)})`,
            reservation?.location ? `· 장소: ${reservation.location}${reservation.room ? ` ${reservation.room}` : ''}` : '',
            `· 총액: ${totalAmount.toLocaleString()}원 (${participants.length}명)`,
            `· 1인당: ${perPerson.toLocaleString()}원`,
            bank || accountNumber ? `· 입금계좌: ${[bank, accountNumber, payer].filter(Boolean).join(' ')}` : '',
            unpaidNames.length > 0 ? `· 미입금: ${unpaidNames.join(', ')}` : '· 전원 입금 완료!'
        ].filter(Boolean).join('\n');
        const ok = await helpers.copyText(lines);
        if (addToast) addToast(ok ? '정산 안내 문구가 복사되었습니다. 단톡방에 붙여넣으세요!' : '복사에 실패했습니다.');
    };

    const handleSave = () => {
        const payload = {
            mode,
            hourlyRate: Math.max(0, Number(hourlyRate) || 0),
            hours: Math.max(0, Number(hours) || 0),
            totalAmount,
            extraCost: Math.max(0, Number(extraCost) || 0),
            roundMode,
            perPerson,
            payer: security.clampText(payer.trim(), 24),
            bank: security.clampText(bank.trim(), 20),
            accountNumber: security.clampText(accountNumber.trim(), 40),
            participants,
            updatedAt: Date.now()
        };
        onSaveSettlement(reservation.id, payload);
        if (saveAsDefault && onSaveDefaultAccount) {
            onSaveDefaultAccount({
                bank: payload.bank,
                accountNumber: payload.accountNumber,
                holder: payload.payer
            });
        }
        onClose();
    };

    return (
        <ModalLayout
            title="합주비용 N빵 정산"
            description={`${reservation?.title || '합주'} · ${helpers.formatKoreanDate(reservation?.date)}${reservation?.room ? ` · ${reservation.room}` : ''}`}
            onClose={onClose}
            footer={
                <>
                    <button type="button" onClick={handleCopyNotice} className="flex-1 py-3.5 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs sm:text-sm font-semibold text-[#1D1D1F] transition-colors">
                        정산 문구 복사
                    </button>
                    <button type="button" onClick={handleSave} className={`flex-[1.5] py-3.5 ${STYLES.buttonAccent}`}>
                        정산 저장하기
                    </button>
                </>
            }
        >
            <div className="space-y-4">
                {/* 1. 요약 카드 */}
                <div className="p-4 rounded-2xl bg-[#052E1E] text-white flex items-center justify-between gap-3">
                    <div>
                        <div className="text-[11px] text-[#6EE7B7]">1인당 정산 금액 ({participants.length}명)</div>
                        <div className="text-2xl font-bold tabular-nums mt-0.5">{perPerson.toLocaleString()}원</div>
                        <div className="text-[11px] text-white/70 tabular-nums mt-0.5">총액 {totalAmount.toLocaleString()}원</div>
                    </div>
                    <div className="text-right">
                        <div className="text-[11px] text-[#6EE7B7] tabular-nums">입금 {paidCount}/{participants.length}명</div>
                        <div className="w-24 h-2 rounded-full bg-white/15 overflow-hidden mt-1.5">
                            <div style={{ width: `${paidPct}%` }} className="h-full bg-[#6EE7B7] transition-all duration-300"></div>
                        </div>
                    </div>
                </div>

                {/* 2. 금액 입력 */}
                <div className="space-y-2.5">
                    <div className="flex p-1 rounded-full bg-[#F5F5F7]">
                        <button type="button" onClick={() => setMode('hourly')} className={`flex-1 py-1.5 rounded-full text-xs font-medium ${mode === 'hourly' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73]'}`}>시간당 계산</button>
                        <button type="button" onClick={() => setMode('total')} className={`flex-1 py-1.5 rounded-full text-xs font-medium ${mode === 'total' ? 'bg-white text-[#1D1D1F] font-semibold shadow-sm' : 'text-[#6E6E73]'}`}>총액 직접 입력</button>
                    </div>

                    {mode === 'hourly' ? (
                        <div className="space-y-1.5">
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className={STYLES.label}>시간당 (원)</label>
                                    <input type="number" min="0" step="1000" className={`${STYLES.input} py-2 text-xs min-h-[38px]`} value={hourlyRate} onChange={e => setHourlyRate(e.target.value)} />
                                </div>
                                <div>
                                    <label className={STYLES.label}>시간</label>
                                    <input type="number" min="0.5" step="0.5" className={`${STYLES.input} py-2 text-xs min-h-[38px]`} value={hours} onChange={e => setHours(e.target.value)} />
                                </div>
                                <div>
                                    <label className={STYLES.label}>추가비 (원)</label>
                                    <input type="number" min="0" step="500" className={`${STYLES.input} py-2 text-xs min-h-[38px]`} value={extraCost} onChange={e => setExtraCost(e.target.value)} />
                                </div>
                            </div>
                            {!existing && matchedStudio && (
                                <p className="text-[11px] font-medium text-[#047857]">
                                    ★ 즐겨찾기({matchedStudio.name}) 시간당 요금 {Number(matchedStudio.hourlyRate).toLocaleString()}원이 자동 적용되었습니다.
                                </p>
                            )}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className={STYLES.label}>합주 총액 (원)</label>
                                <input type="number" min="0" step="1000" className={`${STYLES.input} py-2 text-xs min-h-[38px]`} value={directTotal} onChange={e => setDirectTotal(e.target.value)} />
                            </div>
                            <div>
                                <label className={STYLES.label}>추가비 (원)</label>
                                <input type="number" min="0" step="500" className={`${STYLES.input} py-2 text-xs min-h-[38px]`} value={extraCost} onChange={e => setExtraCost(e.target.value)} />
                            </div>
                        </div>
                    )}

                    <label className="inline-flex items-center space-x-2 text-xs text-[#6E6E73] cursor-pointer">
                        <input
                            type="checkbox"
                            checked={roundMode === 'ceil100'}
                            onChange={e => setRoundMode(e.target.checked ? 'ceil100' : 'exact')}
                            className="w-3.5 h-3.5 accent-[#10B981]"
                        />
                        <span>100원 단위 깔끔하게 올림</span>
                    </label>
                </div>

                {/* 3. 입금 계좌 */}
                <div className="pt-3 border-t border-black/[0.06] space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#1D1D1F]">입금 계좌 정보</span>
                        {(bank || accountNumber) && (
                            <button type="button" onClick={handleCopyAccount} className="text-[11px] font-semibold text-[#047857] hover:underline">
                                계좌 복사
                            </button>
                        )}
                    </div>
                    <div className="grid grid-cols-12 gap-2">
                        <input type="text" maxLength={20} className={`${STYLES.input} col-span-4 py-2 text-xs min-h-[38px]`} placeholder="은행 (예: 토스)" value={bank} onChange={e => setBank(e.target.value)} />
                        <input type="text" maxLength={40} className={`${STYLES.input} col-span-5 py-2 text-xs min-h-[38px]`} placeholder="계좌번호" value={accountNumber} onChange={e => setAccountNumber(e.target.value)} />
                        <input type="text" maxLength={24} className={`${STYLES.input} col-span-3 py-2 text-xs min-h-[38px]`} placeholder="예금주" value={payer} onChange={e => setPayer(e.target.value)} />
                    </div>
                    {onSaveDefaultAccount && (
                        <label className="inline-flex items-center space-x-2 text-[11px] text-[#6E6E73] cursor-pointer">
                            <input type="checkbox" checked={saveAsDefault} onChange={e => setSaveAsDefault(e.target.checked)} className="w-3.5 h-3.5 accent-[#10B981]" />
                            <span>우리 서버 기본 정산 계좌로 저장</span>
                        </label>
                    )}
                </div>

                {/* 4. 참여 멤버 & 입금 체크 */}
                <div className="pt-3 border-t border-black/[0.06] space-y-2.5">
                    <span className="text-xs font-semibold text-[#1D1D1F]">참여 멤버 선택 & 입금 확인</span>
                    {members.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                            {members.map(m => {
                                const included = participants.some(p => p.name === m.name);
                                return (
                                    <button
                                        key={m.name}
                                        type="button"
                                        onClick={() => toggleMemberInList(m.name)}
                                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                                            included ? 'bg-[#6EE7B7] text-[#052E1E] font-semibold' : 'bg-[#F5F5F7] text-[#86868B]'
                                        }`}
                                    >
                                        {included ? '✓ ' : '+ '}{m.name}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <div className="flex gap-1.5">
                        <input
                            type="text"
                            maxLength={24}
                            className={`${STYLES.input} py-1.5 text-xs min-h-[36px]`}
                            placeholder="직접 인원 추가 (예: 객원드럼)"
                            value={customMemberDraft}
                            onChange={e => setCustomMemberDraft(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleAddCustomMember(); } }}
                        />
                        <button type="button" onClick={handleAddCustomMember} className="px-3 py-1.5 rounded-xl bg-[#E8E8ED] text-xs font-semibold text-[#1D1D1F] shrink-0">
                            추가
                        </button>
                    </div>

                    {participants.length > 0 && (
                        <div className="divide-y divide-black/[0.05] rounded-2xl bg-[#F5F5F7] px-3">
                            {participants.map(p => (
                                <div key={p.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                                    <span className="font-medium text-[#1D1D1F] truncate">{p.name}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <span className="text-[11px] text-[#6E6E73] tabular-nums">{perPerson.toLocaleString()}원</span>
                                        <button
                                            type="button"
                                            onClick={() => togglePaid(p.name)}
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                                                p.paid ? 'bg-[#6EE7B7] text-[#052E1E]' : 'bg-white text-[#86868B] border border-black/[0.08]'
                                            }`}
                                        >
                                            {p.paid ? '입금완료' : '미입금'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </ModalLayout>
    );
};

export const ServerOwnerModal = ({
    server,
    currentUser,
    members = [],
    onClaimOwner,
    onTransferOwner,
    onKickMember,
    onUnkickMember,
    onUpdatePasscode,
    onOpenProfileSettings,
    onDeleteServer,
    onClose
}) => {
    const ownerName = server?.ownerName || '';
    const isOwner = Boolean(currentUser?.name && ownerName && currentUser.name === ownerName);
    const kickedMembers = Array.isArray(server?.kickedMembers) ? server.kickedMembers : [];

    const [newPasscode, setNewPasscode] = useState('');
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [passcodeMsg, setPasscodeMsg] = useState('');

    const handleSavePasscode = async () => {
        if (newPasscode && newPasscode.length < 4) {
            setPasscodeMsg('비밀번호는 4자 이상 입력하거나 비워서 잠금을 해제하세요.');
            return;
        }
        await onUpdatePasscode(newPasscode);
        setNewPasscode('');
        setPasscodeMsg(newPasscode ? '입장 비밀번호가 변경되었습니다.' : '입장 비밀번호 잠금이 해제되었습니다.');
    };

    return (
        <ModalLayout
            title="서버장 관리"
            description={ownerName ? `현재 서버장: ${ownerName}` : '아직 서버장이 지정되지 않은 서버입니다.'}
            onClose={onClose}
            footer={<button type="button" onClick={onClose} className={`w-full py-3.5 ${STYLES.buttonPrimary}`}>닫기</button>}
        >
            <div className="space-y-5">
                {!ownerName ? (
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] text-center space-y-3">
                        <Icon name="crown" className="w-7 h-7 text-amber-500 mx-auto" />
                        <div className="text-sm font-semibold text-[#1D1D1F]">이 서버의 서버장이 되어 보세요</div>
                        <p className="text-xs text-[#6E6E73]">서버장은 프로필/비밀번호 설정, 멤버 관리, 공지·게시글·일정 중재 권한을 가집니다.</p>
                        <button
                            type="button"
                            onClick={() => onClaimOwner()}
                            className={`px-5 py-2.5 ${STYLES.buttonAccent}`}
                        >
                            {currentUser?.name ? `${currentUser.name}님으로 서버장 등록` : '로그인하고 서버장 등록'}
                        </button>
                    </div>
                ) : !isOwner ? (
                    <div className="p-4 rounded-2xl bg-[#F5F5F7] space-y-2 text-center">
                        <div className="inline-flex items-center space-x-1.5 text-sm font-semibold text-[#1D1D1F]">
                            <Icon name="crown" className="w-4 h-4 text-amber-500" />
                            <span>서버장: {ownerName}</span>
                        </div>
                        <p className="text-xs text-[#6E6E73]">서버 설정·비밀번호·멤버 관리는 서버장 계정으로 로그인했을 때 이용할 수 있습니다.</p>
                    </div>
                ) : (
                    <>
                        {/* 빠른 서버 설정 */}
                        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F5F5F7]">
                            <div className="flex items-center space-x-2">
                                <Icon name="crown" className="w-4 h-4 text-amber-500" />
                                <span className="text-xs font-semibold text-[#1D1D1F]">서버장 권한 활성화됨 ({ownerName})</span>
                            </div>
                            {onOpenProfileSettings && (
                                <button
                                    type="button"
                                    onClick={() => { onClose(); onOpenProfileSettings(); }}
                                    className="px-3 py-1.5 rounded-lg bg-white text-xs font-semibold text-[#1D1D1F] hover:bg-[#E8E8ED]"
                                >
                                    사진 · 이름 변경
                                </button>
                            )}
                        </div>

                        {/* 입장 비밀번호 관리 */}
                        <div className="space-y-2">
                            <span className="text-xs font-semibold text-[#1D1D1F] flex items-center gap-1.5">
                                <Icon name="key-round" className="w-3.5 h-3.5 text-[#047857]" />
                                <span>서버 입장 비밀번호 {server?.isLocked ? '(설정됨)' : '(공개)'}</span>
                            </span>
                            <div className="flex gap-2">
                                <input
                                    type="password"
                                    maxLength={64}
                                    className={`${STYLES.input} py-2 text-xs min-h-[38px]`}
                                    placeholder="새 비밀번호 (4자+, 비우고 저장 시 잠금 해제)"
                                    value={newPasscode}
                                    onChange={e => { setNewPasscode(e.target.value); setPasscodeMsg(''); }}
                                />
                                <button
                                    type="button"
                                    onClick={handleSavePasscode}
                                    className="px-3.5 py-2 rounded-xl bg-[#6EE7B7] text-[#052E1E] text-xs font-semibold shrink-0"
                                >
                                    적용
                                </button>
                            </div>
                            {passcodeMsg && <p className="text-[11px] text-[#047857]">{passcodeMsg}</p>}
                        </div>

                        {/* 멤버 관리 (권한 위임 / 강퇴) */}
                        <div className="space-y-2 pt-2 border-t border-black/[0.06]">
                            <span className="text-xs font-semibold text-[#1D1D1F]">멤버 관리 ({members.length}명)</span>
                            <div className="divide-y divide-black/[0.05] rounded-2xl bg-[#F5F5F7] px-3 max-h-48 overflow-y-auto custom-scrollbar">
                                {members.map(m => (
                                    <div key={m.name} className="py-2 flex items-center justify-between gap-2 text-xs">
                                        <span className="font-medium text-[#1D1D1F] inline-flex items-center gap-1.5 truncate">
                                            {m.name === ownerName && <Icon name="crown" className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                                            <span className="truncate">{m.name}</span>
                                        </span>
                                        {m.name !== ownerName && (
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => onTransferOwner(m.name)}
                                                    className="px-2 py-1 rounded-lg bg-white hover:bg-[#6EE7B7]/30 text-[11px] font-medium text-[#1D1D1F]"
                                                >
                                                    서버장 위임
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onKickMember(m.name)}
                                                    className="px-2 py-1 rounded-lg bg-[#FF3B30]/10 hover:bg-[#FF3B30]/20 text-[11px] font-medium text-[#FF3B30]"
                                                >
                                                    강퇴
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* 차단된 멤버 */}
                        {kickedMembers.length > 0 && (
                            <div className="space-y-1.5">
                                <span className="text-[11px] font-semibold text-[#6E6E73]">강퇴/차단된 계정</span>
                                <div className="flex flex-wrap gap-1.5">
                                    {kickedMembers.map(km => (
                                        <span key={km} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FF3B30]/10 text-[#FF3B30] text-xs">
                                            <span>{km}</span>
                                            <button type="button" onClick={() => onUnkickMember(km)} className="font-semibold hover:underline">해제</button>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 서버 삭제 */}
                        {onDeleteServer && (
                            <div className="pt-3 border-t border-black/[0.06] flex items-center justify-between gap-2">
                                <span className="text-xs text-[#6E6E73]">서버와 모든 데이터를 영구 삭제합니다.</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!confirmDelete) {
                                            setConfirmDelete(true);
                                            return;
                                        }
                                        onClose();
                                        onDeleteServer();
                                    }}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                                        confirmDelete ? 'bg-[#FF3B30] text-white' : 'bg-[#FF3B30]/10 text-[#FF3B30] hover:bg-[#FF3B30]/20'
                                    }`}
                                >
                                    {confirmDelete ? '정말 서버 삭제' : '서버 삭제'}
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>
        </ModalLayout>
    );
};
