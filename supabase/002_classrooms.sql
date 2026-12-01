begin;

-- The database operator binds one existing, verified account to the owner role.
-- Never populate this table from editable user metadata or app requests.
create table ct_private.classroom_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  expected_email text not null check (expected_email = lower(trim(expected_email)) and expected_email <> '')
);
create table ct_private.teachers (
  user_id uuid primary key references ct_private.people(id) on delete cascade
);
create table ct_private.classrooms (
  id uuid primary key default gen_random_uuid(),
  teacher uuid not null references ct_private.people(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  join_code text not null unique default upper(replace(gen_random_uuid()::text, '-', '')),
  created_at timestamptz not null default now()
);
create index classrooms_teacher on ct_private.classrooms(teacher);
create table ct_private.enrollments (
  classroom uuid not null references ct_private.classrooms(id) on delete cascade,
  student uuid not null references ct_private.people(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (classroom, student)
);
create index enrollments_student on ct_private.enrollments(student);
create table ct_private.skill_catalog (
  skill text primary key,
  recommendation text not null
);
insert into ct_private.skill_catalog values
  ('shape', 'Compare similar-looking characters and point out the differing stroke.'),
  ('sound', 'Listen to a word before revealing its pinyin, then repeat it aloud.'),
  ('meaning', 'Recall the meaning before revealing the English gloss.'),
  ('reading', 'Read a short sentence and identify the word that answers the question.'),
  ('listening', 'Listen once for the main idea and again for the key detail.'),
  ('tones', 'Replay the example and trace its pitch contour.'),
  ('components', 'Rebuild a character from its components and say what each part cues.');
create table ct_private.practice_first (
  learner uuid not null references ct_private.people(id) on delete cascade,
  skill text not null references ct_private.skill_catalog(skill),
  item text not null check (item ~ '^[a-zA-Z0-9_.:-]{1,100}$'),
  correct boolean not null,
  observed_at timestamptz not null default clock_timestamp(),
  primary key (learner, skill, item)
);
create index practice_first_timeline on ct_private.practice_first(learner, observed_at);

alter table ct_private.classroom_owner enable row level security;
alter table ct_private.teachers enable row level security;
alter table ct_private.classrooms enable row level security;
alter table ct_private.enrollments enable row level security;
alter table ct_private.skill_catalog enable row level security;
alter table ct_private.practice_first enable row level security;
revoke all on ct_private.classroom_owner, ct_private.teachers, ct_private.classrooms,
  ct_private.enrollments, ct_private.skill_catalog, ct_private.practice_first from public, anon, authenticated;

create function ct_private.classroom_role(who uuid) returns text
language sql stable set search_path='' as $$
  select case
    when exists (select 1 from ct_private.classroom_owner o join auth.users u on u.id=o.user_id
      where u.id=who and u.email_confirmed_at is not null and lower(trim(u.email))=o.expected_email)
      then 'admin'
    when exists (select 1 from ct_private.teachers where user_id=who) then 'teacher'
    else 'student' end;
$$;

-- Only the checked RPC below can call this reader. Class reports include observations
-- recorded during current enrollment; a learner can see their own full history.
create function ct_private.skill_report(who uuid, room uuid) returns jsonb
language sql stable set search_path='' as $$
  with observations as (
    select p.skill, p.correct from ct_private.practice_first p
    where (who is null or p.learner=who)
      and (room is null or exists (select 1 from ct_private.enrollments e
        where e.classroom=room and e.student=p.learner and e.joined_at<=p.observed_at))
  ), counts as (
    select c.skill, c.recommendation, count(o.skill)::int attempts, count(*) filter (where o.correct)::int hits
    from ct_private.skill_catalog c left join observations o using (skill)
    group by c.skill,c.recommendation
  ), scored as (
    select *, round(100.0 * hits / nullif(attempts,0))::int accuracy,
      case when attempts<3 then 'insufficient' when hits*100<attempts*60 then 'practice'
        when hits*100<attempts*80 then 'developing' else 'strong' end status from counts
  )
  select jsonb_agg(jsonb_build_object('skill',skill,'attempts',attempts,'correct',hits,
    'accuracy',accuracy,'status',status,'recommendation', case
      when status='insufficient' then 'Try a few more distinct questions in this skill before drawing conclusions.'
      when status='strong' then 'Revisit this skill later with unfamiliar examples.'
      else recommendation end) order by skill) from scored;
$$;
revoke all on function ct_private.classroom_role(uuid), ct_private.skill_report(uuid,uuid)
  from public,anon,authenticated;

create function public.ct_classroom_action(action text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  my_role text;
  my_code text;
  my_name text;
  room ct_private.classrooms%rowtype;
  target uuid;
  event jsonb;
  classes jsonb;
  roster jsonb;
begin
  if me is null then raise exception 'Sign in to use classrooms.'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>16384
    then raise exception 'Invalid classroom request.'; end if;
  insert into ct_private.people(id) values(me) on conflict(id) do nothing;
  -- Serialize mutations by learner so concurrent retries cannot bypass caps.
  if action in ('create','join','leave','observe','setRole') then
    perform 1 from ct_private.people where id=me for update;
  end if;
  select p.code,p.name into my_code,my_name from ct_private.people p where p.id=me;
  my_role := ct_private.classroom_role(me);
  if action='snapshot' then
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',c.id,'name',c.name,'teacherName',p.name,
      'joinCode',case when c.teacher=me and my_role in ('teacher','admin') then c.join_code end))
      order by c.created_at,c.id),'[]') into classes from ct_private.classrooms c
      join ct_private.people p on p.id=c.teacher
      where (c.teacher=me and my_role in ('teacher','admin'))
        or exists(select 1 from ct_private.enrollments e where e.classroom=c.id and e.student=me);
    return jsonb_build_object('role',my_role,'code',my_code,'name',my_name,'classes',classes,
      'skills',ct_private.skill_report(me,null));
  elsif action='setRole' then
    if my_role<>'admin' then raise exception 'Owner access required.'; end if;
    if coalesce(payload->>'role','') not in ('student','teacher') then raise exception 'Invalid role.'; end if;
    select id into target from ct_private.people where code=upper(trim(payload->>'code')) for update;
    if target is null then raise exception 'Learner not found.'; end if;
    if exists (select 1 from ct_private.classroom_owner where user_id=target)
      then raise exception 'Owner role is managed separately.'; end if;
    if payload->>'role'='teacher' then
      insert into ct_private.teachers(user_id) values(target) on conflict do nothing;
    else delete from ct_private.teachers where user_id=target;
    end if;
  elsif action='create' then
    if my_role not in ('teacher','admin') then raise exception 'Teacher access required.'; end if;
    if jsonb_typeof(payload->'name') is distinct from 'string'
      or length(trim(payload->>'name')) not between 1 and 80 then raise exception 'Enter a class name (1–80 characters).'; end if;
    if (select count(*) from ct_private.classrooms where teacher=me)>=25 then raise exception 'Class limit reached.'; end if;
    insert into ct_private.classrooms(teacher,name) values(me,trim(payload->>'name')) returning * into room;
    return jsonb_build_object('id',room.id,'name',room.name,'joinCode',room.join_code);
  elsif action='join' then
    if my_role<>'student' then raise exception 'Only students can join with a code.'; end if;
    select * into room from ct_private.classrooms where join_code=upper(trim(payload->>'code')) for update;
    if room.id is null or room.teacher=me or ct_private.classroom_role(room.teacher) not in ('teacher','admin')
      then raise exception 'Class code unavailable.'; end if;
    if not exists(select from ct_private.enrollments where student=me and classroom=room.id) then
      if (select count(*) from ct_private.enrollments where classroom=room.id)>=100
        or (select count(*) from ct_private.enrollments where student=me)>=25 then raise exception 'Enrollment limit reached.'; end if;
      insert into ct_private.enrollments(classroom, student) values(room.id,me);
    end if;
  elsif action='leave' then
    delete from ct_private.enrollments where student=me and classroom=(payload->>'id')::uuid;
  elsif action='observe' then
    if payload->>'ownerCode' is distinct from my_code then raise exception 'Practice belongs to a different account.'; end if;
    if jsonb_typeof(payload->'events') is distinct from 'array' then raise exception 'Invalid practice batch.'; end if;
    if jsonb_array_length(payload->'events') not between 1 and 64 then raise exception 'Invalid practice batch size.'; end if;
    for event in select value from jsonb_array_elements(payload->'events') loop
      if jsonb_typeof(event) is distinct from 'object' then raise exception 'Invalid practice observation.'; end if;
      if jsonb_typeof(event->'item') is distinct from 'string' or event->>'item' !~ '^[a-zA-Z0-9_.:-]{1,100}$'
        or jsonb_typeof(event->'correct') is distinct from 'boolean'
        or not exists(select from ct_private.skill_catalog where skill=event->>'skill')
        or (event - array['item','skill','correct']) <> '{}'::jsonb then raise exception 'Invalid practice observation.'; end if;
      insert into ct_private.practice_first(learner,skill,item,correct)
        values(me,event->>'skill',event->>'item',(event->>'correct')::boolean) on conflict do nothing;
    end loop;
    if (select count(*) from ct_private.practice_first where learner=me)>5000 then raise exception 'Practice item limit reached.'; end if;
  elsif action='report' then
    if my_role not in ('teacher','admin') then raise exception 'Teacher access required.'; end if;
    select * into room from ct_private.classrooms where id=(payload->>'id')::uuid and teacher=me;
    if room.id is null then raise exception 'Class unavailable.'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('code',p.code,'name',p.name,
      'skills',ct_private.skill_report(e.student,room.id)) order by p.name,p.code),'[]')
      into roster from ct_private.enrollments e join ct_private.people p on p.id=e.student where e.classroom=room.id;
    return jsonb_build_object('id',room.id,'name',room.name,'joinCode',room.join_code,
      'students',roster,'skills',ct_private.skill_report(null,room.id));
  else raise exception 'Unknown classroom action.';
  end if;
  return jsonb_build_object('saved',true);
end;
$$;
revoke all on function public.ct_classroom_action(text,jsonb) from public,anon;
grant execute on function public.ct_classroom_action(text,jsonb) to authenticated;
commit;
