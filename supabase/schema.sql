-- SSELESU (GitHub Pages 판) — Supabase 화면의 SQL Editor 에 통째로 붙여 넣고 Run.
--
-- 서버 없이 브라우저가 Supabase 를 바로 부른다. 그래서 지킬 일은 모두 여기서 한다.
--  · 표는 브라우저(anon)가 직접 읽고 쓸 수 없다(RLS 켜고 규칙 없음 + 권한 회수).
--  · 브라우저는 아래 함수(rpc)만 부를 수 있다. 함수가 주인 확인·현금 차단·글자 수 검사를 한다.
--  · 글 주인의 비밀 키(seller_key, buyer_key)는 함수가 절대 밖으로 내보내지 않는다.
--
-- ⚠ 맨 위에서 예전 표를 지우고 새로 만든다. 처음 설정할 때(또는 다시 처음부터 할 때)만 실행하세요.

drop table if exists messages, threads, items, deleted_photos cascade;

create table items (
  id          text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  title       text not null,
  story       text not null,
  wants       text not null default '',
  deals       text[] not null,
  seller      text not null,
  seller_key  text not null,
  photo       text not null,          -- 사진 통 안의 파일 이름, 또는 예시 그림 'seed/letter.svg'
  example     boolean not null default false,
  at          bigint not null default (extract(epoch from clock_timestamp()) * 1000)::bigint
);

create table threads (
  id          text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  item_id     text not null references items(id) on delete cascade,
  buyer       text not null,
  buyer_key   text not null,
  seller      text not null,
  seller_key  text not null,
  at          bigint not null default (extract(epoch from clock_timestamp()) * 1000)::bigint,
  unique (item_id, buyer_key)
);

create table messages (
  id          text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 10),
  thread_id   text not null references threads(id) on delete cascade,
  from_role   text not null check (from_role in ('buyer', 'seller')),
  text        text not null,
  at          bigint not null default (extract(epoch from clock_timestamp()) * 1000)::bigint
);

-- 지운 글의 사진 이름. 여기 있는 사진만 브라우저가 사진 통에서 지울 수 있다.
create table deleted_photos (name text primary key);

create index threads_buyer_key on threads(buyer_key);
create index threads_seller_key on threads(seller_key);
create index messages_thread on messages(thread_id, at);

alter table items enable row level security;
alter table threads enable row level security;
alter table messages enable row level security;
alter table deleted_photos enable row level security;
revoke all on items, threads, messages, deleted_photos from anon, authenticated;

-- ── 검사 도우미 ──────────────────────────────────────────────

-- 화면의 rules.js 와 같은 규칙. 휴대폰 번호는 연락처라 먼저 지우고 본다.
create or replace function cash_word(t text) returns text language sql immutable as $$
  select substring(
    regexp_replace(coalesce(t, ''), '01[016789]-?[0-9]{3,4}-?[0-9]{4}', '', 'g')
    from '(계좌|송금|입금|이체|현금|무통장|[1-9][0-9,]*\s*(?:만|천)?\s*원\s*(?:에|으로|이면)\s*(?:팔|판매|사|살|구매|드려|드릴|넘겨)|[0-9]{2,6}-[0-9]{2,6}-[0-9]{2,8})'
  )
$$;

create or replace function fail(msg text) returns void language plpgsql as $$
begin
  raise exception '%', msg using errcode = 'P0001';
end $$;

create or replace function check_key(k text) returns void language plpgsql as $$
begin
  if k is null or k !~ '^[A-Za-z0-9_-]{16,64}$' then perform fail('사용자 키가 없어요. 새로고침해 주세요.'); end if;
end $$;

create or replace function check_text(t text, max_len int, empty_msg text) returns text language plpgsql as $$
declare
  v text := btrim(coalesce(t, ''));
  w text;
begin
  if v = '' and empty_msg is not null then perform fail(empty_msg); end if;
  if char_length(v) > max_len then perform fail(format('%s자까지만 적을 수 있어요.', max_len)); end if;
  w := cash_word(v);
  if w is not null then perform fail(format('현금 거래는 할 수 없어요. (''%s'')', w)); end if;
  return v;
end $$;

create or replace function check_photo(p text) returns void language plpgsql as $$
begin
  if p is null or p !~ '^[a-z0-9-]{8,60}\.(jpg|png|webp)$' then perform fail('사진을 한 장 올려 주세요.'); end if;
end $$;

-- 밖으로 내보내는 물건 모양. 비밀 키는 빼고, 내 글인지(mine)만 알려 준다.
create or replace function item_json(i items, k text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', i.id, 'title', i.title, 'story', i.story, 'wants', i.wants, 'deals', to_jsonb(i.deals),
    'seller', i.seller, 'photo', i.photo, 'example', i.example, 'at', i.at,
    'mine', k is not null and i.seller_key = k)
$$;

create or replace function own_item(p_id text, p_key text) returns items
language plpgsql security definer set search_path = public as $$
declare i items;
begin
  perform check_key(p_key);
  select * into i from items where id = p_id;
  if not found then perform fail('없는 물건이에요.'); end if;
  if i.seller_key <> p_key then perform fail('내가 올린 물건만 고치거나 지울 수 있어요.'); end if;
  return i;
end $$;

-- ── 물건 ─────────────────────────────────────────────────────

create or replace function list_items() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(item_json(i, null) order by i.at desc), '[]'::jsonb) from items i
$$;

create or replace function get_item(p_id text, p_key text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i items;
begin
  select * into i from items where id = p_id;
  if not found then perform fail('없는 물건이에요.'); end if;
  return item_json(i, p_key);
end $$;

create or replace function save_item(
  p_key text, p_title text, p_story text, p_wants text, p_deals text[], p_seller text,
  p_photo text default null, p_id text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_title text; v_story text; v_wants text; v_seller text; v_deals text[]; i items;
begin
  perform check_key(p_key);
  v_title  := check_text(p_title, 60, '물건 이름을 적어 주세요.');
  v_story  := check_text(p_story, 2000, '이 물건의 이야기를 적어 주세요.');
  v_wants  := check_text(p_wants, 200, null);
  v_seller := check_text(p_seller, 20, '닉네임을 적어 주세요.');
  select coalesce(array_agg(distinct d), '{}') into v_deals from unnest(coalesce(p_deals, '{}')) d where d in ('free', 'barter');
  if cardinality(v_deals) = 0 then perform fail('받는 방식을 하나 이상 골라 주세요.'); end if;
  if 'barter' = any(v_deals) and v_wants = '' then perform fail('물물교환이면 무엇과 바꾸고 싶은지 적어 주세요.'); end if;

  if p_id is null then
    perform check_photo(p_photo);
    insert into items (title, story, wants, deals, seller, seller_key, photo)
      values (v_title, v_story, v_wants, v_deals, v_seller, p_key, p_photo) returning * into i;
  else
    i := own_item(p_id, p_key);
    -- 사진을 새로 골랐으면 예전 사진은 '지워도 되는 사진'으로 표시한다.
    if p_photo is not null and p_photo <> i.photo then
      perform check_photo(p_photo);
      if i.photo not like 'seed/%' then insert into deleted_photos values (i.photo) on conflict do nothing; end if;
    end if;
    update items set title = v_title, story = v_story, wants = v_wants, deals = v_deals, seller = v_seller,
      photo = coalesce(p_photo, photo)
      where id = p_id returning * into i;
  end if;
  return item_json(i, p_key);
end $$;

-- 대화방·메시지는 on delete cascade 로 함께 지워진다. 사진 이름을 돌려주면 브라우저가 통에서 지운다.
create or replace function delete_item(p_id text, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i items;
begin
  i := own_item(p_id, p_key);
  if i.photo not like 'seed/%' then insert into deleted_photos values (i.photo) on conflict do nothing; end if;
  delete from items where id = p_id;
  return jsonb_build_object('photo', case when i.photo like 'seed/%' then null else i.photo end);
end $$;

-- ── 대화 ─────────────────────────────────────────────────────

create or replace function thread_json(t threads, k text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', t.id, 'itemId', t.item_id,
    'role', case when t.seller_key = k then 'seller' else 'buyer' end,
    'other', case when t.seller_key = k then t.buyer else t.seller end,
    'itemTitle', i.title, 'itemPhoto', i.photo, 'at', t.at,
    'last', (select jsonb_build_object('text', m.text, 'at', m.at) from messages m
             where m.thread_id = t.id order by m.at desc limit 1))
  from items i where i.id = t.item_id
$$;

create or replace function open_thread(p_item_id text, p_key text, p_name text, p_deal text, p_text text) returns text
language plpgsql security definer set search_path = public as $$
declare i items; t threads; v_name text; v_text text;
begin
  perform check_key(p_key);
  select * into i from items where id = p_item_id;
  if not found then perform fail('없는 물건이에요.'); end if;
  if i.seller_key = p_key then perform fail('내가 올린 물건이에요.'); end if;
  v_name := check_text(p_name, 20, '닉네임을 적어 주세요.');
  v_text := check_text(p_text, 500, '메시지를 적어 주세요.');
  insert into threads (item_id, buyer, buyer_key, seller, seller_key)
    values (i.id, v_name, p_key, i.seller, i.seller_key)
    on conflict (item_id, buyer_key) do update set buyer = excluded.buyer
    returning * into t;
  insert into messages (thread_id, from_role, text) values (t.id, 'buyer',
    case p_deal when 'free' then '[0원 나눔 제안] ' when 'barter' then '[물물교환 제안] ' else '' end || v_text);
  return t.id;
end $$;

create or replace function my_threads(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform check_key(p_key);
  return coalesce((
    select jsonb_agg(j order by coalesce((j->'last'->>'at')::bigint, (j->>'at')::bigint) desc)
    from (select thread_json(t, p_key) j from threads t where t.buyer_key = p_key or t.seller_key = p_key) x
  ), '[]'::jsonb);
end $$;

create or replace function my_thread(p_id text, p_key text) returns threads
language plpgsql stable security definer set search_path = public as $$
declare t threads;
begin
  perform check_key(p_key);
  select * into t from threads where id = p_id and (buyer_key = p_key or seller_key = p_key);
  if not found then perform fail('없는 대화예요.'); end if;
  return t;
end $$;

create or replace function get_thread(p_id text, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t threads; me text;
begin
  t := my_thread(p_id, p_key);
  me := case when t.seller_key = p_key then 'seller' else 'buyer' end;
  return thread_json(t, p_key) || jsonb_build_object('messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'text', m.text, 'at', m.at, 'mine', m.from_role = me) order by m.at)
    from messages m where m.thread_id = t.id), '[]'::jsonb));
end $$;

create or replace function send_message(p_id text, p_key text, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t threads; v_text text; m messages;
begin
  t := my_thread(p_id, p_key);
  v_text := check_text(p_text, 500, '메시지를 적어 주세요.');
  insert into messages (thread_id, from_role, text)
    values (t.id, case when t.seller_key = p_key then 'seller' else 'buyer' end, v_text) returning * into m;
  return jsonb_build_object('id', m.id, 'text', m.text, 'at', m.at, 'mine', true);
end $$;

-- 브라우저(anon)는 위의 공개 함수만 부를 수 있게 한다.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function list_items(), get_item(text, text),
  save_item(text, text, text, text, text[], text, text, text), delete_item(text, text),
  open_thread(text, text, text, text, text), my_threads(text), get_thread(text, text),
  send_message(text, text, text) to anon, authenticated;

-- ── 사진 통 ──────────────────────────────────────────────────
-- 누구나 볼 수 있고, 올리기는 정해진 이름·3MB 이하 그림만, 지우기는 '지운 글의 사진'만 된다.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function is_deleted_photo(n text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from deleted_photos where name = n)
$$;
grant execute on function is_deleted_photo(text) to anon, authenticated;

drop policy if exists "sselesu photos read" on storage.objects;
drop policy if exists "sselesu photos upload" on storage.objects;
drop policy if exists "sselesu photos delete" on storage.objects;
create policy "sselesu photos read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'photos');
create policy "sselesu photos upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photos' and name ~ '^[a-z0-9-]{8,60}\.(jpg|png|webp)$');
create policy "sselesu photos delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'photos' and public.is_deleted_photo(name));

-- ── 작성 예시: 첫사랑에게 받은 손편지 (주인 없는 글이라 아무도 모르는 키) ──
insert into items (id, title, story, wants, deals, seller, seller_key, photo, example, at)
values (
  'example01',
  '초등학교 5학년, 첫사랑에게 받은 손편지',
  E'2009년 겨울, 짝꿍이던 아이가 졸업식 날 몰래 필통에 넣어 준 편지예요.\n하늘색 편지지에 연필로 "중학교 가서도 나 까먹지 마"라고 적혀 있어요. 맞춤법은 세 군데 틀렸습니다.\n\n15년 동안 서랍 맨 아래 칸에 있었는데, 이제는 누군가의 서랍에서 다시 설렘이 되었으면 해서 내놓아요.\n편지 속 이름은 지웠어요. 접힌 자국과 지우개 자국은 그대로입니다.',
  '당신의 첫사랑 이야기 한 편, 아니면 오래된 스티커 한 장',
  array['free', 'barter'],
  '서랍정리중',
  md5(random()::text || clock_timestamp()::text),
  'seed/letter.svg',
  true,
  1796083200000
);
