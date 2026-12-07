import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Icon } from '../components/Icon.jsx';
import { SectionHeader, LinkifiedText } from '../components/Common.jsx';
import { SongAddModal } from '../components/Modals.jsx';
import { STYLES, helpers } from '../utils/helpers.js';
import { security } from '../utils/security.js';

const groupSongComments = (rawComments) => {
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

export const SongSelectorView = React.memo(({
    songs,
    likedSongIds,
    dislikedSongIds = [],
    songDislikesMap = {},
    currentUser,
    isServerOwner = false,
    focusTarget = null,
    externalAddTrigger = 0,
    onConsumeAddTrigger,
    onRequestAddSong,
    onAddSong,
    onDeleteSong,
    onToggleLike,
    onToggleDislike,
    onAddSongComment,
    onDeleteSongComment,
    onOpenComments,
    onUpdateSongMeta,
    onPlayerOpenChange
}) => {
    const [isAdding, setIsAdding] = useState(false);
    const [openCommentIds, setOpenCommentIds] = useState({});
    const [commentDrafts, setCommentDrafts] = useState({});
    const [replyTargets, setReplyTargets] = useState({});
    const [highlightedId, setHighlightedId] = useState(null);
    const [heartPopId, setHeartPopId] = useState(null);
    const [activeSongId, setActiveSongId] = useState(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isLoadingAudio, setIsLoadingAudio] = useState(false);
    const [audioError, setAudioError] = useState('');
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [volume, setVolume] = useState(0.8);
    const [isMuted, setIsMuted] = useState(false);
    const audioRef = useRef(null);
    const heartPopTimerRef = useRef(null);
    const playRequestIdRef = useRef(0);

    const sortedSongs = useMemo(() => {
        return [...songs].sort((a, b) => {
            const scoreA = (Number(a.likes) || 0) - (Number(songDislikesMap?.[String(a.id)]) || 0);
            const scoreB = (Number(b.likes) || 0) - (Number(songDislikesMap?.[String(b.id)]) || 0);
            if (scoreB !== scoreA) return scoreB - scoreA;
            const likeDiff = (Number(b.likes) || 0) - (Number(a.likes) || 0);
            if (likeDiff !== 0) return likeDiff;
            return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
        });
    }, [songs, songDislikesMap]);

    const activeSong = useMemo(() => sortedSongs.find(s => s.id === activeSongId) || null, [sortedSongs, activeSongId]);

    useEffect(() => {
        if (onPlayerOpenChange) onPlayerOpenChange(Boolean(activeSong));
        return () => { if (onPlayerOpenChange) onPlayerOpenChange(false); };
    }, [activeSong, onPlayerOpenChange]);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.volume = isMuted ? 0 : volume;
    }, [volume, isMuted]);

    useEffect(() => {
        if (!activeSong && audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
        }
    }, [activeSong]);

    useEffect(() => {
        return () => {
            playRequestIdRef.current++;
            if (audioRef.current) audioRef.current.pause();
        };
    }, []);

    const playSongObject = useCallback(async (song) => {
        if (!song) return;
        const reqId = ++playRequestIdRef.current;
        setActiveSongId(song.id);
        setAudioError('');
        setCurrentTime(0);
        setDuration(0);

        let previewUrl = security.sanitizeHttpsUrl(song.previewUrl);
        if (!previewUrl) {
            setIsLoadingAudio(true);
            try {
                const found = await helpers.searchSongsItunes(`${song.artist} ${song.title}`, 3);
                if (reqId !== playRequestIdRef.current) return;
                const match = found.find(f => security.sanitizeHttpsUrl(f.previewUrl));
                if (match) {
                    previewUrl = security.sanitizeHttpsUrl(match.previewUrl);
                    onUpdateSongMeta(song.id, {
                        previewUrl,
                        artworkUrl: song.artworkUrl || match.artworkUrl,
                        album: song.album || match.album,
                        trackViewUrl: song.trackViewUrl || match.trackViewUrl
                    });
                }
            } catch {
                if (reqId !== playRequestIdRef.current) return;
            } finally {
                if (reqId === playRequestIdRef.current) setIsLoadingAudio(false);
            }
        }

        if (reqId !== playRequestIdRef.current) return;
        const audio = audioRef.current;
        if (!audio) return;

        if (!previewUrl) {
            audio.pause();
            audio.removeAttribute('src');
            setIsPlaying(false);
            setAudioError('이 곡은 미리듣기 음원이 제공되지 않습니다.');
            return;
        }

        if (audio.src !== previewUrl) {
            audio.src = previewUrl;
            audio.load();
        } else if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
        }
        audio.currentTime = 0;
        audio.volume = isMuted ? 0 : volume;
        try {
            await audio.play();
            if (reqId === playRequestIdRef.current) setIsPlaying(true);
        } catch (err) {
            if (reqId === playRequestIdRef.current) {
                setIsPlaying(false);
                if (err && err.name === 'NotAllowedError') {
                    setAudioError('브라우저 자동 재생이 제한되었습니다. 아래 재생 버튼을 눌러 주세요.');
                } else {
                    setAudioError('음원을 재생할 수 없습니다. 아래 재생 버튼을 다시 눌러 주세요.');
                }
            }
        }
    }, [isMuted, volume, onUpdateSongMeta]);

    const handleCardClick = (song) => {
        if (activeSongId === song.id && audioRef.current && audioRef.current.src) {
            if (isPlaying) {
                audioRef.current.pause();
                setIsPlaying(false);
            } else if (audioError) {
                setAudioError('');
                playSongObject(song);
            } else {
                audioRef.current.play().then(() => { setIsPlaying(true); setAudioError(''); }).catch(() => {
                    playSongObject(song);
                });
            }
            return;
        }
        playSongObject(song);
    };

    const togglePlayPause = () => {
        const audio = audioRef.current;
        if (!audio || !activeSong) return;
        if (!audio.src) {
            playSongObject(activeSong);
            return;
        }
        if (isPlaying) {
            audio.pause();
            setIsPlaying(false);
        } else {
            audio.play().then(() => { setIsPlaying(true); setAudioError(''); }).catch(() => {});
        }
    };

    const seekBy = (delta) => {
        const audio = audioRef.current;
        if (!audio || !duration) return;
        const next = Math.max(0, Math.min(duration, audio.currentTime + delta));
        audio.currentTime = next;
        setCurrentTime(next);
    };

    const handleSeekInput = (e) => {
        const val = Number(e.target.value);
        if (audioRef.current && audioRef.current.readyState > 0) {
            audioRef.current.currentTime = val;
            setCurrentTime(val);
        }
    };

    const playAdjacent = (step) => {
        if (sortedSongs.length === 0) return;
        const idx = sortedSongs.findIndex(s => s.id === activeSongId);
        const nextIdx = idx === -1 ? 0 : (idx + step + sortedSongs.length) % sortedSongs.length;
        playSongObject(sortedSongs[nextIdx]);
    };

    const closePlayer = () => {
        playRequestIdRef.current++;
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
        }
        setIsPlaying(false);
        setIsLoadingAudio(false);
        setActiveSongId(null);
        setAudioError('');
    };

    const openAddModal = useCallback(() => {
        if (!currentUser) {
            onRequestAddSong(() => {
                if (audioRef.current && isPlaying) {
                    audioRef.current.pause();
                    setIsPlaying(false);
                }
                setIsAdding(true);
            });
            return;
        }
        if (audioRef.current && isPlaying) {
            audioRef.current.pause();
            setIsPlaying(false);
        }
        setIsAdding(true);
    }, [currentUser, onRequestAddSong, isPlaying]);

    useEffect(() => {
        if (externalAddTrigger > 0) {
            openAddModal();
            if (onConsumeAddTrigger) onConsumeAddTrigger();
        }
    }, [externalAddTrigger]);

    useEffect(() => () => {
        if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
    }, []);

    useEffect(() => {
        if (!focusTarget || focusTarget.view !== 'songs' || !focusTarget.targetId) return;
        const tid = String(focusTarget.targetId);
        setOpenCommentIds(prev => ({ ...prev, [tid]: true }));
        setHighlightedId(tid);
        const scrollTimer = setTimeout(() => {
            const el = document.getElementById(`song-row-${tid}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
        const clearTimer = setTimeout(() => setHighlightedId(null), 3200);
        return () => {
            clearTimeout(scrollTimer);
            clearTimeout(clearTimer);
        };
    }, [focusTarget]);

    useEffect(() => {
        if (!onOpenComments) return;
        Object.entries(openCommentIds).forEach(([id, open]) => {
            if (open) onOpenComments(id);
        });
    }, [openCommentIds, songs, onOpenComments]);

    const toggleSongComments = (songId) => {
        setOpenCommentIds(prev => ({ ...prev, [songId]: !prev[songId] }));
    };

    const submitSongComment = (songId) => {
        const raw = (commentDrafts[songId] || '').trim();
        if (!raw || !onAddSongComment) return;
        const replyTarget = replyTargets[songId] || null;
        onAddSongComment(songId, raw, replyTarget, () => {
            setCommentDrafts(prev => ({ ...prev, [songId]: '' }));
            setReplyTargets(prev => ({ ...prev, [songId]: null }));
        });
    };

    const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

    return (
        <section className={`max-w-[1024px] mx-auto px-4 sm:px-6 py-6 md:py-10 animate-fade-in ${activeSong ? 'pb-12' : 'pb-10'}`}>
            <audio
                ref={audioRef}
                onTimeUpdate={() => audioRef.current && setCurrentTime(audioRef.current.currentTime)}
                onLoadedMetadata={() => audioRef.current && setDuration(audioRef.current.duration || 0)}
                onEnded={() => setIsPlaying(false)}
                onPause={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                onError={() => {
                    setIsPlaying(false);
                    setIsLoadingAudio(false);
                    setAudioError('음원을 불러오지 못했습니다. 다시 눌러 시도해 주세요.');
                }}
            />

            <SectionHeader
                title="합주곡 추천 · 투표"
                action={
                    <button onClick={openAddModal} className={`${STYLES.buttonAccent} px-5 py-2.5 flex items-center space-x-1.5`}>
                        <Icon name="plus" className="w-4 h-4" />
                        <span>곡 추천 올리기</span>
                    </button>
                }
            />

            {sortedSongs.length === 0 ? (
                <div className={`${STYLES.card} p-12 text-center`}>
                    <p className="text-[#6E6E73] text-sm font-normal mb-5">아직 추천된 곡이 없습니다. 합주하고 싶은 첫 곡을 올려보세요.</p>
                    <button onClick={openAddModal} className={`${STYLES.buttonAccent} px-6 py-3`}>첫 곡 추천하기</button>
                </div>
            ) : (
                <div className={`${STYLES.card} divide-y divide-black/[0.06]`}>
                    {sortedSongs.map((song, idx) => {
                        const isSelected = activeSongId === song.id;
                        const isLiked = likedSongIds.includes(song.id);
                        const isDisliked = dislikedSongIds.includes(song.id);
                        const dislikeCount = Math.max(0, Number(songDislikesMap?.[String(song.id)]) || 0);
                        const rank = idx + 1;
                        const canDelete = security.isOwner(song.recommendedBy, currentUser) || isServerOwner;
                        const safeArtwork = security.sanitizeHttpsUrl(song.artworkUrl);
                        const songComments = Array.isArray(song.comments) ? song.comments : [];
                        const isCommentsOpen = Boolean(openCommentIds[song.id]);
                        const isHighlighted = highlightedId === String(song.id);
                        return (
                            <div
                                key={song.id}
                                id={`song-row-${song.id}`}
                                className={`px-4 sm:px-5 py-3.5 transition-colors ${isSelected ? 'bg-[#6EE7B7]/12' : 'hover:bg-[#FAFAFC]'} ${isHighlighted ? 'animate-highlight-pulse' : ''}`}
                            >
                                <div
                                    role="button"
                                    tabIndex="0"
                                    onClick={() => handleCardClick(song)}
                                    onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCardClick(song); } }}
                                    aria-label={`${song.title} - ${song.artist}, 좋아요 ${song.likes || 0}개. 클릭하면 추천자 확인 및 자동 재생`}
                                    className="group flex items-center justify-between gap-3 cursor-pointer text-left"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span className={`w-5 text-xs sm:text-sm font-semibold tabular-nums text-center shrink-0 ${
                                            rank === 1 && (song.likes || 0) > 0 ? 'text-[#047857]' : 'text-[#86868B]'
                                        }`}>
                                            {rank}
                                        </span>
                                        <div className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-lg overflow-hidden bg-[#F5F5F7] border border-black/[0.06] shrink-0 flex items-center justify-center">
                                            {safeArtwork ? (
                                                <img src={safeArtwork} alt="" className="w-full h-full object-cover" />
                                            ) : (
                                                <Icon name="music" className="w-5 h-5 text-[#86868B]" />
                                            )}
                                            <div className={`absolute inset-0 flex items-center justify-center transition-opacity ${isSelected ? 'bg-black/35 opacity-100' : 'bg-black/25 opacity-0 group-hover:opacity-100'}`}>
                                                <div className="w-7 h-7 rounded-full bg-white text-[#1D1D1F] flex items-center justify-center shadow">
                                                    <Icon name={isSelected && isPlaying ? 'pause' : 'play'} className="w-3.5 h-3.5" />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <h3 className="text-sm sm:text-base font-semibold text-[#1D1D1F] truncate tracking-tight">{song.title}</h3>
                                                {isSelected && isPlaying && (
                                                    <span className="inline-flex items-end gap-[2px] h-3.5 shrink-0" aria-label="재생 중">
                                                        <span className="eq-bar eq-bar-1"></span>
                                                        <span className="eq-bar eq-bar-2"></span>
                                                        <span className="eq-bar eq-bar-3"></span>
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-[#6E6E73] font-normal truncate mt-0.5">
                                                {song.artist} · {song.recommendedBy}님 추천{song.memo ? ` · “${song.memo}”` : ''}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setHeartPopId(song.id);
                                                if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
                                                heartPopTimerRef.current = setTimeout(() => setHeartPopId(null), 400);
                                                onToggleLike(song.id);
                                            }}
                                            aria-pressed={isLiked}
                                            aria-label={isLiked ? '좋아요 취소' : '좋아요'}
                                            className={`touch-target flex items-center space-x-1 px-2 py-1.5 rounded-lg text-xs tabular-nums transition-colors hover:bg-[#F5F5F7] ${
                                                isLiked
                                                    ? 'text-[#047857] font-semibold'
                                                    : 'text-[#6E6E73] font-medium hover:text-[#1D1D1F]'
                                            }`}
                                        >
                                            <Icon
                                                name="heart"
                                                className={`w-4 h-4 transition-transform ${
                                                    isLiked ? 'fill-[#10B981] text-[#10B981] scale-110' : ''
                                                } ${heartPopId === song.id ? 'animate-heart-pop' : ''}`}
                                            />
                                            <span>{song.likes || 0}</span>
                                        </button>
                                        {onToggleDislike && (
                                            <button
                                                type="button"
                                                onClick={() => onToggleDislike(song.id)}
                                                aria-pressed={isDisliked}
                                                aria-label={isDisliked ? '싫어요 취소' : '싫어요'}
                                                className={`touch-target flex items-center space-x-1 px-2 py-1.5 rounded-lg text-xs tabular-nums transition-colors hover:bg-[#F5F5F7] ${
                                                    isDisliked
                                                        ? 'text-[#FF3B30] font-semibold'
                                                        : 'text-[#6E6E73] font-medium hover:text-[#1D1D1F]'
                                                }`}
                                            >
                                                <Icon
                                                    name="thumbs-down"
                                                    className={`w-3.5 h-3.5 transition-transform ${
                                                        isDisliked ? 'text-[#FF3B30] scale-110' : ''
                                                    }`}
                                                />
                                                <span>{dislikeCount}</span>
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => toggleSongComments(song.id)}
                                            aria-expanded={isCommentsOpen}
                                            aria-label={`댓글 ${songComments.length}개 ${isCommentsOpen ? '숨기기' : '보기'}`}
                                            className={`touch-target flex items-center space-x-1 px-2 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                                                isCommentsOpen
                                                    ? 'bg-black/[0.06] text-[#1D1D1F] font-semibold'
                                                    : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]'
                                            }`}
                                        >
                                            <Icon name="message-circle" className="w-3.5 h-3.5" />
                                            <span>{songComments.length}</span>
                                        </button>
                                        {canDelete && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (activeSongId === song.id) closePlayer();
                                                    onDeleteSong(song.id);
                                                }}
                                                aria-label="추천곡 삭제"
                                                title="곡 삭제"
                                                className="touch-target p-1.5 rounded-lg text-[#86868B] hover:text-[#FF3B30] hover:bg-[#FF3B30]/10 transition-colors flex items-center justify-center"
                                            >
                                                <Icon name="trash-2" className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {isCommentsOpen && (() => {
                                    const { topLevel, repliesByParent } = groupSongComments(songComments);
                                    const activeReply = replyTargets[song.id] || null;
                                    return (
                                        <div
                                            onClick={e => e.stopPropagation()}
                                            onKeyDown={e => e.stopPropagation()}
                                            className="mt-3 pl-8 sm:pl-9 space-y-2 animate-fade-in cursor-default"
                                        >
                                            <div className="flex items-center justify-between text-[11px] text-[#6E6E73]">
                                                <span className="font-medium">댓글 {songComments.length}개</span>
                                                <button
                                                    type="button"
                                                    onClick={() => toggleSongComments(song.id)}
                                                    className="text-[#86868B] hover:text-[#1D1D1F] transition-colors"
                                                >
                                                    숨기기
                                                </button>
                                            </div>

                                            {songComments.length === 0 ? (
                                                <p className="text-xs text-[#86868B] py-0.5">아직 댓글이 없습니다. 의견을 남겨보세요.</p>
                                            ) : (
                                                <div className="border-l-2 border-black/[0.08] pl-3 space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-0.5">
                                                    {topLevel.map((c, cIdx) => {
                                                        const canDel = security.isOwner(c.name, currentUser) || isServerOwner;
                                                        const replies = repliesByParent[String(c.id)] || [];
                                                        const cTime = helpers.formatRelativeTime(c.time);
                                                        return (
                                                            <div key={c.id || `${c.time || 0}-${cIdx}`} className="space-y-1.5">
                                                                <div className="text-xs flex items-start justify-between gap-2">
                                                                    <div className="min-w-0">
                                                                        <span className="font-semibold text-[#1D1D1F] mr-1.5">{c.name}</span>
                                                                        <LinkifiedText text={c.text} className="text-[#3A3A3C] break-words" />
                                                                        <div className="flex items-center space-x-2 mt-0.5 text-[11px] text-[#86868B]">
                                                                            {cTime && <span>{cTime}</span>}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setReplyTargets(prev => ({ ...prev, [song.id]: { parentId: String(c.id), replyTo: c.name } }))}
                                                                                className="font-medium hover:text-[#1D1D1F]"
                                                                            >
                                                                                답글
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    {canDel && onDeleteSongComment && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onDeleteSongComment(song.id, c.id)}
                                                                            aria-label="댓글 삭제"
                                                                            className="text-[#86868B] hover:text-[#FF3B30] shrink-0 p-0.5"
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
                                                                                        <LinkifiedText text={r.text} className="text-[#3A3A3C] break-words" />
                                                                                        <div className="flex items-center space-x-2 mt-0.5 text-[11px] text-[#86868B]">
                                                                                            {rTime && <span>{rTime}</span>}
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => setReplyTargets(prev => ({ ...prev, [song.id]: { parentId: String(c.id), replyTo: r.name } }))}
                                                                                                className="font-medium hover:text-[#1D1D1F]"
                                                                                            >
                                                                                                답글
                                                                                            </button>
                                                                                        </div>
                                                                                    </div>
                                                                                    {canDelReply && onDeleteSongComment && (
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => onDeleteSongComment(song.id, r.id)}
                                                                                            aria-label="답글 삭제"
                                                                                            className="text-[#86868B] hover:text-[#FF3B30] shrink-0 p-0.5"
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
                                                        onClick={() => setReplyTargets(prev => ({ ...prev, [song.id]: null }))}
                                                        className="text-[#6E6E73] hover:text-[#1D1D1F] ml-2 shrink-0"
                                                    >
                                                        취소
                                                    </button>
                                                </div>
                                            )}

                                            <div className="flex items-center space-x-1.5">
                                                <input
                                                    type="text"
                                                    maxLength={300}
                                                    aria-label={`${song.title} 댓글 입력`}
                                                    className={`${STYLES.input} py-2 px-3 text-xs min-h-[38px] rounded-lg`}
                                                    placeholder={activeReply ? `@${activeReply.replyTo}님에게 답글...` : '댓글 남기기...'}
                                                    value={commentDrafts[song.id] || ''}
                                                    onChange={e => setCommentDrafts(prev => ({ ...prev, [song.id]: e.target.value }))}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                                            e.preventDefault();
                                                            submitSongComment(song.id);
                                                        }
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => submitSongComment(song.id)}
                                                    className="px-3 py-2 rounded-lg bg-[#6EE7B7] text-[#052E1E] text-xs font-semibold shrink-0 min-h-[38px] hover:bg-[#5EEAD4] transition-colors"
                                                >
                                                    등록
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>
                        );
                    })}
                </div>
            )}

            {activeSong && (
                <div className="fixed bottom-[calc(4.6rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-3 right-3 z-40 pointer-events-none">
                    <div className="max-w-[780px] mx-auto apple-modal-panel rounded-2xl p-4 sm:px-6 sm:py-4 pointer-events-auto animate-fade-in">
                        <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center space-x-3 min-w-0">
                                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#F5F5F7] border border-black/[0.06] shrink-0 flex items-center justify-center">
                                        {security.sanitizeHttpsUrl(activeSong.artworkUrl) ? (
                                            <img src={security.sanitizeHttpsUrl(activeSong.artworkUrl)} alt="" className="w-full h-full object-cover" />
                                        ) : (
                                            <Icon name="music" className="w-5 h-5 text-[#86868B]" />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center space-x-1.5 min-w-0">
                                            <span className="text-sm font-semibold text-[#1D1D1F] truncate">{activeSong.title}</span>
                                            <span className="text-xs text-[#6E6E73] shrink-0">· {activeSong.recommendedBy}님 추천</span>
                                        </div>
                                        <div className="text-xs text-[#6E6E73] truncate mt-0.5">
                                            {activeSong.artist}{activeSong.memo ? ` · ${activeSong.memo}` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center space-x-1 shrink-0">
                                    {security.sanitizeHttpsUrl(activeSong.trackViewUrl) && (
                                        <a
                                            href={security.sanitizeHttpsUrl(activeSong.trackViewUrl)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="음원 상세 보기"
                                            aria-label="음원 상세 보기"
                                            className="touch-target p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center justify-center"
                                        >
                                            <Icon name="external-link" className="w-4 h-4" />
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={closePlayer}
                                        aria-label="플레이어 닫기"
                                        title="플레이어 닫기"
                                        className="touch-target p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center justify-center"
                                    >
                                        <Icon name="x" className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>

                            {audioError ? (
                                <p role="alert" className="text-xs text-[#FF3B30]">{audioError}</p>
                            ) : (
                                <div className="flex items-center space-x-3">
                                    <span className="text-xs text-[#6E6E73] tabular-nums w-9 text-right shrink-0">
                                        {helpers.formatAudioTime(currentTime)}
                                    </span>
                                    <input
                                        type="range"
                                        min="0"
                                        max={duration || 30}
                                        step="0.1"
                                        value={Math.min(currentTime, duration || 30)}
                                        onChange={handleSeekInput}
                                        disabled={!duration || isLoadingAudio}
                                        aria-label="재생 위치 조절"
                                        style={{ background: `linear-gradient(to right, #10B981 ${progressPct}%, rgba(0,0,0,0.1) ${progressPct}%)` }}
                                        className="apple-range flex-1 disabled:opacity-50"
                                    />
                                    <span className="text-xs text-[#6E6E73] tabular-nums w-9 shrink-0">
                                        {helpers.formatAudioTime(duration || 30)}
                                    </span>
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center space-x-1 sm:space-x-2">
                                    <button type="button" onClick={() => playAdjacent(-1)} aria-label="이전 곡" title="이전 곡" className="touch-target p-2 rounded-full text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center justify-center">
                                        <Icon name="skip-back" className="w-4 h-4" />
                                    </button>
                                    <button type="button" onClick={() => seekBy(-5)} aria-label="5초 뒤로" title="5초 뒤로" className="touch-target px-2.5 py-1.5 rounded-full text-xs text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center space-x-1">
                                        <Icon name="rotate-ccw" className="w-3.5 h-3.5" />
                                        <span className="tabular-nums">-5초</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={togglePlayPause}
                                        disabled={isLoadingAudio}
                                        aria-label={isPlaying ? '일시정지' : '재생'}
                                        className="w-10 h-10 rounded-xl bg-[#6EE7B7] hover:bg-[#5EEAD4] text-[#052E1E] flex items-center justify-center shadow-sm transition-transform active:scale-95 disabled:opacity-50"
                                    >
                                        <Icon name={isPlaying ? 'pause' : 'play'} className="w-5 h-5" />
                                    </button>
                                    <button type="button" onClick={() => seekBy(5)} aria-label="5초 앞으로" title="5초 앞으로" className="touch-target px-2.5 py-1.5 rounded-full text-xs text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center space-x-1">
                                        <span className="tabular-nums">+5초</span>
                                        <Icon name="rotate-cw" className="w-3.5 h-3.5" />
                                    </button>
                                    <button type="button" onClick={() => playAdjacent(1)} aria-label="다음 곡" title="다음 곡" className="touch-target p-2 rounded-full text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors flex items-center justify-center">
                                        <Icon name="skip-forward" className="w-4 h-4" />
                                    </button>
                                </div>

                                <div className="hidden sm:flex items-center space-x-2">
                                    <button type="button" onClick={() => setIsMuted(prev => !prev)} aria-label={isMuted ? '음소거 해제' : '음소거'} className="p-2 rounded-full text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition-colors">
                                        <Icon name={isMuted || volume === 0 ? 'volume-x' : 'volume-2'} className="w-4 h-4" />
                                    </button>
                                    <input
                                        type="range"
                                        min="0"
                                        max="1"
                                        step="0.05"
                                        value={isMuted ? 0 : volume}
                                        onChange={e => { setIsMuted(false); setVolume(Number(e.target.value)); }}
                                        aria-label="볼륨 조절"
                                        className="apple-range w-24"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {isAdding && (
                <SongAddModal
                    currentUserName={currentUser?.name || ''}
                    existingSongs={songs}
                    onClose={() => setIsAdding(false)}
                    onSave={(d) => { onAddSong(d); setIsAdding(false); }}
                />
            )}
        </section>
    );
});
