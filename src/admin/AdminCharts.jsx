import React, { useState, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES } from '../utils/helpers.js';

export const ADMIN_TABLES = [
    { id: 'servers', label: '서버', color: '#30D158' },
    { id: 'server_members', label: '멤버 계정', color: '#818CF8' },
    { id: 'reservations', label: '합주 예약', color: '#6366F1' },
    { id: 'coordinations', label: '일정 조율', color: '#10B981' },
    { id: 'songs', label: '추천곡', color: '#EC4899' },
    { id: 'notices', label: '소식통', color: '#F59E0B' },
    { id: 'messages', label: '채팅', color: '#06B6D4' },
    { id: 'traffic_logs', label: '트래픽 로그', color: '#A855F7' },
    { id: 'feedback', label: '사용자 의견함', color: '#6EE7B7' }
];

export const EVENT_TYPE_META = {
    page_view: { label: '페이지 조회', color: '#38BDF8' },
    server_enter: { label: '서버 입장', color: '#30D158' },
    server_create: { label: '서버 생성', color: '#10B981' },
    server_delete: { label: '서버 삭제', color: '#FF453A' },
    guest_login: { label: '게스트 로그인', color: '#818CF8' },
    reservation_add: { label: '예약 등록', color: '#6366F1' },
    reservation_edit: { label: '예약 수정', color: '#818CF8' },
    reservation_delete: { label: '예약 삭제', color: '#F87171' },
    coord_update: { label: '일정 체크', color: '#34D399' },
    song_add: { label: '곡 추천', color: '#EC4899' },
    song_like: { label: '곡 좋아요', color: '#F472B6' },
    song_delete: { label: '곡 삭제', color: '#FB7185' },
    notice_add: { label: '소식 등록', color: '#F59E0B' },
    comment_add: { label: '댓글 등록', color: '#FBBF24' },
    chat_send: { label: '채팅 전송', color: '#06B6D4' },
    user_feedback: { label: '사용자 의견', color: '#6EE7B7' },
    admin_ping: { label: '어드민 핑', color: '#A855F7' }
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
                        <span className={`inline-flex items-center space-x-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${isLive ? 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/35' : 'bg-white/[0.06] text-[#A1A1A6] border-white/[0.1]'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-[#30D158] animate-pulse' : 'bg-[#7A7A80]'}`}></span>
                            <span>{isLive ? 'LIVE · 2초 자동갱신' : '일시정지됨'}</span>
                        </span>
                        <h3 className="text-base sm:text-lg font-medium text-[#F5F5F7] tracking-tight">실시간 트래픽 & DB 응답속도</h3>
                    </div>
                    <p className="text-xs text-[#A1A1A6] mt-1">초록 영역: 실시간 이벤트 수 · 파란 선: DB 응답 지연(ms)</p>
                </div>
                <div className="flex items-center space-x-2">
                    <button type="button" onClick={onTestPing} className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#F5F5F7] transition-colors inline-flex items-center space-x-1.5">
                        <Icon name="zap" className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>테스트 핑</span>
                    </button>
                    <button type="button" onClick={onToggleLive} className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors inline-flex items-center space-x-1.5">
                        <Icon name={isLive ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                        <span>{isLive ? '정지' : '재개'}</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">최근 40초 이벤트</div>
                    <div className="text-lg font-semibold text-[#30D158] tabular-nums mt-0.5">{totalWindowEvents}건</div>
                </div>
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">현재 응답속도</div>
                    <div className="text-lg font-semibold text-sky-400 tabular-nums mt-0.5">{latest.latency}ms</div>
                </div>
                <div className="rounded-2xl apple-surface-2 px-3.5 py-2.5">
                    <div className="text-[11px] text-[#A1A1A6]">평균 응답속도</div>
                    <div className="text-lg font-semibold text-[#F5F5F7] tabular-nums mt-0.5">{avgLatency}ms</div>
                </div>
            </div>

            <div className="relative w-full overflow-hidden">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block select-none" role="img" aria-label="실시간 트래픽 및 응답속도 그래프">
                    <defs>
                        <linearGradient id="adminTrafficAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#30D158" stopOpacity="0.42" />
                            <stop offset="100%" stopColor="#30D158" stopOpacity="0.02" />
                        </linearGradient>
                    </defs>

                    {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                        const y = pad.top + plotH * (1 - ratio);
                        const evVal = Math.round(maxEvents * ratio);
                        const latVal = Math.round(maxLatency * ratio);
                        return (
                            <g key={idx}>
                                <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
                                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#7A7A80" fontSize="10">{evVal}</text>
                                <text x={width - pad.right + 6} y={y + 4} textAnchor="start" fill="#38BDF8" fillOpacity="0.75" fontSize="10">{latVal}ms</text>
                            </g>
                        );
                    })}

                    {eventAreaPath && <path d={eventAreaPath} fill="url(#adminTrafficAreaGrad)" />}
                    {eventLinePath && <path d={eventLinePath} fill="none" stroke="#30D158" strokeWidth="2.5" strokeLinecap="round" />}
                    {latLinePath && <path d={latLinePath} fill="none" stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" />}

                    {series.map((p, i) => {
                        const x = getX(i);
                        const showLabel = i === 0 || i === series.length - 1 || i % 4 === 0;
                        const isHover = hoverIdx === i;
                        return (
                            <g key={p.ts || i}>
                                {showLabel && <text x={x} y={height - 6} textAnchor="middle" fill="#7A7A80" fontSize="10">{p.label}</text>}
                                {isHover && <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} stroke="rgba(255,255,255,0.3)" strokeWidth="1" />}
                                <circle cx={x} cy={getEventY(p.events)} r={isHover ? 5 : 2.5} fill="#30D158" stroke="#060708" strokeWidth="1.5" />
                                <circle cx={x} cy={getLatY(p.latency)} r={isHover ? 4.5 : 2} fill="#38BDF8" stroke="#060708" strokeWidth="1.5" />
                                <rect x={x - plotW / (count * 2)} y={pad.top} width={plotW / count} height={plotH} fill="transparent" className="cursor-crosshair" onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)} />
                            </g>
                        );
                    })}
                </svg>

                {activePoint && (
                    <div className="mt-2 px-3.5 py-2 rounded-xl bg-black/50 border border-white/[0.12] flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className="text-[#A1A1A6]">시각 <strong className="text-[#F5F5F7]">{activePoint.label}</strong></span>
                        <span className="text-[#30D158]">이벤트 <strong>{activePoint.events}건</strong></span>
                        <span className="text-sky-400">DB 응답 <strong>{activePoint.latency}ms</strong></span>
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
                    <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">최근 12시간 트래픽 추이</h3>
                    <p className="text-xs text-[#A1A1A6] mt-0.5">시간대별 누적 이벤트 분포</p>
                </div>
                {hoverHour !== null && buckets[hoverHour] && (
                    <span className="text-xs font-medium text-[#30D158] bg-[#30D158]/15 border border-[#30D158]/30 px-2.5 py-1 rounded-full tabular-nums">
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
                            <div className={`text-[10px] tabular-nums mb-1 transition-opacity ${b.count > 0 || isHovered ? 'text-[#F5F5F7] opacity-100' : 'opacity-0'}`}>{b.count}</div>
                            <div className="w-full flex-1 flex items-end">
                                <div style={{ height: `${b.count === 0 ? 6 : pct}%` }} className={`w-full rounded-t-lg transition-all duration-300 ${isNow ? 'bg-gradient-to-t from-[#30D158]/70 to-[#30D158] shadow-lg shadow-[#30D158]/25' : b.count > 0 ? 'bg-gradient-to-t from-indigo-500/60 to-emerald-400/90 group-hover:brightness-125' : 'bg-white/[0.08] group-hover:bg-white/[0.16]'}`}></div>
                            </div>
                            <div className={`text-[10px] tabular-nums mt-2 ${isNow ? 'text-[#30D158] font-medium' : 'text-[#7A7A80]'}`}>{b.hour}h</div>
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
                <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">DB 테이블별 데이터 비중</h3>
                <p className="text-xs text-[#A1A1A6] mt-0.5">전체 테이블 레코드 분포</p>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-6">
                <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
                    <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" role="img" aria-label="DB 테이블 데이터 분포 도넛 차트">
                        <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="16" />
                        {segments.map(seg => (
                            <circle key={seg.id} cx="70" cy="70" r={radius} fill="none" stroke={seg.color} strokeWidth={hoveredId === seg.id ? 20 : 16} strokeDasharray={`${seg.dash} ${circumference}`} strokeDashoffset={seg.offset} className="transition-all duration-300 cursor-pointer" onMouseEnter={() => setHoveredId(seg.id)} onMouseLeave={() => setHoveredId(null)} />
                        ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                        <span className="text-[11px] text-[#A1A1A6]">{focused ? focused.label : '총 레코드'}</span>
                        <span className="text-xl font-semibold text-[#F5F5F7] tabular-nums">{focused ? focused.count : total}</span>
                    </div>
                </div>
                <div className="flex-1 w-full grid grid-cols-2 gap-2">
                    {items.map(it => {
                        const pct = total > 0 ? Math.round((it.count / total) * 100) : 0;
                        return (
                            <div key={it.id} onMouseEnter={() => setHoveredId(it.id)} onMouseLeave={() => setHoveredId(null)} className={`px-3 py-2 rounded-xl border transition-colors cursor-default ${hoveredId === it.id ? 'bg-white/[0.1] border-white/[0.2]' : 'bg-white/[0.03] border-white/[0.07]'}`}>
                                <div className="flex items-center justify-between gap-1.5">
                                    <span className="flex items-center space-x-1.5 min-w-0">
                                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: it.color }}></span>
                                        <span className="text-xs text-[#D1D1D6] truncate">{it.label}</span>
                                    </span>
                                    <span className="text-xs font-medium text-[#F5F5F7] tabular-nums shrink-0">{it.count}</span>
                                </div>
                                <div className="text-[10px] text-[#7A7A80] tabular-nums mt-0.5 text-right">{pct}%</div>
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
                    <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">서버별 활성도 비교</h3>
                    <p className="text-xs text-[#A1A1A6] mt-0.5">각 밴드 서버의 누적 데이터 구성</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#A1A1A6]">
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#6366F1]"></span><span>예약</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#10B981]"></span><span>조율</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#EC4899]"></span><span>곡</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#F59E0B]"></span><span>소식</span></span>
                    <span className="inline-flex items-center space-x-1"><span className="w-2 h-2 rounded-full bg-[#06B6D4]"></span><span>채팅</span></span>
                </div>
            </div>
            {rows.length === 0 ? (
                <p className="text-xs text-[#7A7A80] py-8 text-center">등록된 밴드 서버가 없습니다.</p>
            ) : (
                <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    {rows.map(r => {
                        const segs = [
                            { key: 'res', val: r.res, color: '#6366F1' },
                            { key: 'coord', val: r.coord, color: '#10B981' },
                            { key: 'songs', val: r.songs, color: '#EC4899' },
                            { key: 'notices', val: r.notices, color: '#F59E0B' },
                            { key: 'msgs', val: r.msgs, color: '#06B6D4' }
                        ];
                        return (
                            <div key={r.id} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-[#F5F5F7] truncate">{r.name}</span>
                                    <span className="text-[#A1A1A6] tabular-nums shrink-0 ml-2">{r.total}건</span>
                                </div>
                                <div className="w-full h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                                    {r.total === 0 ? <div className="w-1 bg-white/15"></div> : segs.filter(s => s.val > 0).map(s => (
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
                color: EVENT_TYPE_META[type]?.color || '#30D158'
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
    }, [trafficLogs]);

    return (
        <div className={`${STYLES.card} p-5 sm:p-6`}>
            <div className="mb-4">
                <h3 className="text-base font-medium text-[#F5F5F7] tracking-tight">이벤트 유형별 트래픽 비중</h3>
                <p className="text-xs text-[#A1A1A6] mt-0.5">가장 활발히 사용되는 기능 상위 6개</p>
            </div>
            {items.length === 0 ? (
                <p className="text-xs text-[#7A7A80] py-8 text-center">수집된 트래픽 이벤트가 아직 없습니다.</p>
            ) : (
                <div className="space-y-3">
                    {items.map(it => (
                        <div key={it.type} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-[#F5F5F7] font-medium">{it.label}</span>
                                <span className="text-[#A1A1A6] tabular-nums">{it.count}건 ({it.pct}%)</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                                <div style={{ width: `${Math.max(4, it.pct)}%`, backgroundColor: it.color }} className="h-full rounded-full transition-all duration-300"></div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
});
