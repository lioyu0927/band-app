import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from '../components/Icon.jsx';
import { LinkifiedText } from '../components/Common.jsx';
import { STYLES, helpers } from '../utils/helpers.js';

export const ChatRoomView = React.memo(({ serverName, ownerName = '', isLiveConnected = true, messages, chatReadMap = {}, onSendMessage, currentUserName }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages]);

    // 인스타 DM 스타일: 각 멤버가 마지막으로 읽은 메시지 인덱스에 이름 표시
    const readersByMsgIdx = useMemo(() => {
        const map = {};
        if (!Array.isArray(messages) || messages.length === 0) return map;
        Object.entries(chatReadMap || {}).forEach(([reader, rawTime]) => {
            if (!reader || reader === currentUserName) return;
            const readAt = Number(rawTime) || 0;
            if (readAt <= 0) return;
            let lastIdx = -1;
            for (let i = messages.length - 1; i >= 0; i--) {
                const msgTime = Number(messages[i]?.time) || 0;
                if (msgTime > 0 && msgTime <= readAt) {
                    lastIdx = i;
                    break;
                }
            }
            if (lastIdx >= 0 && messages[lastIdx]?.sender !== reader) {
                if (!map[lastIdx]) map[lastIdx] = [];
                map[lastIdx].push(reader);
            }
        });
        return map;
    }, [messages, chatReadMap, currentUserName]);

    const handleSend = () => {
        if (!text.trim()) return;
        const sent = onSendMessage(text.trim());
        if (sent !== false) setText('');
    };

    return (
        <section className="max-w-[780px] mx-2.5 sm:mx-auto h-[calc(100dvh-146px)] md:h-[78vh] flex flex-col apple-glass rounded-2xl overflow-hidden my-2.5 md:my-6 animate-fade-in">
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-black/[0.06] bg-white flex items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5 min-w-0">
                    <span
                        className={`w-2 h-2 rounded-full shrink-0 ${isLiveConnected ? 'bg-[#10B981] animate-pulse' : 'bg-amber-400'}`}
                        title={isLiveConnected ? '실시간 연결됨' : '재연결 중'}
                        aria-hidden="true"
                    ></span>
                    <h2 className="font-semibold text-base text-[#1D1D1F] truncate tracking-tight">
                        {serverName ? `${serverName} 채팅` : '팀 실시간 채팅'}
                    </h2>
                </div>
                <span className="text-xs text-[#86868B] tabular-nums shrink-0">
                    메시지 {messages.length}
                </span>
            </div>

            <div ref={scrollRef} className="flex-grow overflow-y-auto p-4 sm:p-6 space-y-3 custom-scrollbar bg-[#FAFAFC]">
                {messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm font-normal text-[#86868B]">
                        첫 메시지를 남겨 대화를 시작해 보세요.
                    </div>
                ) : messages.map((m, i) => {
                    const isMineMsg = Boolean(currentUserName && m.sender === currentUserName);
                    const timeStr = m.time ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                    const readers = readersByMsgIdx[i] || [];
                    const readersLabel = readers.length > 3
                        ? `${readers.slice(0, 2).join(', ')} 외 ${readers.length - 2}명`
                        : readers.join(', ');
                    const msgDateKey = m.time ? helpers.formatDateKey(new Date(m.time)) : '';
                    const prevDateKey = i > 0 && messages[i - 1]?.time ? helpers.formatDateKey(new Date(messages[i - 1].time)) : '';
                    const showDateDivider = Boolean(msgDateKey && msgDateKey !== prevDateKey);

                    return (
                        <React.Fragment key={m.id || i}>
                            {showDateDivider && (
                                <div className="flex items-center justify-center py-2">
                                    <span className="px-3 py-0.5 rounded-full bg-black/[0.05] text-[11px] font-medium text-[#6E6E73] tabular-nums">
                                        {helpers.formatKoreanDate(msgDateKey)}
                                    </span>
                                </div>
                            )}
                            <div className={`flex flex-col animate-msg-pop ${isMineMsg ? 'items-end' : 'items-start'}`}>
                                {!isMineMsg && (
                                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E6E73] mb-1 ml-2">
                                        {ownerName && m.sender === ownerName && <Icon name="crown" className="w-3 h-3 text-amber-500" />}
                                        <span>{m.sender}</span>
                                    </div>
                                )}
                                <div className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[75%] ${isMineMsg ? 'flex-row-reverse' : 'flex-row'}`}>
                                    <div className={`px-3.5 py-2 rounded-2xl ${
                                        isMineMsg
                                            ? 'bg-[#6EE7B7] text-[#052E1E] rounded-br-sm font-medium'
                                            : 'bg-[#EFEFF4] text-[#1D1D1F] rounded-bl-sm'
                                    }`}>
                                        <div className="text-sm leading-relaxed break-words">
                                            <LinkifiedText text={m.text} />
                                        </div>
                                    </div>
                                    {timeStr && <span className="text-[11px] text-[#86868B] leading-none tabular-nums shrink-0 pb-1">{timeStr}</span>}
                                </div>
                                {readers.length > 0 && (
                                    <div className="w-full flex justify-end mt-1 pr-1">
                                        <span className="text-[11px] text-[#86868B] font-normal">
                                            읽음 · {readersLabel}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </React.Fragment>
                    );
                })}
            </div>

            <div className="p-3 sm:p-4 bg-white border-t border-black/[0.06] flex items-center space-x-2">
                <input
                    type="text"
                    aria-label="채팅 메시지 입력"
                    maxLength={500}
                    className={`${STYLES.input} rounded-xl px-4`}
                    placeholder={currentUserName ? '메시지 입력...' : '로그인 후 메시지를 보낼 수 있습니다...'}
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSend(); } }}
                />
                <button
                    type="button"
                    onClick={handleSend}
                    title="메시지 전송"
                    aria-label="메시지 전송"
                    className="touch-target bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] px-4 sm:px-5 py-2.5 rounded-xl transition-all active:scale-95 flex items-center justify-center space-x-1.5 font-semibold text-sm shrink-0"
                >
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});
