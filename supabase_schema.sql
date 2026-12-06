-- ============================================================
-- 합주실 대시보드 Supabase 테이블 생성 SQL (v2 — Realtime + 멀티기기 계정 + 서버 잠금 + 작성자 권한)
-- 사용 방법: Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 클릭
-- ============================================================

-- 0. 밴드 서버(방) 테이블 (밴드별 독립 공간 + 선택적 입장 비밀번호 해시 + 프로필 사진/소개)
create table if not exists public.servers (
    id text primary key,
    code text not null unique,
    name text not null,
    avatar_url text not null default '',
    description text not null default '',
    passcode_salt text not null default '',
    passcode_hash text not null default '',
    created_at timestamptz default now()
);
alter table public.servers add column if not exists avatar_url text not null default '';
alter table public.servers add column if not exists description text not null default '';
alter table public.servers add column if not exists owner_name text not null default '';
alter table public.servers add column if not exists passcode_salt text not null default '';
alter table public.servers add column if not exists passcode_hash text not null default '';

-- 0.5. 서버별 멀티기기 게스트 계정 테이블 (Salted SHA-256 해시 저장)
create table if not exists public.server_members (
    id text primary key,
    server_id text not null,
    name text not null,
    salt text not null,
    password_hash text not null,
    created_at timestamptz default now(),
    unique (server_id, name)
);
create index if not exists idx_server_members_server_id on public.server_members(server_id);
alter table public.server_members add column if not exists role text not null default 'member';

-- 1. 합주실 예약 테이블 (캘린더 날짜 기반)
create table if not exists public.reservations (
    id text primary key,
    server_id text not null default 'default',
    date text not null default '',
    time text not null default '',
    day integer not null default 0,
    start_idx integer not null default 0,
    end_idx integer not null default 0,
    title text not null,
    name text not null,
    created_by text not null default '',
    color text not null,
    created_at timestamptz default now()
);
alter table public.reservations add column if not exists server_id text not null default 'default';
alter table public.reservations add column if not exists date text not null default '';
alter table public.reservations add column if not exists time text not null default '';
alter table public.reservations add column if not exists created_by text not null default '';

-- 2. 레거시 미사용 테이블 (권한 회수)
create table if not exists public.posts (
    id text primary key,
    title text not null,
    genre text not null,
    appeal text not null,
    instruments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);

-- 3. 아지트 소식통 (공지/게시글 + 댓글) 테이블
create table if not exists public.notices (
    id text primary key,
    server_id text not null default 'default',
    title text not null,
    content text not null,
    author text not null default '',
    comments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);
alter table public.notices add column if not exists server_id text not null default 'default';
alter table public.notices add column if not exists author text not null default '';

-- 4. 합주 일정 조율 테이블
create table if not exists public.coordinations (
    id text primary key,
    server_id text not null default 'default',
    name text not null,
    created_by text not null default '',
    members jsonb not null default '[]'::jsonb,
    slots jsonb not null default '{}'::jsonb,
    created_at timestamptz default now()
);
alter table public.coordinations add column if not exists server_id text not null default 'default';
alter table public.coordinations add column if not exists created_by text not null default '';

-- 5. 커뮤니티 채팅 메시지 테이블
create table if not exists public.messages (
    id text primary key,
    server_id text not null default 'default',
    room_id integer not null,
    sender text not null,
    text text not null,
    time bigint not null,
    created_at timestamptz default now()
);
alter table public.messages add column if not exists server_id text not null default 'default';

-- 6. 곡 선정 도우미 테이블
create table if not exists public.songs (
    id text primary key,
    server_id text not null default 'default',
    title text not null,
    artist text not null,
    album text not null default '',
    artwork_url text not null default '',
    preview_url text not null default '',
    track_view_url text not null default '',
    recommended_by text not null,
    memo text not null default '',
    likes integer not null default 0,
    comments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);
alter table public.songs add column if not exists server_id text not null default 'default';
alter table public.songs add column if not exists comments jsonb not null default '[]'::jsonb;

-- 7. 어드민 실시간 트래픽/활동 로그 테이블
create table if not exists public.traffic_logs (
    id text primary key,
    server_id text not null default '',
    event_type text not null,
    path text not null default '/',
    actor text not null default 'guest',
    detail text not null default '',
    created_at timestamptz default now()
);

-- 8. 사용자 의견함 (피드백/개선 제안) 테이블
create table if not exists public.feedback (
    id text primary key,
    server_id text not null default '',
    server_name text not null default '',
    category text not null default 'feature',
    mood text not null default '',
    author text not null default '익명',
    content text not null,
    page_path text not null default '/',
    device text not null default 'mobile',
    status text not null default 'open',
    created_at timestamptz default now()
);

-- 9. 참여 서버 활동 알림 (게시글·댓글·답글) 테이블
create table if not exists public.notifications (
    id text primary key,
    server_id text not null,
    server_name text not null default '',
    type text not null,
    actor text not null default '',
    target_user text not null default '',
    target_view text not null default 'notices',
    target_id text not null default '',
    title text not null default '',
    preview text not null default '',
    created_at timestamptz default now()
);

create index if not exists idx_reservations_server_id on public.reservations(server_id);
create index if not exists idx_notices_server_id on public.notices(server_id);
create index if not exists idx_coordinations_server_id on public.coordinations(server_id);
create index if not exists idx_messages_server_id on public.messages(server_id);
create index if not exists idx_songs_server_id on public.songs(server_id);
create index if not exists idx_traffic_logs_created_at on public.traffic_logs(created_at desc);
create index if not exists idx_feedback_created_at on public.feedback(created_at desc);
create index if not exists idx_notifications_server_id on public.notifications(server_id);
create index if not exists idx_notifications_created_at on public.notifications(created_at desc);

-- ============================================================
-- 곡 좋아요 동시성 안전 원자적 증감 RPC
-- ============================================================
create or replace function public.adjust_song_likes(p_song_id text, p_server_id text, p_delta integer)
returns integer
language plpgsql
security definer
as $$
declare
    v_likes integer;
begin
    update public.songs
    set likes = greatest(0, likes + greatest(-1, least(1, p_delta)))
    where id = p_song_id and server_id = p_server_id
    returning likes into v_likes;
    return coalesce(v_likes, 0);
end;
$$;

-- ============================================================
-- 권한 부여 및 RLS (Row Level Security) 정책
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.servers to anon, authenticated;
grant select, insert, update, delete on table public.server_members to anon, authenticated;
grant select, insert, update, delete on table public.reservations to anon, authenticated;
revoke all on table public.posts from anon, authenticated;
grant select, insert, update, delete on table public.notices to anon, authenticated;
grant select, insert, update, delete on table public.coordinations to anon, authenticated;
grant select, insert, update, delete on table public.messages to anon, authenticated;
grant select, insert, update, delete on table public.songs to anon, authenticated;
grant select, insert, update, delete on table public.traffic_logs to anon, authenticated;
grant select, insert, update, delete on table public.feedback to anon, authenticated;
grant select, insert, update, delete on table public.notifications to anon, authenticated;
grant execute on function public.adjust_song_likes(text, text, integer) to anon, authenticated;

alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.reservations enable row level security;
alter table public.posts enable row level security;
alter table public.notices enable row level security;
alter table public.coordinations enable row level security;
alter table public.messages enable row level security;
alter table public.songs enable row level security;
alter table public.traffic_logs enable row level security;
alter table public.feedback enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "public_all_servers" on public.servers;
create policy "public_all_servers" on public.servers for all using (true) with check (true);

drop policy if exists "public_all_server_members" on public.server_members;
create policy "public_all_server_members" on public.server_members for all using (true) with check (true);

drop policy if exists "public_all_reservations" on public.reservations;
create policy "public_all_reservations" on public.reservations for all using (true) with check (true);

drop policy if exists "public_all_posts" on public.posts;

drop policy if exists "public_all_notices" on public.notices;
create policy "public_all_notices" on public.notices for all using (true) with check (true);

drop policy if exists "public_all_coordinations" on public.coordinations;
create policy "public_all_coordinations" on public.coordinations for all using (true) with check (true);

drop policy if exists "public_all_messages" on public.messages;
create policy "public_all_messages" on public.messages for all using (true) with check (true);

drop policy if exists "public_all_songs" on public.songs;
create policy "public_all_songs" on public.songs for all using (true) with check (true);

drop policy if exists "public_all_traffic_logs" on public.traffic_logs;
create policy "public_all_traffic_logs" on public.traffic_logs for all using (true) with check (true);

drop policy if exists "public_all_feedback" on public.feedback;
create policy "public_all_feedback" on public.feedback for all using (true) with check (true);

drop policy if exists "public_all_notifications" on public.notifications;
create policy "public_all_notifications" on public.notifications for all using (true) with check (true);

-- ============================================================
-- 입력값 무결성 및 보안 제약조건 (악성 URL / 초대용량 DoS 차단)
-- ============================================================
do $$ begin alter table public.servers add constraint chk_servers_name_len check (char_length(name) between 1 and 60); exception when duplicate_object then null; end $$;
do $$ begin alter table public.servers add constraint chk_servers_avatar_len check (char_length(avatar_url) <= 120000); exception when duplicate_object then null; end $$;
do $$ begin alter table public.servers add constraint chk_servers_desc_len check (char_length(description) <= 200); exception when duplicate_object then null; end $$;
do $$ begin alter table public.server_members add constraint chk_members_name_len check (char_length(name) between 1 and 40); exception when duplicate_object then null; end $$;
do $$ begin alter table public.reservations add constraint chk_res_title_len check (char_length(title) between 1 and 100); exception when duplicate_object then null; end $$;
do $$ begin alter table public.reservations add constraint chk_res_color_hex check (color ~ '^#[0-9a-fA-F]{6}$'); exception when duplicate_object then null; end $$;
do $$ begin alter table public.notices add constraint chk_notices_len check (char_length(title) between 1 and 120 and char_length(content) <= 5000); exception when duplicate_object then null; end $$;
do $$ begin alter table public.messages add constraint chk_messages_len check (char_length(text) between 1 and 1000 and char_length(sender) between 1 and 40); exception when duplicate_object then null; end $$;
do $$ begin
    alter table public.songs add constraint chk_songs_urls check (
        (artwork_url = '' or artwork_url like 'https://%') and
        (preview_url = '' or preview_url like 'https://%') and
        (track_view_url = '' or track_view_url like 'https://%')
    );
exception when duplicate_object then null; end $$;
do $$ begin alter table public.traffic_logs add constraint chk_traffic_detail_len check (char_length(detail) <= 300); exception when duplicate_object then null; end $$;
do $$ begin alter table public.feedback add constraint chk_feedback_len check (char_length(content) between 1 and 1000 and char_length(author) <= 40); exception when duplicate_object then null; end $$;

-- ============================================================
-- 전체 테이블 Supabase Realtime 활성화 + 스키마 캐시 즉시 갱신
-- ============================================================
do $$ begin alter publication supabase_realtime add table public.servers; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.server_members; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.reservations; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.coordinations; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.songs; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notices; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.traffic_logs; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.feedback; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; when undefined_object then null; end $$;

notify pgrst, 'reload schema';
