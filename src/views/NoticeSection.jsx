import React, { useState, useMemo, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader, LinkifiedText } from '../components/Common.jsx';
import { EditNoticeModal } from '../components/Modals.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

const groupComments = (rawComments) => {
    const list = Array.isArray(rawComments) ? rawComments : [];
    const topIds = new Set(list.filter(c => !c.parentId).map(c => String(c.id)));
    const topLevel = [];
    const repliesByParent = {};
    list.forEach(c => {
        if (c.parentId && topIds.has(String(c.parentId))) {
            const pid = String(c.parentId);
            if (!repliesByParent[pid]) repliesByParent[pid] = [];
            repliesByParent[pid].push(c);
        } else {
            topLevel.push(c);
        }
    });
    return { topLevel, repliesByParent };
};

export const NoticeSection = React.memo(({
    notices,
    currentUser,
    isServerOwner = false,
    ownerName = '',
    focusTarget = null,
    onAddNotice,
    onAddComment,
    onDeleteComment,
    onOpenComments,
    onDeleteNotice,
    onEditNotice,
    onTogglePinNotice
}) => {
    const [editingNotice, setEditingNotice] = useState(null);
    const [openCommentIds, setOpenCommentIds] = useState({});
    const [commentDrafts, setCommentDrafts] = useState({});
    const [replyTargets, setReplyTargets] = useState({});
    const [highlightedId, setHighlightedId] = useState(null);

    useEffect(() => {
        if (!focusTarget || focusTarget.view !== 'notices' || !focusTarget.targetId) return;
        const tid = String(focusTarget.targetId);
        setOpenCommentIds(prev => ({ ...prev, [tid]: true }));
        setHighlightedId(tid);
        const scrollTimer = setTimeout(() => {
            const el = document.getElementById(`notice-card-${tid}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
        const clearTimer = setTimeout(() => setHighlightedId(null), 3200);
        return () => {
            clearTimeout(scrollTimer);
            clearTimeout(clearTimer);
        };
    }, [focusTarget]);

    const sortedNotices = useMemo(() => {
        return [...(notices || [])].sort((a, b) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
        });
    }, [notices]);

    useEffect(() => {
        if (!onOpenComments) return;
        Object.entries(openCommentIds).forEach(([id, open]) => {
            if (open) onOpenComments(id);
        });
    }, [openCommentIds, notices, onOpenComments]);

    const toggleComments = (id) => {
        setOpenCommentIds(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const submitNoticeComment = (noticeId) => {
        const text = (commentDrafts[noticeId] || '').trim();
        if (!text) return;
        const replyTarget = replyTargets[noticeId] || null;
        onAddComment(noticeId, text, replyTarget, () => {
            setCommentDrafts(prev => ({ ...prev, [noticeId]: '' }));
            setReplyTargets(prev => ({ ...prev, [noticeId]: null }));
        });
    };

    return (
        <section className="animate-fade-in pb-10">
            <SectionHeader
                title="공지사항 · 게시판"
                action={
                    <button onClick={onAddNotice} className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}>
                        <Icon name="plus" className="w-4 h-4" />
                        <span>새 글쓰기</span>
                    </button>
                }
            />
            {sortedNotices.length === 0 ? (
                <div className={`${STYLES.card} p-12 text-center`}>
                    <p className="text-[#6E6E73] text-sm font-normal mb-5">아직 등록된 소식이 없습니다. 첫 공지나 게시글을 남겨보세요.</p>
                    <button onClick={onAddNotice} className={`${STYLES.buttonAccent} px-6 py-3`}>첫 소식 작성하기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {sortedNotices.map((n, nIdx) => {
                        const rawComments = Array.isArray(n.comments) ? n.comments : [];
                        const commentCount = rawComments.length;
                        const isOpen = Boolean(openCommentIds[n.id]);
                        const canManage = security.isOwner(n.author, currentUser) || isServerOwner;
                        const { topLevel, repliesByParent } = groupComments(rawComments);
                        const activeReply = replyTargets[n.id] || null;
                        const timeLabel = helpers.formatRelativeTime(n.createdAt);
                        const isHighlighted = highlightedId === String(n.id);

                        return (
                            <div
                                key={n.id}
                                id={`notice-card-${n.id}`}
                                style={{ '--stagger': nIdx }}
                                className={`${STYLES.card} stagger-item p-5 sm:p-7 flex flex-col justify-between ${n.pinned ? 'border-[#10B981]/35' : ''} ${isHighlighted ? 'animate-highlight-pulse' : ''}`}
                            >
                                <div>
                                    {n.pinned && (
                                        <div className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#047857] mb-2">
                                            <Icon name="pin" className="w-3 h-3" />
                                            <span>고정 공지</span>
                                        </div>
                                    )}
                                    <div className="flex flex-wrap justify-between items-start gap-3 mb-3">
                                        <div className="min-w-0">
                                            <h4 className="text-lg sm:text-xl font-semibold text-[#1D1D1F] tracking-tight">{n.title}</h4>
                                            {(n.author || timeLabel) && (
                                                <div className="text-xs text-[#86868B] mt-1">
                                                    {n.author ? `작성자 · ${n.author}` : ''}
                                                    {n.author && timeLabel ? ' · ' : ''}
                                                    {timeLabel}
                                                </div>
                                            )}
                                        </div>
                                        {canManage && (
                                            <div className="flex items-center space-x-1 shrink-0">
                                                {onTogglePinNotice && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onTogglePinNotice(n.id)}
                                                        className={`flex items-center space-x-1 px-2 py-1.5 text-xs font-medium rounded-lg transition-all ${
                                                            n.pinned
                                                                ? 'text-[#047857] bg-[#6EE7B7]/25 hover:bg-[#6EE7B7]/40'
                                                                : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]'
                                                        }`}
                                                        aria-label={n.pinned ? '상단 고정 해제' : '상단 고정'}
                                                        title={n.pinned ? '상단 고정 해제' : '상단 고정'}
                                                    >
                                                        <Icon name="pin" className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <button onClick={() => setEditingNotice(n)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] rounded-lg transition-all" aria-label="소식 수정" title="글 수정">
                                                    <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                    <span>수정</span>
                                                </button>
                                                <button onClick={() => onDeleteNotice(n.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 rounded-lg transition-all" aria-label="소식 삭제" title="글 삭제">
                                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                    <span>삭제</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-[#3A3A3C] text-sm font-normal leading-relaxed mb-6 whitespace-pre-line">
                                        <LinkifiedText text={n.content} />
                                    </p>
                                </div>

                                <div>
                                    <div className="flex items-center justify-between pt-3.5 border-t border-black/[0.06]">
                                        <button
                                            type="button"
                                            onClick={() => toggleComments(n.id)}
                                            className="flex items-center space-x-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                                        >
                                            <span>댓글 {commentCount}개</span>
                                            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            className="text-xs font-semibold text-[#047857] hover:underline"
                                            onClick={() => {
                                                setOpenCommentIds(prev => ({ ...prev, [n.id]: !prev[n.id] }));
                                                setReplyTargets(prev => ({ ...prev, [n.id]: null }));
                                            }}
                                        >
                                            {isOpen ? '닫기' : '+ 댓글 달기'}
                                        </button>
                                    </div>

                                    {isOpen && (
                                        <div className="mt-3.5 pt-3 border-t border-black/[0.05] space-y-3 animate-fade-in">
                                            {commentCount === 0 ? (
                                                <p className="text-xs text-[#86868B]">아직 댓글이 없습니다. 첫 댓글을 남겨보세요.</p>
                                            ) : (
                                                <div className="border-l-2 border-black/[0.08] pl-3.5 space-y-2.5">
                                                    {topLevel.map((c, idx) => {
                                                        const canDelComment = security.isOwner(c.name, currentUser) || isServerOwner;
                                                        const replies = repliesByParent[String(c.id)] || [];
                                                        const cTime = helpers.formatRelativeTime(c.time);
                                                        return (
                                                            <div key={c.id || (c.time ? `${c.time}-${idx}` : idx)} className="space-y-1.5">
                                                                <div className="text-xs flex items-start justify-between gap-2">
                                                                    <div className="min-w-0">
                                                                        <span className="font-semibold text-[#1D1D1F] mr-1.5">{c.name}</span>
                                                                        <LinkifiedText text={c.text} className="font-normal text-[#3A3A3C] break-words" />
                                                                        <div className="flex items-center space-x-2 mt-0.5 text-[11px] text-[#86868B]">
                                                                            {cTime && <span>{cTime}</span>}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setReplyTargets(prev => ({ ...prev, [n.id]: { parentId: String(c.id), replyTo: c.name } }))}
                                                                                className="font-medium hover:text-[#1D1D1F]"
                                                                            >
                                                                                답글
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    {canDelComment && onDeleteComment && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onDeleteComment(n.id, c.id)}
                                                                            aria-label="댓글 삭제"
                                                                            className="text-[#86868B] hover:text-[#FF3B30] shrink-0"
                                                                        >
                                                                            <Icon name="x" className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    )}
                                                                </div>

                                                                {replies.length > 0 && (
                                                                    <div className="pl-3.5 border-l border-black/[0.06] space-y-1.5">
                                                                        {replies.map((r, rIdx) => {
                                                                            const canDelReply = security.isOwner(r.name, currentUser) || isServerOwner;
                                                                            const rTime = helpers.formatRelativeTime(r.time);
                                                                            return (
                                                                                <div key={r.id || `${r.time || 0}-${rIdx}`} className="text-xs flex items-start justify-between gap-2">
                                                                                    <div className="min-w-0">
                                                                                        <span className="font-semibold text-[#1D1D1F] mr-1.5">{r.name}</span>
                                                                                        {r.replyTo && <span className="text-[#047857] font-medium mr-1">@{r.replyTo}</span>}
                                                                                        <LinkifiedText text={r.text} className="font-normal text-[#3A3A3C] break-words" />
                                                                                        <div className="flex items-center space-x-2 mt-0.5 text-[11px] text-[#86868B]">
                                                                                            {rTime && <span>{rTime}</span>}
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => setReplyTargets(prev => ({ ...prev, [n.id]: { parentId: String(c.id), replyTo: r.name } }))}
                                                                                                className="font-medium hover:text-[#1D1D1F]"
                                                                                            >
                                                                                                답글
                                                                                            </button>
                                                                                        </div>
                                                                                    </div>
                                                                                    {canDelReply && onDeleteComment && (
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => onDeleteComment(n.id, r.id)}
                                                                                            aria-label="답글 삭제"
                                                                                            className="text-[#86868B] hover:text-[#FF3B30] shrink-0"
                                                                                        >
                                                                                            <Icon name="x" className="w-3.5 h-3.5" />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {activeReply && (
                                                <div className="flex items-center justify-between text-[11px] text-[#047857] bg-[#6EE7B7]/20 px-2.5 py-1 rounded-lg">
                                                    <span className="inline-flex items-center space-x-1 truncate">
                                                        <Icon name="corner-down-right" className="w-3 h-3 shrink-0" />
                                                        <span>@{activeReply.replyTo}님에게 답글 남기는 중</span>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setReplyTargets(prev => ({ ...prev, [n.id]: null }))}
                                                        className="text-[#6E6E73] hover:text-[#1D1D1F] ml-2 shrink-0"
                                                    >
                                                        취소
                                                    </button>
                                                </div>
                                            )}

                                            <div className="flex items-center space-x-1.5">
                                                <input
                                                    type="text"
                                                    maxLength={500}
                                                    aria-label={`${n.title} 댓글 입력`}
                                                    className={`${STYLES.input} py-2 px-3 text-xs min-h-[38px] rounded-lg`}
                                                    placeholder={activeReply ? `@${activeReply.replyTo}님에게 답글...` : '댓글 남기기...'}
                                                    value={commentDrafts[n.id] || ''}
                                                    onChange={e => setCommentDrafts(prev => ({ ...prev, [n.id]: e.target.value }))}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                                            e.preventDefault();
                                                            submitNoticeComment(n.id);
                                                        }
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => submitNoticeComment(n.id)}
                                                    className="px-3 py-2 rounded-lg bg-[#6EE7B7] text-[#052E1E] text-xs font-semibold shrink-0 min-h-[38px] hover:bg-[#5EEAD4] transition-colors"
                                                >
                                                    등록
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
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
