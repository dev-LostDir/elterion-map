-- База карты Эльтериона: таблицы, правила доступа и функции.
-- Игроки видят только открытые объекты и (по коду) свои заметки. Всё остальное доступно только мастеру.

do $$ begin
  if (select count(*) from auth.users) <> 1 then
    raise exception 'Сначала создай в Authentication → Users ровно одного пользователя: себя, мастера. Сейчас их %', (select count(*) from auth.users);
  end if;
end $$;

create table if not exists public.masters (
  user_id uuid primary key references auth.users(id) on delete cascade
);
insert into public.masters select id from auth.users on conflict do nothing;

-- Всё, что есть на карте. Дороги, отряд и слои лягут сюда же, с другим kind.
create table if not exists public.objects (
  id text primary key check (id ~ '^[A-Za-z0-9_]{1,80}$'),
  kind text not null check (kind in ('region', 'place', 'party', 'road', 'faction', 'danger', 'rumor', 'quest')),
  sort integer not null default 0,
  hidden boolean not null default false,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);
create table if not exists public.secrets (
  object_id text primary key references public.objects(id) on delete cascade,
  body text not null
);
create table if not exists public.players (
  id text primary key check (id ~ '^[A-Za-z0-9_]{1,80}$'),
  name text not null,
  sort integer not null default 0,
  code_hash text not null unique
);
create table if not exists public.notes (
  player_id text not null references public.players(id) on delete cascade,
  object_id text not null references public.objects(id) on delete cascade,
  body text not null,
  primary key (player_id, object_id)
);
create index if not exists notes_object on public.notes (object_id);
-- Прежние версии всего, что меняли или удаляли: страховка вместо резервных копий.
create table if not exists public.history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  tbl text not null,
  op text not null,
  old jsonb
);

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.history (tbl, op) values (tg_table_name, tg_op);
  else
    insert into public.history (tbl, op, old) values (tg_table_name, tg_op, to_jsonb(old));
  end if;
  return null;
end $$;

drop trigger if exists log_change on public.objects;
create trigger log_change after insert or update or delete on public.objects for each row execute function public.log_change();
drop trigger if exists log_change on public.secrets;
create trigger log_change after insert or update or delete on public.secrets for each row execute function public.log_change();
drop trigger if exists log_change on public.players;
create trigger log_change after insert or update or delete on public.players for each row execute function public.log_change();
drop trigger if exists log_change on public.notes;
create trigger log_change after insert or update or delete on public.notes for each row execute function public.log_change();

create or replace function public.is_master() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.masters where user_id = (select auth.uid()));
$$;

-- Номер последнего изменения: по нему карта понимает, что пора обновиться.
create or replace function public.map_version() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(max(id), 0) from public.history;
$$;

-- Заметки одного игрока по его коду. В базе лежит не сам код, а его отпечаток.
create or replace function public.open_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', p.name, 'notes', coalesce(
    (select jsonb_object_agg(n.object_id, n.body)
       from public.notes n join public.objects o on o.id = n.object_id
      where n.player_id = p.id and not o.hidden), '{}'::jsonb))
  from public.players p
  where p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
$$;

-- Объект, секрет и заметки сохраняются вместе: либо всё, либо ничего.
create or replace function public.save_object(
  p_id text, p_kind text, p_hidden boolean, p_data jsonb, p_secret text, p_notes jsonb, p_new boolean
) returns void
language plpgsql security invoker set search_path = '' as $$
declare r record;
begin
  if not public.is_master() then raise exception 'not master' using errcode = '42501'; end if;
  if p_new then
    insert into public.objects (id, kind, sort, hidden, data)
    values (p_id, p_kind, (select coalesce(max(sort), 0) + 1 from public.objects), p_hidden, p_data);
  else
    update public.objects set hidden = p_hidden, data = p_data, updated_at = now() where id = p_id and kind = p_kind;
    if not found then raise exception 'object not found' using errcode = 'P0002'; end if;
  end if;
  if coalesce(btrim(p_secret), '') = '' then
    delete from public.secrets where object_id = p_id;
  else
    insert into public.secrets as s (object_id, body) values (p_id, p_secret)
    on conflict (object_id) do update set body = excluded.body where s.body <> excluded.body;
  end if;
  for r in select key, value from jsonb_each_text(coalesce(p_notes, '{}'::jsonb)) loop
    if coalesce(btrim(r.value), '') = '' then
      delete from public.notes where player_id = r.key and object_id = p_id;
    else
      insert into public.notes as n (player_id, object_id, body) values (r.key, p_id, r.value)
      on conflict (player_id, object_id) do update set body = excluded.body where n.body <> excluded.body;
    end if;
  end loop;
end $$;

alter table public.masters enable row level security;
alter table public.objects enable row level security;
alter table public.secrets enable row level security;
alter table public.players enable row level security;
alter table public.notes enable row level security;
alter table public.history enable row level security;

drop policy if exists "read open" on public.objects;
create policy "read open" on public.objects for select to anon, authenticated using (not hidden or (select public.is_master()));
drop policy if exists "master writes" on public.objects;
create policy "master writes" on public.objects for all to authenticated using ((select public.is_master())) with check ((select public.is_master()));
drop policy if exists "master only" on public.secrets;
create policy "master only" on public.secrets for all to authenticated using ((select public.is_master())) with check ((select public.is_master()));
drop policy if exists "master only" on public.players;
create policy "master only" on public.players for all to authenticated using ((select public.is_master())) with check ((select public.is_master()));
drop policy if exists "master only" on public.notes;
create policy "master only" on public.notes for all to authenticated using ((select public.is_master())) with check ((select public.is_master()));
drop policy if exists "master reads" on public.history;
create policy "master reads" on public.history for select to authenticated using ((select public.is_master()));

revoke all on public.masters, public.objects, public.secrets, public.players, public.notes, public.history from anon, authenticated;
grant select on public.objects to anon;
grant select, insert, update, delete on public.objects, public.secrets, public.players, public.notes to authenticated;
grant select on public.history to authenticated;

revoke all on function public.log_change(), public.is_master(), public.map_version(), public.open_code(text),
  public.save_object(text, text, boolean, jsonb, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.is_master(), public.map_version(), public.open_code(text) to anon, authenticated;
grant execute on function public.save_object(text, text, boolean, jsonb, text, jsonb, boolean) to authenticated;

-- ---------- Заметки игроков на карте: до трёх у каждого персонажа ----------
-- Пишет игрок по своему коду, видят все. Менять и снимать можно только свои, мастер может снять любую.
alter table public.objects drop constraint if exists objects_kind_check;
alter table public.objects add constraint objects_kind_check
  check (kind in ('region', 'place', 'party', 'road', 'faction', 'danger', 'rumor', 'quest', 'pin'));

-- Теперь вместе с заметками отдаёт и id игрока, чтобы карта узнала его записки.
create or replace function public.open_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'notes', coalesce(
    (select jsonb_object_agg(n.object_id, n.body)
       from public.notes n join public.objects o on o.id = n.object_id
      where n.player_id = p.id and not o.hidden), '{}'::jsonb))
  from public.players p
  where p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
$$;

-- p_id пустой: новая заметка. Иначе правка своей.
create or replace function public.save_pin(p_code text, p_id text, p_x integer, p_y integer, p_name text, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  pl public.players;
  v_name text := btrim(coalesce(p_name, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_id text := p_id;
  v_data jsonb;
begin
  -- Строка игрока блокируется, чтобы два устройства сразу не обошли лимит
  select * into pl from public.players where code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex') for update;
  if not found then raise exception 'unknown code' using errcode = 'PN001'; end if;
  if char_length(v_name) not between 1 and 60 or char_length(v_body) > 600
     or p_x is null or p_y is null or p_x not between 0 and 4096 or p_y not between 0 and 3072 then
    raise exception 'bad note' using errcode = 'PN003';
  end if;
  v_data := jsonb_build_object('name', v_name, 'description', v_body, 'x', p_x, 'y', p_y, 'owner', pl.id, 'by', pl.name);
  if v_id is null then
    if (select count(*) from public.objects where kind = 'pin' and data->>'owner' = pl.id) >= 3 then
      raise exception 'too many notes' using errcode = 'PN002';
    end if;
    v_id := 'pin_' || replace(gen_random_uuid()::text, '-', '');
    insert into public.objects (id, kind, sort, hidden, data)
    values (v_id, 'pin', (select coalesce(max(sort), 0) + 1 from public.objects), false, v_data);
  else
    update public.objects set data = v_data, updated_at = now() where id = v_id and kind = 'pin' and data->>'owner' = pl.id;
    if not found then raise exception 'note not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.delete_pin(p_code text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.objects o using public.players p
  where o.id = p_id and o.kind = 'pin' and o.data->>'owner' = p.id
    and p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
  if not found then raise exception 'note not found' using errcode = 'P0002'; end if;
end $$;

revoke all on function public.save_pin(text, text, integer, integer, text, text), public.delete_pin(text, text) from public, anon, authenticated;
grant execute on function public.save_pin(text, text, integer, integer, text, text), public.delete_pin(text, text) to anon, authenticated;

-- ---------- Загадки на столе ----------
-- Что лежит у кого, какие слова откроются и какие есть подсказки, записано только здесь. Игрок получает своё и только своё.
create table if not exists public.story (
  id text primary key check (id = 'main'),
  enabled boolean not null default false
);
insert into public.story (id) values ('main') on conflict do nothing;
create table if not exists public.story_tasks (
  player_id text not null references public.players(id) on delete cascade,
  stage integer not null,
  who text not null,
  item text not null,
  heat text not null,
  word text not null,
  hints jsonb not null default '[]'::jsonb,
  data jsonb not null default '{}'::jsonb, -- второй этап: номер строки, место на карте, заголовок листа и записи на нём; третий: строки надписи, место и верный город; четвёртый: правило, вещи, верный порядок, текст
  primary key (player_id, stage)
);
alter table public.story_tasks add column if not exists data jsonb not null default '{}'::jsonb;
-- Первый этап: 1 — взял компас, 2 — предмет проснулся, 3 — слово открыто. Второй: 1 — ворота открыты, 2 — обрывки найдены, 3 — лист собран. Третий: 1 — зал открыт.
-- Четвёртый: 1 — удары верны, 2 — горн проснулся.
-- hints — сколько подсказок открыл мастер.
create table if not exists public.story_progress (
  player_id text not null references public.players(id) on delete cascade,
  stage integer not null,
  state integer not null default 0 check (state between 0 and 3),
  hints integer not null default 0 check (hints >= 0),
  updated_at timestamptz not null default now(),
  primary key (player_id, stage)
);
alter table public.story_progress add column if not exists tried_at timestamptz; -- последняя неудачная попытка у наковальни
drop trigger if exists log_change on public.story;
create trigger log_change after insert or update or delete on public.story for each row execute function public.log_change();
drop trigger if exists log_change on public.story_tasks;
create trigger log_change after insert or update or delete on public.story_tasks for each row execute function public.log_change();
drop trigger if exists log_change on public.story_progress;
create trigger log_change after insert or update or delete on public.story_progress for each row execute function public.log_change();

alter table public.story enable row level security;
alter table public.story_tasks enable row level security;
alter table public.story_progress enable row level security;
revoke all on public.story, public.story_tasks, public.story_progress from public, anon, authenticated;

-- Этап открыт, когда все прошли предыдущий. Кто уже начал его, тот не теряет.
create or replace function public.story_ready(p_player text, p_stage integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.story_progress g where g.player_id = p_player and g.stage = p_stage and g.state > 0)
    or not exists (select 1 from public.story_tasks t left join public.story_progress g on g.player_id = t.player_id and g.stage = t.stage
      where t.stage = p_stage - 1 and coalesce(g.state, 0) < case t.stage when 3 then 1 else 3 end);
$$;

-- Что сейчас доступно игроку. Слово отдаётся, только когда его предмет проснулся. Пока мастер не включил загадку, ответ пустой.
create or replace function public.story_view(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stage', t.stage, 'item', t.item, 'state', coalesce(g.state, 0),
    'hints', coalesce((select jsonb_agg(h.value order by h.n) from jsonb_array_elements(t.hints) with ordinality h(value, n) where h.n <= coalesce(g.hints, 0)), '[]'::jsonb))
    || case when coalesce(g.state, 0) >= 2 then jsonb_build_object('word', t.word, 'heat', t.heat) else '{}'::jsonb end
    || coalesce((
      select jsonb_build_object('next', jsonb_build_object('state', coalesce(b.state, 0), 'text', n.word, 'heat', n.heat, 'line', n.data->'line', 'place', n.data->'place',
        'hints', coalesce((select jsonb_agg(h.value order by h.n) from jsonb_array_elements(n.hints) with ordinality h(value, n) where h.n <= coalesce(b.hints, 0)), '[]'::jsonb))
        || case when coalesce(b.state, 0) >= 1 then jsonb_build_object('sheet', jsonb_build_object('title', n.data->'title', 'lines', n.data->'lines')) else '{}'::jsonb end)
      from public.story_tasks n left join public.story_progress b on b.player_id = n.player_id and b.stage = n.stage
      where n.player_id = p.id and n.stage = 2 and public.story_ready(p.id, 2)), '{}'::jsonb)
    || coalesce((
      select jsonb_build_object('third', jsonb_build_object('state', coalesce(b.state, 0), 'text', n.word, 'lines', n.data->'lines', 'place', n.data->'place', 'key', n.data->'key',
        'hints', coalesce((select jsonb_agg(h.value order by h.n) from jsonb_array_elements(n.hints) with ordinality h(value, n) where h.n <= coalesce(b.hints, 0)), '[]'::jsonb)))
      from public.story_tasks n left join public.story_progress b on b.player_id = n.player_id and b.stage = n.stage
      where n.player_id = p.id and n.stage = 3 and public.story_ready(p.id, 3)), '{}'::jsonb)
    || coalesce((
      select jsonb_build_object('fourth', jsonb_build_object('state', coalesce(b.state, 0), 'rule', n.data->'rule', 'cast', n.data->'cast',
        'wait', case when coalesce(b.state, 0) = 0 and b.tried_at is not null then greatest(0, ceil(600 - extract(epoch from now() - b.tried_at)))::integer else 0 end,
        'hints', coalesce((select jsonb_agg(h.value order by h.n) from jsonb_array_elements(n.hints) with ordinality h(value, n) where h.n <= coalesce(b.hints, 0)), '[]'::jsonb))
        || case when coalesce(b.state, 0) >= 1 then jsonb_build_object('word', n.word) else '{}'::jsonb end
        || case when not exists (select 1 from public.story_tasks o left join public.story_progress c on c.player_id = o.player_id and c.stage = o.stage where o.stage = 4 and coalesce(c.state, 0) < 2)
          then jsonb_build_object('crown', jsonb_build_object('place', n.data->'place', 'lines', n.data->'lines')) else '{}'::jsonb end)
      from public.story_tasks n left join public.story_progress b on b.player_id = n.player_id and b.stage = n.stage
      where n.player_id = p.id and n.stage = 4 and public.story_ready(p.id, 4)), '{}'::jsonb)
  from public.players p
  join public.story s on s.id = 'main' and s.enabled
  join public.story_tasks t on t.player_id = p.id and t.stage = 1
  left join public.story_progress g on g.player_id = p.id and g.stage = t.stage
  where p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
$$;

-- Игрок продвинулся. Назад этот вызов не возвращает никогда.
create or replace function public.story_step(p_code text, p_stage integer, p_state integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  select p.id into v_id from public.players p
    join public.story s on s.id = 'main' and s.enabled
    join public.story_tasks t on t.player_id = p.id and t.stage = p_stage
   where p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
  if not found then raise exception 'story is closed' using errcode = 'P0002'; end if;
  if p_stage > 1 and not public.story_ready(v_id, p_stage) then raise exception 'story is closed' using errcode = 'P0002'; end if;
  if p_state is null or p_state not between 1 and 3 then raise exception 'bad state' using errcode = '22023'; end if;
  -- У наковальни порядок ударов проверяет story_sing, без него дальше не пройти
  if p_stage = 4 and (p_state <> 2 or not exists (select 1 from public.story_progress g where g.player_id = v_id and g.stage = 4 and g.state >= 1)) then
    raise exception 'bad state' using errcode = '22023';
  end if;
  insert into public.story_progress as g (player_id, stage, state) values (v_id, p_stage, p_state)
  on conflict (player_id, stage) do update set state = excluded.state, updated_at = now() where g.state < excluded.state;
  return public.story_view(p_code);
end $$;

-- Восемь ударов по наковальне, p_seq — через запятую. После ошибки десять минут ждать.
create or replace function public.story_sing(p_code text, p_seq text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_order text; g public.story_progress; v_ok boolean := false;
begin
  select p.id, t.data->>'order' into v_id, v_order from public.players p
    join public.story s on s.id = 'main' and s.enabled
    join public.story_tasks t on t.player_id = p.id and t.stage = 4
   where p.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
  if not found or not public.story_ready(v_id, 4) then raise exception 'story is closed' using errcode = 'P0002'; end if;
  insert into public.story_progress (player_id, stage) values (v_id, 4) on conflict do nothing;
  select * into g from public.story_progress where player_id = v_id and stage = 4 for update;
  if g.state >= 1 then v_ok := true;
  elsif g.tried_at is null or g.tried_at <= now() - interval '10 minutes' then
    v_ok := coalesce(p_seq = v_order, false);
    update public.story_progress set state = case when v_ok then 1 else 0 end, tried_at = case when v_ok then null else now() end, updated_at = now()
      where player_id = v_id and stage = 4 returning * into g;
  end if;
  return jsonb_build_object('ok', v_ok, 'wait', case when v_ok then 0 else greatest(0, ceil(600 - extract(epoch from now() - g.tried_at)))::integer end, 'view', public.story_view(p_code));
end $$;

-- Мастер видит всё и может включить загадку, открыть подсказку, пройти шаг за игрока или вернуть его назад.
create or replace function public.story_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_master() then raise exception 'not master' using errcode = '42501'; end if;
  return jsonb_build_object('on', (select enabled from public.story where id = 'main'), 'players', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.player_id, 'stage', t.stage, 'who', t.who, 'item', t.item, 'heat', t.heat, 'word', t.word, 'data', t.data,
      'all', t.hints, 'state', coalesce(g.state, 0), 'hints', coalesce(g.hints, 0), 'at', g.updated_at,
      'wait', coalesce(g.state = 0 and g.tried_at > now() - interval '10 minutes', false)) order by t.stage, p.sort, p.id)
    from public.story_tasks t join public.players p on p.id = t.player_id
    left join public.story_progress g on g.player_id = t.player_id and g.stage = t.stage), '[]'::jsonb));
end $$;
create or replace function public.story_switch(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_master() then raise exception 'not master' using errcode = '42501'; end if;
  update public.story set enabled = p_on where id = 'main' and enabled <> p_on;
end $$;
create or replace function public.story_move(p_player text, p_stage integer, p_state integer, p_hints integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_master() then raise exception 'not master' using errcode = '42501'; end if;
  insert into public.story_progress (player_id, stage, state, hints) values (p_player, p_stage, p_state, p_hints)
  on conflict (player_id, stage) do update set state = excluded.state, hints = excluded.hints, updated_at = now(),
    tried_at = case when excluded.hints > story_progress.hints then story_progress.tried_at end;
end $$;

drop function if exists public.story_ready(text); -- прежний вид, только для второго этапа
revoke all on function public.story_ready(text, integer), public.story_view(text), public.story_step(text, integer, integer), public.story_sing(text, text), public.story_admin(),
  public.story_switch(boolean), public.story_move(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.story_view(text), public.story_step(text, integer, integer), public.story_sing(text, text) to anon, authenticated;
grant execute on function public.story_admin(), public.story_switch(boolean), public.story_move(text, integer, integer, integer) to authenticated;
