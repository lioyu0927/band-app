import React, { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader } from '../components/Common.jsx';
import { EditNoticeModal } from '../components/Modals.jsx';
import { STYLES } from '../utils/helpers.js';
import { security } from '../utils/security.js';

export const NoticeSection = React.memo(({ notices, currentUser, onAddNotice, onAddComment, onDeleteComment, onDeleteNotice, onEditNotice }) => {
    const [editingNotice, setEditingNotice] = useState(null);
    const [openCommentIds, setOpenCommentIds] = useState({});

    const toggleComments = (id) => {
        setOpenCommentIds(prev => ({ ...prev, [id]: !prev[id] }));
    };

    return (
        <section className="animate-fade-in pb-10">
            <SectionHeader
                title="공지사항 · 게시판"
                icon="megaphone"
                action={
                    <button onClick={onAddNotice} className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}>
                        <Icon name="plus-circle" className="w-4 h-4" />
                        <span>새 글쓰기</span>
                    </button>
                }
            />
            {notices.length === 0 ? (
                <div className={`${STYLES.card} p-12 text-center`}>
                    <p className="text-[#A1A1A6] font-normal mb-5">아직 등록된 소식이 없습니다. 첫 공지나 게시글을 남겨보세요!</p>
                    <button onClick={onAddNotice} className={`${STYLES.buttonAccent} px-6 py-3`}>첫 소식 작성하기</button>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {notices.map(n => {
                        const commentCount = n.comments?.length || 0;
                        const isOpen = Boolean(openCommentIds[n.id]);
                        const canManage = security.isOwner(n.author, currentUser);
                        return (
                            <div key={n.id} className={`${STYLES.card} p-6 md:p-10 flex flex-col justify-between`}>
                                <div>
                                    <div className="flex flex-wrap justify-between items-start gap-3 mb-3">
                                        <div className="min-w-0">
                                            <h4 className="text-lg sm:text-xl md:text-2xl font-medium text-zinc-100">{n.title}</h4>
                                            {n.author && <div className="text-xs text-[#7A7A80] mt-1">작성자 · {n.author}</div>}
                                        </div>
                                        {canManage && (
                                            <div className="flex items-center space-x-1 shrink-0">
                                                <button onClick={() => setEditingNotice(n)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-all" aria-label="소식 수정" title="글 수정">
                                                    <Icon name="edit-3" className="w-3.5 h-3.5" />
                                                    <span>수정</span>
                                                </button>
                                                <button onClick={() => onDeleteNotice(n.id)} className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all" aria-label="소식 삭제" title="글 삭제">
                                                    <Icon name="trash-2" className="w-3.5 h-3.5" />
                                                    <span>삭제</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    <p className="text-zinc-400 font-normal leading-relaxed mb-8 whitespace-pre-line">{n.content}</p>
                                </div>
                                <div>
                                    <div className="flex items-center justify-between pt-5 border-t border-zinc-800">
                                        <button
                                            onClick={() => toggleComments(n.id)}
                                            className="flex items-center space-x-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
                                        >
                                            <span>댓글 {commentCount}개</span>
                                            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} className="w-3.5 h-3.5" />
                                        </button>
                                        <button className="text-xs font-medium text-zinc-200 hover:text-white hover:underline" onClick={() => { setOpenCommentIds(prev => ({ ...prev, [n.id]: true })); onAddComment(n.id); }}>
                                            + 댓글 작성
                                        </button>
                                    </div>
                                    {isOpen && (
                                        <div className="mt-4 pt-4 border-t border-zinc-800/70 space-y-2.5 animate-fade-in">
                                            {commentCount === 0 ? (
                                                <p className="text-xs text-zinc-500 font-medium">아직 댓글이 없습니다. 첫 댓글을 남겨보세요.</p>
                                            ) : n.comments.map((c, idx) => {
                                                const canDelComment = security.isOwner(c.name, currentUser);
                                                return (
                                                    <div key={c.id || (c.time ? `${c.time}-${idx}` : idx)} className="bg-zinc-950/70 border border-zinc-800 rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <span className="font-medium text-zinc-200 mr-2">{c.name}</span>
                                                            <span className="font-normal text-zinc-400 break-words">{c.text}</span>
                                                        </div>
                                                        {canDelComment && onDeleteComment && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onDeleteComment(n.id, idx)}
                                                                aria-label="댓글 삭제"
                                                                className="text-zinc-500 hover:text-[#FF453A] shrink-0"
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
