begin;
create schema ct_private;
revoke all on schema ct_private from public,anon,authenticated;

create table ct_private.people(
 id uuid primary key references auth.users on delete cascade,
 code text not null unique,
 name text not null default 'Learner', lessons jsonb not null default '{}'
);
-- Reserve a candidate for this transaction so simultaneous signups can retry
-- a collision without exposing a duplicate ID or interrupting account creation.
create function ct_private.next_friend_code() returns text language plpgsql volatile set search_path='' as $$
declare candidate int;
begin
  for attempt in 1..32 loop
    candidate := 10000000 + (('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 90000000)::int;
    if pg_try_advisory_xact_lock(172044, candidate) and not exists(select from ct_private.people p where p.code=candidate::text) then
      return candidate::text;
    end if;
  end loop;
  raise exception 'Unable to reserve a player ID. Try again.';
end; $$;
alter table ct_private.people alter column code set default ct_private.next_friend_code();
create table ct_private.friends(
 a uuid references ct_private.people on delete cascade, b uuid references ct_private.people on delete cascade,
 sender uuid not null,accepted boolean not null default false,primary key(a,b),check(a<b and sender in(a,b))
);
create index friends_b on ct_private.friends(b);
create table ct_private.limits(owner uuid references ct_private.people on delete cascade,day date,invites int not null default 0,games int not null default 0,primary key(owner,day));
create table ct_private.cards(id integer primary key, clue text not null, pieces text[] not null,correct text unique not null);
insert into ct_private.cards values
(1,'Rest',array['亻','木'],'休'),(2,'Bright',array['日','月'],'明'),(3,'Forest',array['木','木','木'],'森'),
(4,'Woods',array['木','木'],'林'),(5,'Ask',array['门','口'],'问'),(6,'Interval',array['门','日'],'间'),
(7,'Good',array['女','子'],'好'),(8,'Man',array['田','力'],'男'),(9,'Crowd',array['人','人','人'],'众'),
(10,'Sharp',array['小','大'],'尖'),(11,'Dust',array['小','土'],'尘'),(12,'From',array['人','人'],'从');
create table ct_private.rooms(
 code text primary key default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
 host uuid not null references ct_private.people on delete cascade,guest uuid not null references ct_private.people on delete cascade,
 created timestamptz not null default now(), seed uuid not null default gen_random_uuid(),deck jsonb not null,answers jsonb not null,
 host_ready boolean not null default false,guest_ready boolean not null default false,
 starts timestamptz, ends timestamptz,finished timestamptz, host_score int not null default 0,guest_score int not null default 0,
 host_picks text[] not null default '{}',guest_picks text[] not null default '{}',check(host<>guest)
);
create index rooms_host on ct_private.rooms(host,created desc);
create index rooms_guest on ct_private.rooms(guest,created desc);
alter table ct_private.people enable row level security;
alter table ct_private.friends enable row level security;
alter table ct_private.limits enable row level security;
alter table ct_private.rooms enable row level security;
alter table ct_private.cards enable row level security;

create function ct_private.room_view(r ct_private.rooms, viewer uuid, moment timestamptz) returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object(
 'code',r.code,'opponent',(select name from ct_private.people where id=case when viewer=r.host then r.guest else r.host end),
 'state',case when r.finished is not null or moment>=r.ends or (r.starts is null and moment>=r.created+interval '15 minutes') then 'finished'
              when r.starts is null then 'lobby' when moment<r.starts then 'countdown' else 'live' end,
 'now',moment,'starts',r.starts,'ends',r.ends,'lobbyExpires',r.created+interval '15 minutes',
 'ready',case when viewer=r.host then r.host_ready else r.guest_ready end,
 'opponentReady',case when viewer=r.host then r.guest_ready else r.host_ready end,
 'score',case when viewer=r.host then r.host_score else r.guest_score end,
 'opponentScore',case when viewer=r.host then r.guest_score else r.host_score end,
 'index',cardinality(case when viewer=r.host then r.host_picks else r.guest_picks end),
 'opponentIndex',cardinality(case when viewer=r.host then r.guest_picks else r.host_picks end),'total',jsonb_array_length(r.deck),
 'question',case when moment>=r.starts and moment<r.ends and r.finished is null then
 r.deck->cardinality(case when viewer=r.host then r.host_picks else r.guest_picks end) end);
$$;
create function public.ct_action(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); peer uuid; snapshot jsonb; keycode text; r ct_private.rooms%rowtype; choices text[];
 idx integer; chosen text; moment timestamptz; seed_id uuid; cards jsonb; solutions jsonb;
 today date:=(now() at time zone 'UTC')::date;
begin
 if me is null then raise exception 'Sign in to continue.'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>32768 then raise exception 'Invalid request.'; end if;
 if not exists (select 1 from ct_private.people where id=me) then insert into ct_private.people(id) values(me) on conflict(id) do nothing; end if;
 if action='sync' then
   if jsonb_typeof(payload->'lessons') is distinct from 'object' then raise exception 'Invalid progress.'; end if;
   if exists(select from jsonb_each(payload->'lessons') x where x.key !~ '^[a-zA-Z0-9_.:-]{1,100}$' or x.value<>'true'::jsonb) then raise exception 'Invalid lesson.'; end if;
   update ct_private.people set lessons=lessons || (payload->'lessons') where id=me returning lessons into snapshot;
   if (select count(*) from jsonb_each(snapshot))>1000 then raise exception 'Too many lessons.'; end if;
   return snapshot;
 elsif action='profile' then
   if coalesce(length(trim(payload->>'name')),0) not between 1 and 32 then raise exception 'Enter a name of 1 to 32 characters.'; end if;
   update ct_private.people set name=trim(payload->>'name') where id=me;
 elsif action in('invite','accept','remove','challenge') then
   select id into peer from ct_private.people where code=upper(trim(payload->>'code'));
   if peer is null or peer=me then raise exception 'Choose another learner using their friend code.'; end if;
   if action='invite' then
     insert into ct_private.limits(owner,day,invites) values(me,today,1) on conflict(owner,day) do update set invites=ct_private.limits.invites+1 where ct_private.limits.invites<20;
     if not found then raise exception 'Daily invitation limit reached.'; end if;
     insert into ct_private.friends(a,b,sender) values(least(me,peer),greatest(me,peer),me) on conflict do nothing;
   elsif action='accept' then
     update ct_private.friends set accepted=true where a=least(me,peer) and b=greatest(me,peer) and sender<>me;
     if not found then raise exception 'Invitation unavailable.'; end if;
   elsif action='remove' then
     delete from ct_private.friends where a=least(me,peer) and b=greatest(me,peer);
     delete from ct_private.rooms where starts is null and me in(host,guest) and peer in(host,guest);
   else
     perform 1 from ct_private.friends where a=least(me,peer) and b=greatest(me,peer) and accepted for update;
     if not found then raise exception 'Choose an accepted friend.'; end if;
     select * into r from ct_private.rooms where me in(host,guest) and peer in(host,guest) and finished is null
       and coalesce(ends,created+interval '15 minutes')>clock_timestamp() limit 1;
     if found then return ct_private.room_view(r,me,clock_timestamp()); end if;
     insert into ct_private.limits(owner,day,games) values(me,today,1) on conflict(owner,day) do update set games=ct_private.limits.games+1 where ct_private.limits.games<20;
     if not found then raise exception 'Daily challenge limit reached.'; end if;
     seed_id:=gen_random_uuid();
     with selected as (select c.*,md5(seed_id::text||'/'||c.id::text) ord from ct_private.cards c order by ord limit 6),
     deck as (select s.*, (select jsonb_agg(x.v order by md5(seed_id::text||s.id::text||x.v)) from (
       select s.correct v union all (select q.correct from ct_private.cards q where q.id<>s.id order by md5(seed_id::text||s.id::text||q.correct) limit 3)
     ) x) options from selected s)
     select jsonb_agg(jsonb_build_object('clue',clue,'pieces',pieces,'options',options) order by ord),
       jsonb_agg(correct order by ord) into cards,solutions from deck;
     insert into ct_private.rooms(host,guest,seed,deck,answers) values(me,peer,seed_id,cards,solutions) returning * into r;
     return ct_private.room_view(r,me,clock_timestamp());
   end if;
 elsif action in('room','ready','answer') then
   keycode:=upper(trim(payload->>'code'));
   if action='room' then select * into r from ct_private.rooms where code=keycode and me in(host,guest);
   else select * into r from ct_private.rooms where code=keycode and me in(host,guest) for update; end if;
   if r.code is null then raise exception 'Room unavailable.'; end if;
   moment:=clock_timestamp();
   if action='ready' and r.starts is null then
     if moment>=r.created+interval '15 minutes' then raise exception 'This invitation has expired.'; end if;
     update ct_private.rooms set host_ready=host_ready or me=host,guest_ready=guest_ready or me=guest where code=r.code returning * into r;
     if r.host_ready and r.guest_ready then
       update ct_private.rooms set starts=moment+interval '3 seconds',ends=moment+interval '63 seconds' where code=r.code returning * into r;
     end if;
   elsif action='answer' then
     if coalesce(payload->>'index','') !~ '^[0-9]$' or coalesce(length(payload->>'choice'),0) not between 1 and 8 then raise exception 'Invalid answer.'; end if;
     idx:=(payload->>'index')::integer; chosen:=payload->>'choice';
     choices:=case when me=r.host then r.host_picks else r.guest_picks end;
     if idx<cardinality(choices) then
       if choices[idx+1]<>chosen then raise exception 'This round is already scored.'; end if;
       return ct_private.room_view(r,me,moment);
     end if;
     if r.starts is null or moment<r.starts or moment>=r.ends or r.finished is not null then raise exception 'The match is outside its play window.'; end if;
     if idx<>cardinality(choices) or idx>=jsonb_array_length(r.deck) or not ((r.deck->idx->'options') ? chosen) then raise exception 'Invalid round or choice.'; end if;
     if me=r.host then
       update ct_private.rooms set host_picks=array_append(host_picks,chosen),host_score=host_score+(chosen=r.answers->>idx)::int where code=r.code returning * into r;
     else
       update ct_private.rooms set guest_picks=array_append(guest_picks,chosen),guest_score=guest_score+(chosen=r.answers->>idx)::int where code=r.code returning * into r;
     end if;
     if cardinality(r.host_picks)=jsonb_array_length(r.deck) and cardinality(r.guest_picks)=jsonb_array_length(r.deck) then
       update ct_private.rooms set finished=moment where code=r.code returning * into r;
     end if;
   end if;
   return ct_private.room_view(r,me,moment);
 elsif action<>'snapshot' then raise exception 'Unknown action.'; end if;
 if action<>'snapshot' then return jsonb_build_object('saved',true); end if;
 moment:=clock_timestamp();
 with friends as(
  select p.id,p.code,p.name,f.accepted,(f.sender=me) outgoing from ct_private.friends f join ct_private.people p on p.id=case when f.a=me then f.b else f.a end where me in(f.a,f.b)
 ), visible as(select me id union all select id from friends where accepted),
 scores as(select p.code,p.name,coalesce(sum(case when v.id=g.host then g.host_score else g.guest_score end),0)::int points
  from visible v join ct_private.people p on p.id=v.id left join ct_private.rooms g on v.id in(g.host,g.guest) and coalesce(g.finished,g.ends)<=moment
  and coalesce(g.finished,g.ends)>=(date_trunc('week',moment at time zone 'UTC') at time zone 'UTC') group by p.code,p.name),
 ranks as(select scores.*,dense_rank() over(order by points desc) rank from scores),
 recent as(select g.* from ct_private.rooms g where me in(g.host,g.guest) order by created desc limit 20)
 select jsonb_build_object('profile',(select jsonb_build_object('name',name,'code',code) from ct_private.people where id=me),
 'friends',coalesce((select jsonb_agg(to_jsonb(f)-'id' order by f.name) from friends f),'[]'::jsonb),
 'rooms',coalesce((select jsonb_agg(ct_private.room_view(g,me,moment)-'question' order by g.created desc) from ct_private.rooms g join recent v on v.code=g.code),'[]'::jsonb),
 'board',coalesce((select jsonb_agg(to_jsonb(k) order by k.rank,k.name) from (select * from ranks order by rank,name limit 50) k),'[]'::jsonb)) into snapshot;
 return snapshot;
end; $$;
revoke all on function public.ct_action(text,jsonb) from public,anon;
grant execute on function public.ct_action(text,jsonb) to authenticated;
commit;
