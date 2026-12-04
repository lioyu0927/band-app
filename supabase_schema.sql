-- ============================================================
-- 합주실 대시보드 Supabase 테이블 생성 SQL
-- 사용 방법: Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 클릭
-- ============================================================

-- 0. 밴드 서버(방) 테이블 (밴드별 독립 공간 분리용)
create table if not exists public.servers (
    id text primary key,
    code text not null unique,
    name text not null,
    created_at timestamptz default now()
);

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
    color text not null,
    created_at timestamptz default now()
);

-- 기존 테이블이 이미 생성되어 있을 경우 컬럼 안전 추가
alter table public.reservations add column if not exists server_id text not null default 'default';
alter table public.reservations add column if not exists date text not null default '';
alter table public.reservations add column if not exists time text not null default '';

-- 2. 시장통 (멤버 모집 공고) 테이블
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
    comments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);
alter table public.notices add column if not exists server_id text not null default 'default';

-- 4. 합주 일정 조율 테이블
create table if not exists public.coordinations (
    id text primary key,
    server_id text not null default 'default',
    name text not null,
    members jsonb not null default '[]'::jsonb,
    slots jsonb not null default '{}'::jsonb,
    created_at timestamptz default now()
);
alter table public.coordinations add column if not exists server_id text not null default 'default';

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
    created_at timestamptz default now()
);
alter table public.songs add column if not exists server_id text not null default 'default';

create index if not exists idx_reservations_server_id on public.reservations(server_id);
create index if not exists idx_notices_server_id on public.notices(server_id);
create index if not exists idx_coordinations_server_id on public.coordinations(server_id);
create index if not exists idx_messages_server_id on public.messages(server_id);
create index if not exists idx_songs_server_id on public.songs(server_id);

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
create index if not exists idx_traffic_logs_created_at on public.traffic_logs(created_at desc);

-- ============================================================
-- 권한 부여 및 RLS (Row Level Security) 활성화 / 초기 공개 정책
-- (추후 로그인 기능을 붙일 때 auth.uid() 기준으로 정책을 강화하세요)
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.servers to anon, authenticated;
grant select, insert, update, delete on table public.reservations to anon, authenticated;
revoke all on table public.posts from anon, authenticated;
grant select, insert, update, delete on table public.notices to anon, authenticated;
grant select, insert, update, delete on table public.coordinations to anon, authenticated;
grant select, insert, update, delete on table public.messages to anon, authenticated;
grant select, insert, update, delete on table public.songs to anon, authenticated;
grant select, insert, update, delete on table public.traffic_logs to anon, authenticated;

alter table public.servers enable row level security;
alter table public.reservations enable row level security;
alter table public.posts enable row level security;
alter table public.notices enable row level security;
alter table public.coordinations enable row level security;
alter table public.messages enable row level security;
alter table public.songs enable row level security;
alter table public.traffic_logs enable row level security;

drop policy if exists "public_all_servers" on public.servers;
create policy "public_all_servers" on public.servers for all using (true) with check (true);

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

-- ============================================================
-- 초기 예시 데이터 (중복 실행해도 안전합니다)
-- ============================================================
insert into public.reservations (id, date, time, day, start_idx, end_idx, title, name, color)
values ('sample-res-1', to_char(current_date + 1, 'YYYY-MM-DD'), '19:00 ~ 21:00', 0, 0, 0, '[예시] 밴드 정기 합주', '김뮤직', '#6366f1')
on conflict (id) do nothing;

insert into public.posts (id, title, genre, appeal, instruments)
values (
    'sample-post-1',
    '합주실 정기 대관 팀원 구합니다',
    'Classic Rock',
    '주 1회 합주 가능하신 분 연락주세요!',
    '[{"type":"베이스","member":""},{"type":"건반","member":"이민호"}]'::jsonb
)
on conflict (id) do nothing;

insert into public.notices (id, title, content, comments)
values (
    'sample-notice-1',
    '앰프 사용 시 주의사항',
    '사용 후 반드시 전원을 꺼주시고 볼륨을 0으로 낮춰주세요.',
    '[]'::jsonb
)
on conflict (id) do nothing;

insert into public.coordinations (id, name, members, slots)
values (
    'sample-coord-1',
    '예시: 밴드 1기',
    '[{"name":"김기타","color":"#6366f1"},{"name":"박드럼","color":"#10b981"},{"name":"이베이스","color":"#f59e0b"}]'::jsonb,
    jsonb_build_object(
        to_char(current_date + 2, 'YYYY-MM-DD'), '["김기타","박드럼"]'::jsonb,
        to_char(current_date + 3, 'YYYY-MM-DD'), '["김기타","박드럼","이베이스"]'::jsonb,
        to_char(current_date + 5, 'YYYY-MM-DD'), '["김기타","이베이스"]'::jsonb
    )
)
on conflict (id) do nothing;

insert into public.songs (id, title, artist, album, recommended_by, memo, likes)
values
    ('sample-song-1', '한 페이지가 될 수 있게', 'DAY6', 'The Book of Us : Gravity', '김기타', '다같이 신나게 시작하기 좋은 오프닝 곡!', 4),
    ('sample-song-2', '주저하는 연인들을 위해', '잔나비', '전설', '박드럼', '건반이랑 보컬 호흡 맞추기 좋을 것 같아요.', 2),
    ('sample-song-3', 'NO PAIN', '실리카겔', 'NO PAIN', '이베이스', '기타 리프가 멋져서 꼭 한 번 합주해보고 싶어요!', 1)
on conflict (id) do nothing;

-- ============================================================
-- 입력값 무결성 및 보안 제약조건 (악성 URL / 초대용량 DoS 차단)
-- ============================================================
do $$
begin
    alter table public.servers add constraint chk_servers_name_len check (char_length(name) between 1 and 60);
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.reservations add constraint chk_res_title_len check (char_length(title) between 1 and 100);
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.reservations add constraint chk_res_color_hex check (color ~ '^#[0-9a-fA-F]{6}$');
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.notices add constraint chk_notices_len check (char_length(title) between 1 and 120 and char_length(content) <= 5000);
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.messages add constraint chk_messages_len check (char_length(text) between 1 and 1000 and char_length(sender) between 1 and 40);
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.songs add constraint chk_songs_urls check (
        (artwork_url = '' or artwork_url like 'https://%') and
        (preview_url = '' or preview_url like 'https://%') and
        (track_view_url = '' or track_view_url like 'https://%')
    );
exception when duplicate_object then null; end $$;

do $$
begin
    alter table public.traffic_logs add constraint chk_traffic_detail_len check (char_length(detail) <= 300);
exception when duplicate_object then null; end $$;

-- ============================================================
-- Realtime 실시간 서버 목록 반영 및 PostgREST 스키마 캐시 즉시 갱신
-- ============================================================
do $$
begin
    alter publication supabase_realtime add table public.servers;
exception
    when duplicate_object then null;
    when undefined_object then null;
end $$;

do $$
begin
    alter publication supabase_realtime add table public.traffic_logs;
exception
    when duplicate_object then null;
    when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
