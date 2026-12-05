import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '../components/Icon.jsx';
import { STYLES } from '../utils/helpers.js';

export const ChatRoomView = React.memo(({ serverName, messages, onSendMessage, currentUserName }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [messages]);

    const handleSend = () => {
        if (!text.trim()) return;
        const sent = onSendMessage(text.trim());
        if (sent !== false) setText('');
    };

    return (
        <section className="max-w-[780px] mx-3 sm:mx-auto h-[calc(100dvh-146px)] md:h-[78vh] flex flex-col apple-glass rounded-[24px] overflow-hidden my-3 md:my-6 animate-fade-in">
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-black/[0.06] bg-white flex items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" aria-hidden="true"></span>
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
                    const isMineMsg = currentUserName ? m.sender === currentUserName : m.sender === '나';
                    const timeStr = m.time ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                    return (
                        <div key={m.id || i} className={`flex flex-col ${isMineMsg ? 'items-end' : 'items-start'}`}>
                            {!isMineMsg && <div className="text-[11px] font-medium text-[#6E6E73] mb-1 ml-2">{m.sender}</div>}
                            <div className={`flex items-end gap-2 max-w-[85%] sm:max-w-[75%] ${isMineMsg ? 'flex-row-reverse' : 'flex-row'}`}>
                                <div className={`px-4 py-2.5 rounded-[20px] ${
                                    isMineMsg
                                        ? 'bg-[#6EE7B7] text-[#052E1E] rounded-br-md font-medium'
                                        : 'bg-white text-[#1D1D1F] rounded-bl-md border border-black/[0.06] shadow-sm'
                                }`}>
                                    <div className="text-sm leading-relaxed break-words">{m.text}</div>
                                </div>
                                {timeStr && <span className="text-[11px] text-[#86868B] tabular-nums shrink-0 pb-0.5">{timeStr}</span>}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="p-3 sm:p-4 bg-white border-t border-black/[0.06] flex items-center space-x-2">
                <input
                    type="text"
                    aria-label="채팅 메시지 입력"
                    maxLength={500}
                    className={`${STYLES.input} rounded-full px-5`}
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
                    className="touch-target bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] px-4 sm:px-5 py-2.5 rounded-full transition-all active:scale-95 flex items-center justify-center space-x-1.5 font-semibold text-sm shrink-0"
                >
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});
