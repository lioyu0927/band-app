import React, { useState, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { ServerAvatar } from '../components/ServerAvatar.jsx';
import { STYLES, CALENDAR_DAYS, helpers } from '../utils/helpers.js';

export const ADMIN_TABLES = [
    { id: 'servers', label: '서버', color: '#10B981' },
    { id: 'server_members', label: '멤버 계정', color: '#6366F1' },
    { id: 'reservations', label: '합주 예약', color: '#3B82F6' },
    { id: 'coordinations', label: '일정 조율', color: '#059669' },
    { id: 'songs', label: '추천곡', color: '#EC4899' },
    { id: 'notices', label: '소식통', color: '#F59E0B' },
    { id: 'messages', label: '채팅', color: '#06B6D4' },
    { id: 'notifications', label: '활동 알림', color: '#F97316' },
    { id: 'traffic_logs', label: '트래픽 로그', color: '#8B5CF6' },
    { id: 'feedback', label: '사용자 의견함', color: '#14B8A6' }
];

export const EVENT_TYPE_META = {
    page_view: { label: '페이지 조회', color: '#0284C7' },
    server_enter: { label: '서버 입장', color: '#059669' },
    server_create: { label: '서버 생성', color: '#10B981' },
    server_delete: { label: '서버 삭제', color: '#DC2626' },
    global_login: { label: '통합 로그인', color: '#047857' },
    guest_login: { label: '게스트 로그인', color: '#4F46E5' },
    reservation_add: { label: '예약 등록', color: '#2563EB' },
    reservation_edit: { label: '예약 수정', color: '#4F46E5' },
    reservation_delete: { label: '예약 삭제', color: '#EF4444' },
    coord_update: { label: '일정 체크', color: '#059669' },
    coordination_update: { label: '일정 체크', color: '#059669' },
    song_add: { label: '곡 추천', color: '#DB2777' },
    song_like: { label: '곡 좋아요', color: '#EC4899' },
    song_delete: { label: '곡 삭제', color: '#E11D48' },
    notice_add: { label: '소식 등록', color: '#D97706' },
    comment_add: { label: '댓글 등록', color: '#CA8A04' },
    chat_send: { label: '채팅 전송', color: '#0891B2' },
    user_feedback: { label: '사용자 의견', color: '#047857' },
    server_profile_update: { label: '서버 프로필 수정', color: '#059669' },
    server_share: { label: '링크 공유', color: '#0284C7' },
    notification_click: { label: '알림 이동', color: '#F97316' },
    pull_refresh: { label: '당겨서 새로고침', color: '#10B981' },
    admin_open: { label: '어드민 접속', color: '#7C3AED' },
    admin_ping: { label: '어드민 핑', color: '#7C3AED' }
};

export const LiveTrafficChart = React.memo(({ series, isLive, onToggleLive, onTestPing }) => {
    const [hoverIdx, setHoverIdx] = useState(null);
    const width = 680;
    const height = 210;
    const pad = { top: 20, right: 44, bottom: 28, left: 36 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxEvents = Math.max(4, ...series.map(p => p.events || 0));
    const maxLatency = Math.max(50, ...series.map(p => p.latency || 0));
    const count = Math.max(2, series.length);

    const getX = (i) => pad.left + (i / (count - 1)) * plotW;
    const getEventY = (v) => pad.top + plotH - ((v || 0) / maxEvents) * plotH;
    const getLatY = (v) => pad.top + plotH - ((v || 0) / maxLatency) * plotH;

    const eventPoints = series.map((p, i) => ({ x: getX(i), y: getEventY(p.events), ...p }));
    const latPoints = series.map((p, i) => ({ x: getX(i), y: getLatY(p.latency), ...p }));

    const buildSmoothPath = (pts) => {
        if (pts.length === 0) return '';
        if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
        let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const cx = ((p0.x + p1.x) / 2).toFixed(1);
            d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
        }
        return d;
    };

    const eventLinePath = buildSmoothPath(eventPoints);
    const eventAreaPath = eventPoints.length > 0
        ? `${eventLinePath} L ${eventPoints[eventPoints.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${eventPoints[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
        : '';
    const latLinePath = buildSmoothPath(latPoints);

    const latest = series[series.length - 1] || { events: 0, latency: 0, label: '-' };
    const avgLatency = series.length > 0 ? Math.round(series.reduce((sum, p) => sum + (p.latency || 0), 0) / series.length) : 0;
    const totalWindowEvents = series.reduce((sum, p) => sum + (p.events || 0), 0);
    const activePoint = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                    <div className="flex items-center space-x-2.5">
                        <span className={`inline-flex items-center space-x-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${isLive ? 'bg-[#6EE7B7] text-[#052E1E]' : 'bg-[#F5F5F7] text-[#6E6E73]'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-[#052E1E] animate-pulse' : 'bg-[#86868B]'}`}></span>
                            <span>{isLive ? 'LIVE · 2초 자동갱신' : '일시정지됨'}</span>
                        </span>
                        <h3 className="text-base sm:text-lg font-semibold text-[#1D1D1F] tracking-tight">실시간 트래픽 & DB 응답속도</h3>
                    </div>
                    <p className="text-xs text-[#6E6E73] mt-1">민트 영역: 실시간 이벤트 수 · 파란 선: DB 응답 지연(ms)</p>
                </div>
                <div className="flex items-center space-x-2">
                    <button type="button" onClick={onTestPing} className="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-medium text-[#1D1D1F] transition-colors inline-flex items-center space-x-1.5">
                        <Icon name="zap" className="w-3.5 h-3.5 text-[#047857]" />
                        <span>테스트 핑</span>
                    </button>
                    <button type="button" onClick={onToggleLive} className="px-3 py-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors inline-flex items-center space-x-1.5">
                        <Icon name={isLive ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                        <span>{isLive ? '정지' : '재개'}</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
                <div className="rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5">
                    <div className="text-[11px] text-[#6E6E73]">최근 40초 이벤트</div>
                    <div className="text-lg font-semibold text-[#047857] tabular-nums mt-0.5">{totalWindowEvents}건</div>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5">
                    <div className="text-[11px] text-[#6E6E73]">현재 응답속도</div>
                    <div className="text-lg font-semibold text-sky-600 tabular-nums mt-0.5">{latest.latency}ms</div>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] px-3.5 py-2.5">
                    <div className="text-[11px] text-[#6E6E73]">평균 응답속도</div>
                    <div className="text-lg font-semibold text-[#1D1D1F] tabular-nums mt-0.5">{avgLatency}ms</div>
                </div>
            </div>

            <div className="relative w-full overflow-hidden">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block select-none" role="img" aria-label="실시간 트래픽 및 응답속도 그래프">
                    <defs>
                        <linearGradient id="adminTrafficAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.65" />
                            <stop offset="100%" stopColor="#6EE7B7" stopOpacity="0.05" />
                        </linearGradient>
                    </defs>

                    {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                        const y = pad.top + plotH * (1 - ratio);
                        const evVal = Math.round(maxEvents * ratio);
                        const latVal = Math.round(maxLatency * ratio);
                        return (
                            <g key={idx}>
                                <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="rgba(0,0,0,0.07)" strokeDasharray="3 4" />
                                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#86868B" fontSize="10">{evVal}</text>
                                <text x={width - pad.right + 6} y={y + 4} textAnchor="start" fill="#0284C7" fontSize="10">{latVal}ms</text>
                            </g>
                        );
                    })}

                    {eventAreaPath && <path d={eventAreaPath} fill="url(#adminTrafficAreaGrad)" />}
                    {eventLinePath && <path d={eventLinePath} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />}
                    {latLinePath && <path d={latLinePath} fill="none" stroke="#0284C7" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" />}

                    {series.map((p, i) => {
                        const x = getX(i);
                        const showLabel = i === 0 || i === series.length - 1 || i % 4 === 0;
                        const isHover = hoverIdx === i;
                        return (
                            <g key={p.ts || i}>
                                {showLabel && <text x={x} y={height - 6} textAnchor="middle" fill="#86868B" fontSize="10">{p.label}</text>}
                                {isHover && <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} stroke="rgba(0,0,0,0.2)" strokeWidth="1" />}
                                <circle cx={x} cy={getEventY(p.events)} r={isHover ? 5 : 2.5} fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
                                <circle cx={x} cy={getLatY(p.latency)} r={isHover ? 4.5 : 2} fill="#0284C7" stroke="#FFFFFF" strokeWidth="1.5" />
                                <rect x={x - plotW / (count * 2)} y={pad.top} width={plotW / count} height={plotH} fill="transparent" className="cursor-crosshair" onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)} />
                            </g>
                        );
                    })}
                </svg>

                {activePoint && (
                    <div className="mt-2 px-3.5 py-2 rounded-xl bg-[#F5F5F7] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#6E6E73]">시각 <strong className="text-[#1D1D1F]">{activePoint.label}</strong></span>
                        <span className="text-[#047857]">이벤트 <strong>{activePoint.events}건</strong></span>
                        <span className="text-sky-600">DB 응답 <strong>{activePoint.latency}ms</strong></span>
                    </div>
                )}
            </div>
        </div>
    );
});

export const HourlyTrafficBarChart = React.memo(({ trafficLogs }) => {
    const [hoverHour, setHoverHour] = useState(null);
    const currentHour = new Date().getHours();

    const buckets = useMemo(() => {
        const now = Date.now();
        const result = [];
        for (let offset = 11; offset >= 0; offset--) {
            const dt = new Date(now - offset * 3600000);
            const key = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}-${dt.getHours()}`;
            result.push({ key, hour: dt.getHours(), label: `${String(dt.getHours()).padStart(2, '0')}시`, count: 0 });
        }
        const map = Object.fromEntries(result.map(b => [b.key, b]));
        (trafficLogs || []).forEach(log => {
            const ts = log.created_at ? new Date(log.created_at).getTime() : 0;
            if (!ts) return;
            const dt = new Date(ts);
            const k = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}-${dt.getHours()}`;
            if (map[k]) map[k].count += 1;
        });
        return result;
    }, [trafficLogs]);

    const maxVal = Math.max(3, ...buckets.map(b => b.count));

    return (
        <div className={`${STYLES.card} p-5 sm:p-6 flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                    <h3 className="text-base font-semibold text-[#1D1D1F] tracking-tight">최근 12시간 트래픽 추이</h3>
                    <p className="text-xs text-[#6E6E73] mt-0.5">시간대별 누적 이벤트 분포</p>
                </div>
                {hoverHour !== null && buckets[hoverHour] && (
                    <span className="text-xs font-semibold text-[#052E1E] bg-[#6EE7B7] px-2.5 py-1 rounded-full tabular-nums">
                        {buckets[hoverHour].label} · {buckets[hoverHour].count}건
                    </span>
                )}
            </div>
            <div className="h-44 flex items-end justify-between gap-1.5 sm:gap-2 pt-4">
                {buckets.map((b, idx) => {
                    const pct = Math.max(6, Math.round((b.count / maxVal) * 100));
                    const isNow = b.hour === currentHour && idx === buckets.length - 1;
                    const isHovered = hoverHour === idx;
                    return (
                        <div key={b.key} className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer" onMouseEnter={() => setHoverHour(idx)} onMouseLeave={() => setHoverHour(null)} title={`${b.label}: ${b.count}건`}>
                            <div className={`text-[10px] tabular-nums mb-1 transition-opacity ${b.count > 0 || isHovered ? 'text-[#1D1D1F] font-medium opacity-100' : 'opacity-0'}`}>{b.count}</div>
                            <div className="w-full flex-1 flex items-end">
                                <div style={{ height: `${b.count === 0 ? 6 : pct}%` }} className={`w-full rounded-t-lg transition-all duration-300 ${isNow ? 'bg-[#6EE7B7]' : b.count > 0 ? 'bg-[#10B981]/65 group-hover:bg-[#10B981]' : 'bg-[#F5F5F7] group-hover:bg-[#E8E8ED]'}`}></div>
                            </div>
                            <div className={`text-[10px] tabular-nums mt-2 ${isNow ? 'text-[#047857] font-semibold' : 'text-[#86868B]'}`}>{b.hour}h</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

export const DbDistributionDonutChart = React.memo(({ tableData }) => {
    const [hoveredId, setHoveredId] = useState(null);
    const items = useMemo(() => ADMIN_TABLES.map(t => ({ ...t, count: (tableData[t.id] || []).length })), [tableData]);
    const total = items.reduce((sum, it) => sum + it.count, 0);
    const radius = 56;
    const circumference = 2 * Math.PI * radius;

    let cumulative = 0;
    const segments = items.filter(it => it.count > 0).map(it => {
        const fraction = total > 0 ? it.count / total : 0;
        const dash = fraction * circumference;
        const offset = -cumulative * circumference;
        cumulative += fraction;
        return { ...it, dash, offset };
    });

    const focused = items.find(i => i.id === hoveredId) || null;

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="mb-4">
                <h3 className="text-base font-semibold text-[#1D1D1F] tracking-tight">DB 테이블별 데이터 비중</h3>
                <p className="text-xs text-[#6E6E73] mt-0.5">전체 테이블 레코드 분포</p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                    <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label="DB 테이블 데이터 분포 도넛 차트">
                        <circle cx="70" cy="70" r={radius} fill="none" stroke="#F5F5F7" strokeWidth="16" />
                        {segments.map(seg => (
                            <circle key={seg.id} cx="70" cy="70" r={radius} fill="none" stroke={seg.color} strokeWidth={hoveredId === seg.id ? 20 : 16} strokeDasharray={`${seg.dash} ${circumference}`} strokeDashoffset={seg.offset} className="transition-all duration-300 cursor-pointer" onMouseEnter={() => setHoveredId(seg.id)} onMouseLeave={() => setHoveredId(null)} />
                        ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-[11px] text-[#6E6E73]">{focused ? focused.label : '총 레코드'}</span>
                        <span className="text-xl font-semibold text-[#1D1D1F] tabular-nums">{focused ? focused.count : total}</span>
                    </div>
                </div>
                <div className="flex-1 w-full grid grid-cols-2 gap-2">
                    {items.map(it => {
                        const pct = total > 0 ? Math.round((it.count / total) * 100) : 0;
                        return (
                            <div key={it.id} onMouseEnter={() => setHoveredId(it.id)} onMouseLeave={() => setHoveredId(null)} className={`px-3 py-2 rounded-xl transition-colors cursor-default ${hoveredId === it.id ? 'bg-[#E8E8ED]' : 'bg-[#F5F5F7]'}`}>
                                <div className="flex items-center justify-between gap-1.5">
                                    <span className="flex items-center space-x-1.5 min-w-0">
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }}></span>
                                        <span className="text-xs text-[#1D1D1F] truncate">{it.label}</span>
                                    </span>
                                    <span className="text-xs font-semibold text-[#1D1D1F] tabular-nums shrink-0">{it.count}</span>
                                </div>
                                <div className="text-[10px] text-[#86868B] tabular-nums mt-0.5 text-right">{pct}%</div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
});

export const ServerActivityChart = React.memo(({ servers, tableData }) => {
    const rows = useMemo(() => {
        return (servers || []).map(srv => {
            const countOf = (tbl) => (tableData[tbl] || []).filter(r => String(r.server_id || '') === String(srv.id)).length;
            const res = countOf('reservations');
            const coord = countOf('coordinations');
            const songs = countOf('songs');
            const notices = countOf('notices');
            const msgs = countOf('messages');
            return { id: srv.id, name: srv.name, res, coord, songs, notices, msgs, total: res + coord + songs + notices + msgs };
        }).sort((a, b) => b.total - a.total);
    }, [servers, tableData]);

    const maxTotal = Math.max(1, ...rows.map(r => r.total));

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                    <h3 className="text-base font-semibold text-[#1D1D1F] tracking-tight">서버별 활성도 비교</h3>
                    <p className="text-xs text-[#6E6E73] mt-0.5">각 밴드 서버의 누적 데이터 구성</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#6E6E73]">
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#3B82F6]"></span><span>예약</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#10B981]"></span><span>조율</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#EC4899]"></span><span>곡</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#F59E0B]"></span><span>소식</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#06B6D4]"></span><span>채팅</span></span>
                </div>
            </div>
            {rows.length === 0 ? (
                <p className="text-xs text-[#86868B] py-8 text-center">등록된 밴드 서버가 없습니다.</p>
            ) : (
                <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    {rows.map(r => {
                        const segs = [
                            { key: 'res', val: r.res, color: '#3B82F6' },
                            { key: 'coord', val: r.coord, color: '#10B981' },
                            { key: 'songs', val: r.songs, color: '#EC4899' },
                            { key: 'notices', val: r.notices, color: '#F59E0B' },
                            { key: 'msgs', val: r.msgs, color: '#06B6D4' }
                        ];
                        return (
                            <div key={r.id} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-[#1D1D1F] truncate">{r.name}</span>
                                    <span className="text-[#6E6E73] tabular-nums shrink-0 ml-2">{r.total}건</span>
                                </div>
                                <div className="w-full h-2.5 rounded-full bg-[#F5F5F7] overflow-hidden flex">
                                    {r.total === 0 ? <div className="w-1 bg-black/10"></div> : segs.filter(s => s.val > 0).map(s => (
                                        <div key={s.key} style={{ width: `${(s.val / maxTotal) * 100}%`, backgroundColor: s.color }} className="h-full transition-all duration-300"></div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
});

export const RouteBreakdownBars = React.memo(({ trafficLogs }) => {
    const items = useMemo(() => {
        const counts = {};
        (trafficLogs || []).forEach(log => {
            const k = log.event_type || 'page_view';
            counts[k] = (counts[k] || 0) + 1;
        });
        const total = Math.max(1, (trafficLogs || []).length);
        return Object.entries(counts)
            .map(([type, count]) => ({
                type,
                count,
                pct: Math.round((count / total) * 100),
                label: EVENT_TYPE_META[type]?.label || type,
                color: EVENT_TYPE_META[type]?.color || '#10B981'
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
    }, [trafficLogs]);

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="mb-4">
                <h3 className="text-base font-semibold text-[#1D1D1F] tracking-tight">이벤트 유형별 트래픽 비중</h3>
                <p className="text-xs text-[#6E6E73] mt-0.5">가장 활발히 사용되는 기능 상위 6개</p>
            </div>
            {items.length === 0 ? (
                <p className="text-xs text-[#86868B] py-8 text-center">수집된 트래픽 이벤트가 아직 없습니다.</p>
            ) : (
                <div className="space-y-3">
                    {items.map(it => (
                        <div key={it.type} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-[#1D1D1F] font-medium">{it.label}</span>
                                <span className="text-[#6E6E73] tabular-nums">{it.count}건 ({it.pct}%)</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#F5F5F7] overflow-hidden">
                                <div style={{ width: `${Math.max(4, it.pct)}%`, backgroundColor: it.color }} className="h-full rounded-full transition-all duration-300"></div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
});

const MiniBarList = ({ items, emptyText = '기록된 데이터가 없습니다.' }) => {
    const max = Math.max(1, ...items.map(i => i.count || 0));
    if (!items || items.length === 0) {
        return <p className="text-xs text-[#86868B] py-5 text-center">{emptyText}</p>;
    }
    return (
        <div className="space-y-2">
            {items.map((it, idx) => (
                <div key={it.key || idx} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="text-[#1D1D1F] font-medium truncate">{it.label}</span>
                        <span className="text-[#6E6E73] tabular-nums shrink-0">{it.valueText ?? `${it.count}건`}</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F5F5F7] overflow-hidden">
                        <div
                            style={{ width: `${it.count > 0 ? Math.max(5, Math.round((it.count / max) * 100)) : 0}%`, backgroundColor: it.color || '#10B981' }}
                            className="h-full rounded-full transition-all duration-300"
                        ></div>
                    </div>
                </div>
            ))}
        </div>
    );
};

export const AllTablesVisualizationBoard = React.memo(({
    tableData,
    tableHealth,
    servers,
    serverFilter = 'all',
    onChangeServerFilter,
    onInspectTable
}) => {
    const serverNameMap = useMemo(() => {
        const m = {};
        (tableData.servers || []).forEach(s => { m[String(s.id)] = s.name; });
        (servers || []).forEach(s => { if (!m[String(s.id)]) m[String(s.id)] = s.name; });
        return m;
    }, [tableData.servers, servers]);

    const scoped = useMemo(() => {
        const filterByServer = (rows, tblId) => {
            const list = Array.isArray(rows) ? rows : [];
            if (serverFilter === 'all') return list;
            if (tblId === 'servers') return list.filter(r => String(r.id) === String(serverFilter));
            return list.filter(r => String(r.server_id || '') === String(serverFilter));
        };
        const out = {};
        ADMIN_TABLES.forEach(t => {
            out[t.id] = filterByServer(tableData[t.id], t.id);
        });
        return out;
    }, [tableData, serverFilter]);

    const totalRecords = useMemo(
        () => ADMIN_TABLES.reduce((sum, t) => sum + (scoped[t.id] || []).length, 0),
        [scoped]
    );

    const serverStats = useMemo(() => {
        const list = scoped.servers || [];
        const locked = list.filter(s => Boolean(s.isLocked || s.passcodeHash || s.passcode_hash)).length;
        const withAvatar = list.filter(s => Boolean(s.avatarUrl || s.avatar_url)).length;
        const withDesc = list.filter(s => Boolean(s.description)).length;
        return {
            total: list.length,
            locked,
            publicCnt: list.length - locked,
            withAvatar,
            withDesc,
            bars: [
                { key: 'pub', label: '공개 서버', count: list.length - locked, color: '#10B981' },
                { key: 'lock', label: '비밀번호 잠금', count: locked, color: '#6366F1' },
                { key: 'av', label: '프로필 사진 설정', count: withAvatar, color: '#0EA5E9' },
                { key: 'desc', label: '한 줄 소개 설정', count: withDesc, color: '#F59E0B' }
            ]
        };
    }, [scoped.servers]);

    const memberBars = useMemo(() => {
        const counts = {};
        (scoped.server_members || []).forEach(m => {
            const sid = String(m.server_id || 'unknown');
            counts[sid] = (counts[sid] || 0) + 1;
        });
        return Object.entries(counts)
            .map(([sid, count]) => ({ key: sid, label: serverNameMap[sid] || sid, count, valueText: `${count}명`, color: '#6366F1' }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);
    }, [scoped.server_members, serverNameMap]);

    const reservationStats = useMemo(() => {
        const list = scoped.reservations || [];
        const today = helpers.getDateOffsetStr(0);
        const upcoming = list.filter(r => r.date && r.date >= today).length;
        const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
        list.forEach(r => {
            if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return;
            const [y, m, d] = r.date.split('-').map(Number);
            const day = new Date(y, m - 1, d).getDay();
            weekdayCounts[day] += 1;
        });
        const maxDay = Math.max(1, ...weekdayCounts);
        return { total: list.length, upcoming, past: list.length - upcoming, weekdayCounts, maxDay };
    }, [scoped.reservations]);

    const coordStats = useMemo(() => {
        const list = scoped.coordinations || [];
        const byServer = new Map();
        list.forEach(c => {
            const sid = String(c.server_id || 'default');
            if (!byServer.has(sid)) byServer.set(sid, []);
            byServer.get(sid).push(c);
        });
        const mergedBoards = Array.from(byServer.entries()).map(([sid, rows]) =>
            helpers.mergeCoordinationRows(rows, `schedule-${sid}`, sid)
        );
        const timeDist = { all: 0, morning: 0, afternoon: 0, evening: 0, custom: 0 };
        let totalChecks = 0;
        const memberSet = new Set();
        mergedBoards.forEach(c => {
            const slots = c.slots || {};
            Object.entries(slots).forEach(([k, arr]) => {
                if (k.startsWith('__') || !Array.isArray(arr)) return;
                totalChecks += arr.length;
                arr.forEach(n => memberSet.add(n));
            });
            const times = slots.__times || {};
            Object.values(times).forEach(perDay => {
                if (!perDay || typeof perDay !== 'object') return;
                Object.values(perDay).forEach(pref => {
                    if (!pref) return;
                    if (pref.custom) timeDist.custom += 1;
                    (pref.presets || []).forEach(p => {
                        if (timeDist[p] !== undefined) timeDist[p] += 1;
                    });
                });
            });
        });
        return {
            boards: mergedBoards.length,
            totalChecks,
            uniqueMembers: memberSet.size,
            bars: [
                { key: 'all', label: '종일 가능', count: timeDist.all, color: '#059669' },
                { key: 'evening', label: '저녁 (18~23시)', count: timeDist.evening, color: '#10B981' },
                { key: 'afternoon', label: '오후 (13~18시)', count: timeDist.afternoon, color: '#34D399' },
                { key: 'morning', label: '오전 (09~12시)', count: timeDist.morning, color: '#6EE7B7' },
                { key: 'custom', label: '직접 입력', count: timeDist.custom, color: '#0EA5E9' }
            ]
        };
    }, [scoped.coordinations]);

    const songStats = useMemo(() => {
        const list = scoped.songs || [];
        const totalLikes = list.reduce((s, r) => s + (Number(r.likes) || 0), 0);
        const totalComments = list.reduce((s, r) => s + (Array.isArray(r.comments) ? r.comments.length : 0), 0);
        const topSongs = [...list]
            .sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0))
            .slice(0, 4)
            .map((s, idx) => ({
                key: s.id || idx,
                label: `${s.title} · ${s.artist}`,
                count: Number(s.likes) || 0,
                valueText: `♥ ${Number(s.likes) || 0}`,
                color: '#EC4899'
            }));
        return { total: list.length, totalLikes, totalComments, topSongs };
    }, [scoped.songs]);

    const noticeStats = useMemo(() => {
        const list = scoped.notices || [];
        const pinned = list.filter(n => Boolean(n.pinned) || String(n.title || '').startsWith('[📌] ')).length;
        const totalComments = list.reduce((s, n) => s + (Array.isArray(n.comments) ? n.comments.length : 0), 0);
        const topNotices = [...list]
            .sort((a, b) => (Array.isArray(b.comments) ? b.comments.length : 0) - (Array.isArray(a.comments) ? a.comments.length : 0))
            .slice(0, 4)
            .map((n, idx) => ({
                key: n.id || idx,
                label: String(n.title || '').replace(/^\[📌\]\s*/, ''),
                count: Array.isArray(n.comments) ? n.comments.length : 0,
                valueText: `댓글 ${Array.isArray(n.comments) ? n.comments.length : 0}`,
                color: '#F59E0B'
            }));
        return { total: list.length, pinned, totalComments, topNotices };
    }, [scoped.notices]);

    const messageStats = useMemo(() => {
        const list = scoped.messages || [];
        const bySender = {};
        list.forEach(m => {
            const k = m.sender || '익명';
            bySender[k] = (bySender[k] || 0) + 1;
        });
        const topSenders = Object.entries(bySender)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([sender, count]) => ({ key: sender, label: sender, count, valueText: `${count}건`, color: '#06B6D4' }));
        return { total: list.length, senderCount: Object.keys(bySender).length, topSenders };
    }, [scoped.messages]);

    const notifStats = useMemo(() => {
        const list = scoped.notifications || [];
        const typeLabels = {
            notice_post: { label: '새 게시글', color: '#10B981' },
            notice_comment: { label: '게시글 댓글', color: '#3B82F6' },
            notice_reply: { label: '게시글 답글', color: '#6366F1' },
            song_comment: { label: '추천곡 댓글', color: '#EC4899' },
            song_reply: { label: '추천곡 답글', color: '#8B5CF6' }
        };
        const counts = {};
        list.forEach(n => {
            const t = n.type || 'notice_post';
            counts[t] = (counts[t] || 0) + 1;
        });
        const bars = Object.entries(typeLabels).map(([k, meta]) => ({
            key: k,
            label: meta.label,
            count: counts[k] || 0,
            color: meta.color
        }));
        return { total: list.length, bars };
    }, [scoped.notifications]);

    const trafficBars = useMemo(() => {
        const counts = {};
        (scoped.traffic_logs || []).forEach(l => {
            const k = l.event_type || 'page_view';
            counts[k] = (counts[k] || 0) + 1;
        });
        return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([type, count]) => ({
                key: type,
                label: EVENT_TYPE_META[type]?.label || type,
                count,
                color: EVENT_TYPE_META[type]?.color || '#8B5CF6'
            }));
    }, [scoped.traffic_logs]);

    const feedbackStats = useMemo(() => {
        const list = scoped.feedback || [];
        const done = list.filter(f => f.status === 'done').length;
        const cats = { feature: '기능 제안', bug: '불편·오류', ux: '화면·UX', etc: '기타 의견' };
        const colors = { feature: '#047857', bug: '#DC2626', ux: '#2563EB', etc: '#7C3AED' };
        const bars = Object.entries(cats).map(([k, label]) => ({
            key: k,
            label,
            count: list.filter(f => f.category === k).length,
            color: colors[k]
        }));
        return { total: list.length, done, pct: list.length > 0 ? Math.round((done / list.length) * 100) : 0, bars };
    }, [scoped.feedback]);

    const renderTableCardHeader = (tblId, subtitle) => {
        const meta = ADMIN_TABLES.find(t => t.id === tblId) || { id: tblId, label: tblId, color: '#10B981' };
        const count = (scoped[tblId] || []).length;
        const h = tableHealth[tblId] || { status: 'local', latency: 0 };
        const share = totalRecords > 0 ? Math.round((count / totalRecords) * 100) : 0;
        return (
            <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.color }}></span>
                        <h4 className="text-sm sm:text-base font-semibold text-[#1D1D1F] truncate">{meta.label}</h4>
                        <code className="text-[10px] font-mono text-[#86868B] bg-[#F5F5F7] px-1.5 py-0.5 rounded">{meta.id}</code>
                    </div>
                    <p className="text-[11px] text-[#6E6E73] mt-0.5">{subtitle}</p>
                </div>
                <div className="text-right shrink-0">
                    <div className="text-lg font-semibold text-[#1D1D1F] tabular-nums leading-tight">{count}건</div>
                    <div className="text-[10px] text-[#86868B] tabular-nums">
                        비중 {share}% · {h.status === 'connected' ? `${h.latency}ms` : h.status === 'local' ? '로컬' : 'SQL 대기'}
                    </div>
                </div>
            </div>
        );
    };

    const renderFooterLink = (tblId) => (
        onInspectTable && (
            <div className="pt-3 mt-3 border-t border-black/[0.05] flex justify-end">
                <button
                    type="button"
                    onClick={() => onInspectTable(tblId)}
                    className="text-[11px] font-semibold text-[#047857] hover:underline inline-flex items-center space-x-1"
                >
                    <span>DB 탐색기에서 레코드 보기</span>
                    <Icon name="arrow-right" className="w-3 h-3" />
                </button>
            </div>
        )
    );

    return (
        <div className="space-y-5 animate-fade-in">
            {/* 상단 전체 테이블 비율 리본 + 서버 필터 */}
            <div className={`${STYLES.card} p-5 sm:p-6 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base sm:text-lg font-semibold text-[#1D1D1F] tracking-tight">
                            전체 {ADMIN_TABLES.length}개 DB 테이블 통합 시각화
                        </h3>
                        <p className="text-xs text-[#6E6E73] mt-0.5">
                            모든 데이터베이스 테이블의 레코드 분포와 세부 지표를 한눈에 확인합니다. (총 {totalRecords}건)
                        </p>
                    </div>
                    {onChangeServerFilter && (
                        <select
                            aria-label="시각화 서버 범위 선택"
                            className={`${STYLES.input} sm:w-52 py-2`}
                            value={serverFilter}
                            onChange={e => onChangeServerFilter(e.target.value)}
                        >
                            <option value="all">전체 서버 ({(tableData.servers || []).length}개)</option>
                            {(tableData.servers || []).map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    )}
                </div>

                <div className="w-full h-3.5 rounded-full bg-[#F5F5F7] overflow-hidden flex">
                    {totalRecords === 0 ? (
                        <div className="w-full h-full bg-black/[0.04]"></div>
                    ) : (
                        ADMIN_TABLES.map(t => {
                            const cnt = (scoped[t.id] || []).length;
                            if (cnt === 0) return null;
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => onInspectTable && onInspectTable(t.id)}
                                    title={`${t.label} (${t.id}): ${cnt}건`}
                                    style={{ width: `${(cnt / totalRecords) * 100}%`, backgroundColor: t.color }}
                                    className="h-full transition-all duration-300 hover:opacity-80"
                                />
                            );
                        })
                    )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {ADMIN_TABLES.map(t => {
                        const cnt = (scoped[t.id] || []).length;
                        const h = tableHealth[t.id]?.status;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => onInspectTable && onInspectTable(t.id)}
                                className="px-3 py-2 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-left transition-colors flex items-center justify-between gap-2"
                            >
                                <span className="flex items-center space-x-1.5 min-w-0">
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }}></span>
                                    <span className="text-xs font-medium text-[#1D1D1F] truncate">{t.label}</span>
                                </span>
                                <span className={`text-xs font-semibold tabular-nums shrink-0 ${h === 'setup_needed' ? 'text-amber-700' : 'text-[#6E6E73]'}`}>
                                    {cnt}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 10개 테이블 개별 시각화 카드 그리드 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* 1. servers */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('servers', '잠금 상태 · 프로필 사진 및 소개 설정 현황')}
                        <MiniBarList items={serverStats.bars} />
                        {(scoped.servers || []).length > 0 && (
                            <div className="mt-3 pt-3 border-t border-black/[0.05] flex items-center gap-2 overflow-x-auto custom-scrollbar">
                                {(scoped.servers || []).slice(0, 6).map(s => (
                                    <div key={s.id} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-[#F5F5F7] shrink-0">
                                        <ServerAvatar server={{ ...s, avatarUrl: s.avatarUrl || s.avatar_url || '' }} size="xs" />
                                        <span className="text-[11px] font-medium text-[#1D1D1F] max-w-[80px] truncate">{s.name}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    {renderFooterLink('servers')}
                </div>

                {/* 2. server_members */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('server_members', '서버별 가입 게스트 계정 분포')}
                        <MiniBarList items={memberBars} emptyText="가입된 멤버 계정이 없습니다." />
                    </div>
                    {renderFooterLink('server_members')}
                </div>

                {/* 3. reservations */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('reservations', `예정 ${reservationStats.upcoming}건 · 지난 합주 ${reservationStats.past}건 · 요일별 분포`)}
                        <div className="h-28 flex items-end justify-between gap-2 pt-3">
                            {CALENDAR_DAYS.map((dayLabel, idx) => {
                                const val = reservationStats.weekdayCounts[idx] || 0;
                                const pct = val > 0 ? Math.max(12, Math.round((val / reservationStats.maxDay) * 100)) : 6;
                                return (
                                    <div key={dayLabel} className="flex-1 flex flex-col items-center justify-end h-full">
                                        <span className="text-[10px] text-[#6E6E73] tabular-nums mb-1">{val}</span>
                                        <div className="w-full flex-1 flex items-end">
                                            <div
                                                style={{ height: `${pct}%` }}
                                                className={`w-full rounded-t-lg transition-all ${val > 0 ? 'bg-[#3B82F6]' : 'bg-[#F5F5F7]'}`}
                                            ></div>
                                        </div>
                                        <span className={`text-[10px] mt-1.5 ${idx === 0 ? 'text-[#FF3B30]' : 'text-[#86868B]'}`}>{dayLabel}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    {renderFooterLink('reservations')}
                </div>

                {/* 4. coordinations */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('coordinations', `누적 날짜 체크 ${coordStats.totalChecks}회 · 참여자 ${coordStats.uniqueMembers}명`)}
                        <MiniBarList items={coordStats.bars} />
                    </div>
                    {renderFooterLink('coordinations')}
                </div>

                {/* 5. songs */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('songs', `누적 좋아요 ${songStats.totalLikes}개 · 곡 댓글 ${songStats.totalComments}개`)}
                        <MiniBarList items={songStats.topSongs} emptyText="등록된 추천곡이 없습니다." />
                    </div>
                    {renderFooterLink('songs')}
                </div>

                {/* 6. notices */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('notices', `고정 공지 ${noticeStats.pinned}건 · 누적 댓글·답글 ${noticeStats.totalComments}개`)}
                        <MiniBarList items={noticeStats.topNotices} emptyText="등록된 게시글이 없습니다." />
                    </div>
                    {renderFooterLink('notices')}
                </div>

                {/* 7. messages */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('messages', `참여 발신자 ${messageStats.senderCount}명 · 대화 활성도 상위`)}
                        <MiniBarList items={messageStats.topSenders} emptyText="채팅 메시지가 없습니다." />
                    </div>
                    {renderFooterLink('messages')}
                </div>

                {/* 8. notifications */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('notifications', '참여 서버 게시글 · 댓글 · 답글 알림 분포')}
                        <MiniBarList items={notifStats.bars} />
                    </div>
                    {renderFooterLink('notifications')}
                </div>

                {/* 9. traffic_logs */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('traffic_logs', '주요 이벤트 유형별 누적 트래픽')}
                        <MiniBarList items={trafficBars} emptyText="트래픽 로그가 없습니다." />
                    </div>
                    {renderFooterLink('traffic_logs')}
                </div>

                {/* 10. feedback */}
                <div className={`${STYLES.card} p-5 flex flex-col justify-between`}>
                    <div>
                        {renderTableCardHeader('feedback', `반영 완료 ${feedbackStats.done} / ${feedbackStats.total}건 (${feedbackStats.pct}%)`)}
                        <div className="mb-3">
                            <div className="w-full h-2 rounded-full bg-[#F5F5F7] overflow-hidden">
                                <div style={{ width: `${feedbackStats.pct}%` }} className="h-full rounded-full bg-[#14B8A6] transition-all duration-300"></div>
                            </div>
                        </div>
                        <MiniBarList items={feedbackStats.bars} />
                    </div>
                    {renderFooterLink('feedback')}
                </div>
            </div>
        </div>
    );
});
