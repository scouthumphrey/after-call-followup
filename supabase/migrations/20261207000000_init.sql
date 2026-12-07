-- After-Call Follow-Up: tables, the business rule, append-only history and roles.
-- Paste into the Supabase SQL editor once (or run with the Supabase CLI).
-- The rule lives here, in the database, so the web app, the MCP server and the SQL editor all obey it.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('caller', 'leadership');
create type public.lead_status as enum ('new', 'in_progress', 'booked', 'not_interested', 'do_not_contact', 'filtered_out');
create type public.call_outcome as enum ('no_answer', 'voicemail', 'unclear', 'booked', 'not_interested');
create type public.channel as enum ('text', 'email');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role public.app_role not null default 'caller'
);

create table public.leads (
  id bigint generated always as identity primary key,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null default '',
  company text not null default '',
  phone text not null default '',
  email text not null default '',
  status public.lead_status not null default 'new',
  created_at timestamptz not null default now()
);

create table public.templates (
  id bigint generated always as identity primary key,
  channel public.channel not null unique, -- one current template per channel
  subject text,                            -- email only
  body text not null,
  updated_at timestamptz not null default now(),
  constraint body_has_first_name check (position('{first_name}' in body) > 0)
);

-- Append-only: rows are added, never changed or deleted.
create table public.calls (
  id bigint generated always as identity primary key,
  lead_id bigint not null references public.leads (id) on delete restrict,
  caller_id uuid references public.profiles (id) default auth.uid(),
  called_at timestamptz not null default now(),
  answered boolean not null,
  outcome public.call_outcome not null,
  reason text,
  attempt_number int not null default 0,
  constraint reason_required check (outcome <> 'not_interested' or length(trim(coalesce(reason, ''))) > 0),
  constraint answered_matches_outcome check ((outcome in ('no_answer', 'voicemail')) = (not answered))
);
create index calls_lead_id_idx on public.calls (lead_id);

-- Append-only. This table is the outbox: a "send" writes the finished messages here.
create table public.follow_ups (
  id bigint generated always as identity primary key,
  call_id bigint not null references public.calls (id) on delete restrict,
  lead_id bigint not null references public.leads (id) on delete restrict,
  channel public.channel not null,
  subject text,
  message text not null,
  sent_at timestamptz not null default now(),
  sent_by uuid references public.profiles (id) default auth.uid(),
  unique (call_id, channel) -- a double click can't send the same attempt twice
);
create index follow_ups_lead_id_idx on public.follow_ups (lead_id);

-- ---------------------------------------------------------------------------
-- Who is signed in, and their role
-- ---------------------------------------------------------------------------
create function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Every new sign-up becomes a caller. Leadership is set by hand in the SQL editor.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1), ''), 'caller');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Logging a call: stamp who and when, number the attempt, update the lead's status
-- ---------------------------------------------------------------------------
create function public.calls_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.lead_status;
  v_count int;
begin
  if auth.uid() is not null then
    new.caller_id := auth.uid(); -- you can only log calls as yourself
  end if;

  select status into v_status from public.leads where id = new.lead_id for update;
  if not found then
    raise exception 'call_not_allowed: lead % does not exist', new.lead_id;
  end if;
  if v_status = 'do_not_contact' then
    raise exception 'call_not_allowed: lead % asked not to be contacted', new.lead_id;
  end if;

  select count(*) into v_count from public.calls where lead_id = new.lead_id;
  new.attempt_number := v_count + 1;
  new.called_at := now();

  update public.leads set status = case
      when new.outcome = 'booked' then 'booked'::public.lead_status
      when new.outcome = 'not_interested' then 'not_interested'::public.lead_status
      when status = 'new' then 'in_progress'::public.lead_status
      else status
    end
  where id = new.lead_id;

  return new;
end $$;

create trigger calls_before_insert
  before insert on public.calls
  for each row execute function public.calls_before_insert();

-- ---------------------------------------------------------------------------
-- THE RULE. A follow-up is only allowed when:
--   * the lead is still new or in progress (not booked, not interested, do-not-contact or filtered out),
--   * the call it follows was a no answer, voicemail or unclear, and
--   * the lead has had fewer than three follow-up attempts (text + email from one call = one attempt).
-- Anything else is refused with follow_up_not_allowed, whoever sends it.
-- ---------------------------------------------------------------------------
create function public.follow_ups_enforce_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.calls;
  v_status public.lead_status;
  v_attempts int;
begin
  select * into v_call from public.calls where id = new.call_id;
  if not found then
    raise exception 'follow_up_not_allowed: call % does not exist', new.call_id;
  end if;
  new.lead_id := v_call.lead_id;

  -- Lock the lead so two sends at the same moment are checked one after the other.
  select status into v_status from public.leads where id = new.lead_id for update;
  if v_status not in ('new', 'in_progress') then
    raise exception 'follow_up_not_allowed: lead % is %', new.lead_id, v_status;
  end if;

  if v_call.outcome not in ('no_answer', 'voicemail', 'unclear') then
    raise exception 'follow_up_not_allowed: call % was %, so no follow-up is sent', new.call_id, v_call.outcome;
  end if;

  select count(distinct call_id) into v_attempts
  from public.follow_ups where lead_id = new.lead_id and call_id <> new.call_id;
  if v_attempts >= 3 then
    raise exception 'follow_up_not_allowed: lead % already had three follow-up attempts', new.lead_id;
  end if;

  if auth.uid() is not null then
    new.sent_by := auth.uid();
  end if;
  new.sent_at := now();
  return new;
end $$;

create trigger follow_ups_enforce_rule
  before insert on public.follow_ups
  for each row execute function public.follow_ups_enforce_rule();

-- After the third attempt with no booking, filter the lead out.
create function public.follow_ups_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.leads l set status = 'filtered_out'
  where l.id in (select distinct lead_id from new_rows)
    and l.status in ('new', 'in_progress')
    and (select count(distinct f.call_id) from public.follow_ups f where f.lead_id = l.id) >= 3;
  return null;
end $$;

create trigger follow_ups_after_insert
  after insert on public.follow_ups
  referencing new table as new_rows
  for each statement execute function public.follow_ups_after_insert();

-- ---------------------------------------------------------------------------
-- Call history is append-only, even for the SQL editor.
-- ---------------------------------------------------------------------------
create function public.append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'append_only: % rows are never changed or deleted', tg_table_name;
end $$;

create trigger calls_append_only before update or delete on public.calls
  for each row execute function public.append_only();
create trigger calls_no_truncate before truncate on public.calls
  for each statement execute function public.append_only();
create trigger follow_ups_append_only before update or delete on public.follow_ups
  for each row execute function public.append_only();
create trigger follow_ups_no_truncate before truncate on public.follow_ups
  for each statement execute function public.append_only();

-- ---------------------------------------------------------------------------
-- Send a follow-up: render the text and email from the current templates with the
-- lead's first name and write both in one statement. Runs as the signed-in user, so
-- the rule and the roles apply. Returns the new rows (none if this call was already sent).
-- ---------------------------------------------------------------------------
create function public.send_follow_up(p_call_id bigint) returns setof public.follow_ups
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.calls where id = p_call_id) then
    raise exception 'follow_up_not_allowed: call % does not exist', p_call_id;
  end if;
  if (select count(*) from public.templates) < 2 then
    raise exception 'follow_up_not_allowed: the text and email templates are not set up';
  end if;

  return query
  insert into public.follow_ups (call_id, lead_id, channel, subject, message)
  select c.id, c.lead_id, t.channel, t.subject, replace(t.body, '{first_name}', l.first_name)
  from public.calls c
  join public.leads l on l.id = c.lead_id
  cross join public.templates t
  where c.id = p_call_id
  order by t.channel
  on conflict (call_id, channel) do nothing
  returning *;
end $$;

-- ---------------------------------------------------------------------------
-- Roles: who may do what (row-level security)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.templates enable row level security;
alter table public.calls enable row level security;
alter table public.follow_ups enable row level security;

create policy "staff read profiles" on public.profiles
  for select to authenticated using (true);

create policy "staff read leads" on public.leads
  for select to authenticated using (public.my_role() is not null);
create policy "leadership adds leads" on public.leads
  for insert to authenticated with check (public.my_role() = 'leadership');
create policy "leadership updates leads" on public.leads
  for update to authenticated using (public.my_role() = 'leadership') with check (public.my_role() = 'leadership');
create policy "leadership deletes leads" on public.leads
  for delete to authenticated using (public.my_role() = 'leadership');

create policy "staff read templates" on public.templates
  for select to authenticated using (public.my_role() is not null);
create policy "leadership adds templates" on public.templates
  for insert to authenticated with check (public.my_role() = 'leadership');
create policy "leadership edits templates" on public.templates
  for update to authenticated using (public.my_role() = 'leadership') with check (public.my_role() = 'leadership');
create policy "leadership deletes templates" on public.templates
  for delete to authenticated using (public.my_role() = 'leadership');

create policy "staff read calls" on public.calls
  for select to authenticated using (public.my_role() is not null);
create policy "staff log their own calls" on public.calls
  for insert to authenticated with check (public.my_role() is not null and caller_id = auth.uid());

create policy "staff read the outbox" on public.follow_ups
  for select to authenticated using (public.my_role() is not null);
create policy "callers follow up on their own calls, leadership on any" on public.follow_ups
  for insert to authenticated with check (
    public.my_role() = 'leadership'
    or exists (select 1 from public.calls c where c.id = call_id and c.caller_id = auth.uid())
  );

-- Table privileges. Nobody signed out sees anything. Calls and follow-ups have no
-- update or delete privilege at all, so those requests fail before any policy runs.
revoke all on public.profiles, public.leads, public.templates, public.calls, public.follow_ups from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.leads, public.templates to authenticated;
grant select, insert on public.calls, public.follow_ups to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.send_follow_up(bigint) to authenticated;
