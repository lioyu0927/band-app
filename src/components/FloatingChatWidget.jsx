import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from './Icon.jsx';
import { LinkifiedText } from './Common.jsx';
import { helpers } from '../utils/helpers.js';

export const FloatingChatWidget = React.memo(({
    serverName = '',
    ownerName = '',
    currentView = 'home',
    selectedDate = '',
    messages = [],
    chatReadMap = {},
    lastReadChatAt = 0,
    unreadCount = 0,
    currentUserName = '',
    liftedForFab = false,
    liftedForPlayer = false,
    onSendMessage,
    onMarkRead,
    onOpenFullChat
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [isTall, setIsTall] = useState(false);
    const [text, setText] = useState('');
    const [previewToast, setPreviewToast] = useState(null);
    const [bubblePos, setBubblePos] = useState({ side: 'right', bottomOffset: 0 });
    const scrollRef = useRef(null);
    const latestMsgTime = Number(messages[messages.length - 1]?.time) || 0;
    const prevLatestTimeRef = useRef(latestMsgTime);
    const previewTimerRef = useRef(null);
    const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, startOffset: 0 });

    const visibleMessages = useMemo(() => (messages || []).slice(-80), [messages]);
    const readersByMsgIdx = useMemo(() => {
        const map = {};
        if (visibleMessages.length === 0) return map;
        Object.entries(chatReadMap || {}).forEach(([reader, rawTime]) => {
            if (!reader || reader === currentUserName) return;
            const readAt = Number(rawTime) || 0;
            if (readAt <= 0) return;
            let lastIdx = -1;
            for (let i = visibleMessages.length - 1; i >= 0; i--) {
                const msgTime = Number(visibleMessages[i]?.time) || 0;
                if (msgTime > 0 && msgTime <= readAt) {
                    lastIdx = i;
                    break;
                }
            }
            if (lastIdx >= 0 && visibleMessages[lastIdx]?.sender !== reader) {
                if (!map[lastIdx]) map[lastIdx] = [];
                map[lastIdx].push(reader);
            }
        });
        return map;
    }, [visibleMessages, chatReadMap, currentUserName]);

    // /chat 전체화면 진입 시 플로팅 위젯 자동 닫기
    useEffect(() => {
        if (currentView === 'chat' && isOpen) {
            setIsOpen(false);
        }
    }, [currentView, isOpen]);

    // 열려 있을 때 스크롤 하단 고정 & 읽음 처리
    useEffect(() => {
        if (!isOpen) return;
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
        if (onMarkRead) onMarkRead();
    }, [isOpen, latestMsgTime, onMarkRead]);

    // 접혀 있을 때 새 메시지 미리보기 팝업 (이미 읽은 메시지·초기 로드 제외)
    useEffect(() => {
        if (latestMsgTime > prevLatestTimeRef.current) {
            const latest = messages[messages.length - 1];
            const isAlreadyRead = lastReadChatAt > 0 && latestMsgTime <= lastReadChatAt;
            const isRecent = Math.abs(Date.now() - latestMsgTime) < 30000;
            if (
                prevLatestTimeRef.current > 0 &&
                !isAlreadyRead &&
                isRecent &&
                !isOpen &&
                currentView !== 'chat' &&
                latest &&
                latest.sender &&
                latest.sender !== currentUserName
            ) {
                setPreviewToast(latest);
                if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
                previewTimerRef.current = setTimeout(() => setPreviewToast(null), 3200);
            }
        }
        prevLatestTimeRef.current = latestMsgTime;
    }, [latestMsgTime, messages, lastReadChatAt, isOpen, currentView, currentUserName]);

    useEffect(() => () => {
        if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    }, []);

    if (currentView === 'chat') return null;

    const handleSend = () => {
        const trimmed = text.trim();
        if (!trimmed) return;
        const sent = onSendMessage(trimmed);
        if (sent !== false) {
            setText('');
            if (onMarkRead) onMarkRead();
        }
    };

    const handleQuickShareDate = () => {
        if (!selectedDate) return;
        const label = helpers.formatKoreanDate(selectedDate);
        onSendMessage(`📅 ${label} 합주 가능하신가요?`);
    };

    // 버블 드래그 (좌/우 스냅 & 높이 조절)
    const handleBubblePointerDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        dragRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startY: e.clientY,
            startOffset: bubblePos.bottomOffset
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const baseBottomPx = liftedForPlayer && liftedForFab ? 298 : liftedForPlayer ? 250 : liftedForFab ? 136 : 82;

    const handleBubblePointerMove = (e) => {
        const st = dragRef.current;
        if (!st.active) return;
        const dx = e.clientX - st.startX;
        const dy = e.clientY - st.startY;
        if (Math.hypot(dx, dy) > 6) st.moved = true;
        if (!st.moved) return;
        const maxBottom = Math.max(80, (window.innerHeight || 700) - 110);
        const minOffset = 16 - baseBottomPx;
        const maxOffset = Math.max(minOffset, maxBottom - baseBottomPx);
        const nextOffset = Math.max(minOffset, Math.min(maxOffset, st.startOffset - dy));
        const nextSide = e.clientX < window.innerWidth / 2 ? 'left' : 'right';
        setBubblePos({ side: nextSide, bottomOffset: nextOffset });
    };

    const handleBubblePointerUp = () => {
        const st = dragRef.current;
        if (!st.active) return;
        const wasMoved = st.moved;
        st.active = false;
        st.moved = false;
        if (!wasMoved) {
            setPreviewToast(null);
            setIsOpen(true);
        }
    };

    const handleBubblePointerCancel = () => {
        dragRef.current.active = false;
        dragRef.current.moved = false;
    };

    const computedBottom = `calc(${Math.max(16, baseBottomPx + bubblePos.bottomOffset)}px + env(safe-area-inset-bottom, 0px))`;

    if (!isOpen) {
        return (
            <div
                data-no-ptr="true"
                className={`fixed z-[75] flex items-center gap-2 select-none ${bubblePos.side === 'left' ? 'left-4 flex-row-reverse' : 'right-4 flex-row'}`}
                style={{ bottom: computedBottom }}
            >
                {previewToast && (
                    <button
                        type="button"
                        onClick={() => { setPreviewToast(null); setIsOpen(true); }}
                        className="max-w-[210px] px-3 py-2 rounded-2xl bg-[#1D1D1F]/92 backdrop-blur-xl text-white text-left shadow-xl animate-msg-pop"
                    >
                        <div className="text-[10px] font-semibold text-[#6EE7B7] truncate">{previewToast.sender}</div>
                        <div className="text-xs truncate mt-0.5">{previewToast.text}</div>
                    </button>
                )}
                <button
                    type="button"
                    onPointerDown={handleBubblePointerDown}
                    onPointerMove={handleBubblePointerMove}
                    onPointerUp={handleBubblePointerUp}
                    onPointerCancel={handleBubblePointerCancel}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setPreviewToast(null);
                            setIsOpen(true);
                        }
                    }}
                    aria-label={`실시간 채팅 열기${unreadCount > 0 ? ` (안 읽은 메시지 ${unreadCount}개)` : ''}`}
                    title="실시간 채팅 버블 (드래그 이동 · 클릭 열기)"
                    className="relative w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-[#1D1D1F] hover:bg-[#333336] text-[#6EE7B7] shadow-xl shadow-black/20 border border-white/15 flex items-center justify-center transition-transform active:scale-95 touch-none cursor-grab active:cursor-grabbing"
                >
                    <Icon name="message-circle" className="w-5 h-5" />
                    {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-[#10B981] text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-[#F5F5F7]">
                            {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                    )}
                </button>
            </div>
        );
    }

    return (
        <aside
            data-no-ptr="true"
            aria-label="실시간 미니 채팅"
            className={`fixed z-[85] inset-x-2.5 sm:inset-x-auto sm:right-5 bottom-[calc(4.4rem+env(safe-area-inset-bottom,0px))] md:bottom-5 sm:w-[360px] flex flex-col rounded-2xl bg-white/95 backdrop-blur-2xl border border-black/[0.1] shadow-2xl shadow-black/[0.16] overflow-hidden animate-zoom-in ${
                isTall ? 'h-[74dvh] sm:h-[560px]' : 'h-[45dvh] sm:h-[460px]'
            }`}
        >
            {/* 헤더 */}
            <div className="px-3.5 py-2.5 bg-white/90 border-b border-black/[0.06] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center space-x-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
                    <span className="text-xs sm:text-sm font-semibold text-[#1D1D1F] truncate">
                        {serverName ? `${serverName} 채팅` : '실시간 채팅'}
                    </span>
                    <span className="text-[10px] text-[#86868B] tabular-nums shrink-0">{messages.length}</span>
                </div>
                <div className="flex items-center space-x-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => setIsTall(p => !p)}
                        aria-label={isTall ? '채팅창 높이 줄이기' : '채팅창 높이 키우기'}
                        title={isTall ? '높이 줄이기' : '높이 키우기'}
                        className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors"
                    >
                        <Icon name={isTall ? 'minimize-2' : 'maximize-2'} className="w-3.5 h-3.5" />
                    </button>
                    {onOpenFullChat && (
                        <button
                            type="button"
                            onClick={() => { setIsOpen(false); onOpenFullChat(); }}
                            aria-label="채팅 전체화면으로 이동"
                            title="전체화면 채팅"
                            className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors"
                        >
                            <Icon name="external-link" className="w-3.5 h-3.5" />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        aria-label="채팅 버블로 접기"
                        title="버블로 접기"
                        className="p-1.5 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-black/[0.05] transition-colors"
                    >
                        <Icon name="x" className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {/* 메시지 영역 */}
            <div ref={scrollRef} className="flex-grow overflow-y-auto p-3 space-y-2 custom-scrollbar bg-[#FAFAFC]">
                {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-4 text-xs text-[#86868B] space-y-1">
                        <p>다른 화면을 보면서 바로 대화해 보세요.</p>
                        <p className="text-[11px]">캘린더 일정도 동시에 확인할 수 있습니다.</p>
                    </div>
                ) : (
                    visibleMessages.map((m, idx) => {
                        const isMine = Boolean(currentUserName && m.sender === currentUserName);
                        const isSenderOwner = Boolean(ownerName && m.sender === ownerName);
                        const readers = readersByMsgIdx[idx] || [];
                        const readersLabel = readers.length > 3
                            ? `${readers.slice(0, 2).join(', ')} 외 ${readers.length - 2}명`
                            : readers.join(', ');
                        const timeStr = m.time
                            ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
                            : '';
                        return (
                            <div key={m.id || idx} className={`flex flex-col animate-msg-pop ${isMine ? 'items-end' : 'items-start'}`}>
                                {!isMine && (
                                    <div className="inline-flex items-center gap-1 text-[10px] font-medium text-[#6E6E73] mb-0.5 ml-1.5">
                                        {isSenderOwner && <Icon name="crown" className="w-2.5 h-2.5 text-amber-500" />}
                                        <span>{m.sender}</span>
                                    </div>
                                )}
                                <div className={`flex items-end gap-1 max-w-[86%] ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                                    <div className={`px-3 py-1.5 rounded-2xl text-xs leading-relaxed break-words ${
                                        isMine
                                            ? 'bg-[#6EE7B7] text-[#052E1E] rounded-br-sm font-medium'
                                            : 'bg-[#EFEFF4] text-[#1D1D1F] rounded-bl-sm'
                                    }`}>
                                        <LinkifiedText text={m.text} />
                                    </div>
                                    {timeStr && <span className="text-[10px] text-[#86868B] leading-none tabular-nums shrink-0 pb-0.5">{timeStr}</span>}
                                </div>
                                {readers.length > 0 && (
                                    <div className="w-full flex justify-end mt-0.5 pr-1">
                                        <span className="text-[10px] text-[#86868B]">읽음 · {readersLabel}</span>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            {/* 입력창 + 캘린더 날짜 빠른 공유 */}
            <div className="p-2.5 bg-white border-t border-black/[0.06] flex items-center gap-1.5 shrink-0">
                {currentView === 'schedule' && selectedDate && (
                    <button
                        type="button"
                        onClick={handleQuickShareDate}
                        title={`${helpers.formatKoreanDate(selectedDate)} 날짜 채팅으로 공유`}
                        aria-label="선택한 날짜 채팅으로 공유"
                        className="p-2 rounded-xl bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#047857] shrink-0 transition-colors"
                    >
                        <Icon name="calendar-days" className="w-4 h-4" />
                    </button>
                )}
                <input
                    type="text"
                    aria-label="미니 채팅 메시지 입력"
                    maxLength={500}
                    className="flex-1 min-w-0 bg-[#F5F5F7] border border-black/[0.08] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#1D1D1F] focus:border-[#10B981] focus:bg-white outline-none transition-all placeholder:text-[#86868B]"
                    placeholder={currentUserName ? '메시지 입력...' : '로그인 후 채팅 가능'}
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            handleSend();
                        }
                    }}
                />
                <button
                    type="button"
                    onClick={handleSend}
                    aria-label="전송"
                    className="p-2 rounded-xl bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] shrink-0 transition-all active:scale-95"
                >
                    <Icon name="send" className="w-4 h-4" />
                </button>
            </div>
        </aside>
    );
});
