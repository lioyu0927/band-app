import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { STYLES } from '../utils/helpers.js';

export const ChatPreview = React.memo(({ joinedRooms, messages, onEnterRoom, onSeeAll }) => (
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

export const ChatMainView = React.memo(({ rooms, joinedIds, onJoin, onEnter }) => (
    <section className="max-w-4xl mx-auto px-4 md:px-8 py-4 md:py-7 animate-fade-in">
        <SectionHeader title="팀 실시간 채팅" icon="message-circle" />
        <div className="grid gap-4 sm:gap-5">
            {rooms.map(room => (
                <div key={room.id} className={`${STYLES.card} p-5 md:p-7 flex flex-wrap gap-4 justify-between items-center`}>
                    <div className="flex items-center space-x-4 sm:space-x-5">
                        <div className="w-12 h-12 sm:w-14 sm:h-14 bg-[#6EE7B7]/12 border border-[#6EE7B7]/25 rounded-2xl flex items-center justify-center text-[#6EE7B7] text-xl font-semibold shrink-0">#</div>
                        <div>
                            <h4 className="font-medium text-lg sm:text-xl text-zinc-100">{room.name}</h4>
                            <p className="text-xs sm:text-sm text-zinc-400 font-normal">{room.description}</p>
                        </div>
                    </div>
                    {joinedIds.includes(room.id) ? (
                        <button onClick={() => onEnter(room.id)} className={`${STYLES.buttonAccent} px-7 py-2.5`}>입장하기</button>
                    ) : (
                        <button onClick={() => onJoin(room.id)} className={`${STYLES.buttonSecondary} px-7 py-2.5`}>채널 참여</button>
                    )}
                </div>
            ))}
        </div>
    </section>
));

export const ChatRoomView = React.memo(({ room, messages, onSendMessage, onBack, currentUserName }) => {
    const [text, setText] = useState('');
    const scrollRef = useRef();
    useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages]);

    const handleSend = () => {
        if (!text.trim() || !room) return;
        const sent = onSendMessage(room.id, text.trim());
        if (sent !== false) setText('');
    };

    return (
        <section className="max-w-3xl mx-3 sm:mx-auto h-[calc(100dvh-146px)] lg:h-[82vh] flex flex-col apple-glass rounded-3xl sm:rounded-[2rem] overflow-hidden my-3 lg:my-6 animate-fade-in">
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
                    const isMineMsg = currentUserName ? m.sender === currentUserName : m.sender === '나';
                    const timeStr = m.time ? new Date(m.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
                    return (
                        <div key={m.id || i} className={`flex flex-col ${isMineMsg ? 'items-end' : 'items-start'}`}>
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
                    maxLength={500}
                    className={`${STYLES.input} rounded-full px-5`}
                    placeholder={currentUserName ? '메시지 입력...' : '로그인 후 메시지를 보낼 수 있습니다...'}
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleSend(); } }}
                />
                <button onClick={handleSend} title="메시지 전송" aria-label="메시지 전송" className="touch-target bg-[#6EE7B7] text-[#042117] px-4 sm:px-5 py-2.5 rounded-full shadow-lg shadow-[#6EE7B7]/20 hover:bg-[#A7F3D0] transition-all active:scale-95 flex items-center justify-center space-x-1.5 font-semibold text-sm shrink-0">
                    <Icon name="send" className="w-4 h-4" />
                    <span className="hidden sm:inline">전송</span>
                </button>
            </div>
        </section>
    );
});
