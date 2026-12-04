begin;
-- Public course content, separate from private learner activity.
create table public.ct_resources (name text primary key, content jsonb not null);
alter table public.ct_resources enable row level security;
revoke all on public.ct_resources from public,anon,authenticated;
grant select on public.ct_resources to anon,authenticated;
create policy read_resources on public.ct_resources for select to anon,authenticated using(true);

create table ct_private.words(
 word text primary key, level smallint not null, pack smallint not null,
 pinyin text not null, meaning text not null
);
create index words_pack on ct_private.words(level,pack);
alter table ct_private.words enable row level security;
create function ct_private.index_pack() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op<>'INSERT' then delete from ct_private.words where level=old.level and pack=old.pack; end if;
 if tg_op<>'DELETE' then
   delete from ct_private.words where level=0 and word in(select w->>0 from jsonb_array_elements(new.words) w);
   insert into ct_private.words select w->>0,new.level,new.pack,w#>>'{1,0,0}',w#>>'{1,0,1,0}'
   from jsonb_array_elements(new.words) as w;
 end if;
 return null;
end $$;
create trigger index_catalog_words after insert or update or delete on public.ct_hsk_packs
for each row execute function ct_private.index_pack();
insert into ct_private.words select w->>0,p.level,p.pack,w#>>'{1,0,0}',w#>>'{1,0,1,0}'
from public.ct_hsk_packs p cross join lateral jsonb_array_elements(p.words) w;

-- Guided course glosses cover expressions outside the numbered vocabulary catalog.
create function ct_private.index_supplement() returns trigger language plpgsql set search_path='' as $$
begin
 if new.name='campus' then
   insert into ct_private.words
   select distinct on (v->>'text') v->>'text',0,-1,v->>'pinyin',v->>'meaning'
   from jsonb_array_elements(new.content->'units') u cross join lateral jsonb_array_elements(u->'items') v
   on conflict(word) do update set pinyin=excluded.pinyin,meaning=excluded.meaning where ct_private.words.level=0;
 end if;
 return null;
end $$;
create trigger index_supplement after insert or update on public.ct_resources for each row execute function ct_private.index_supplement();
alter table ct_private.people add column study_level smallint not null default 1 check(study_level between 1 and 7),
 add column game_level smallint not null default 1 check(game_level between 1 and 7);

create table ct_private.encounters(
 learner uuid not null references auth.users on delete cascade, event uuid not null, word text not null,
 source text not null check(source in ('learning','arcade','duel')), seen_at timestamptz not null default now(),
 primary key(learner,event,word)
);
create index learner_words on ct_private.encounters(learner,word);
alter table ct_private.encounters enable row level security;
create table ct_private.review_skills(
 learner uuid not null references auth.users on delete cascade, level smallint not null,
 item text not null, skill text not null, streak smallint not null, due timestamptz not null, word text,
 primary key(learner,level,item,skill)
);
create index review_due on ct_private.review_skills(learner,level,due);
alter table ct_private.review_skills enable row level security;
create table ct_private.review_receipts(learner uuid references auth.users on delete cascade,event uuid,primary key(learner,event));
alter table ct_private.review_receipts enable row level security;
alter table ct_private.rooms add column hsk_level smallint check(hsk_level between 1 and 7);

-- Make one server-held deck per room. Every distractor comes from the host's selected level.
create function ct_private.duel_deck(tier integer) returns table(deck jsonb,answers jsonb)
language sql volatile set search_path='' as $$
 with selected as materialized (
   select w.word,w.pinyin,w.meaning,random() ord from ct_private.words w
    where w.level=tier order by ord limit 6
 ), cards as (
   select s.*, (select jsonb_agg(t.word order by random()) from (
      select s.word union all (select w.word from ct_private.words w
       where w.level=tier and w.word<>s.word and lower(w.pinyin)<>lower(s.pinyin)
       order by random() limit 3)
    ) t) choices from selected s
 )
 select jsonb_agg(jsonb_build_object('clue',meaning,'pieces',jsonb_build_array(pinyin),'options',choices) order by ord),
        jsonb_agg(word order by ord) from cards;
$$;
-- Preserve the tested clock, membership, retries and scoring logic of existing rooms.
alter function public.ct_action(text,jsonb) set schema ct_private;
revoke all on function ct_private.ct_action(text,jsonb) from public,anon,authenticated;
create function public.ct_action(action text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); peer uuid; tier integer; r ct_private.rooms%rowtype;
 result jsonb; built record; page_no int; term text; idx int;
begin
 if me is null then raise exception 'Sign in to continue.'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>32768 then raise exception 'Invalid request.'; end if;
 if action in ('reviewDue','practiceAnswer') then
   if coalesce(payload->>'level','') !~ '^[1-7]$' then raise exception 'Choose a level.'; end if;
   tier:=(payload->>'level')::integer;
   if action='reviewDue' then
     select coalesce(jsonb_agg(jsonb_build_object('item',item,'skill',skill,'due',extract(epoch from due)*1000) order by due),'[]')
     into result from ct_private.review_skills where learner=me and level=tier and due<=now();
     return result;
   end if;
   if not exists(select from ct_private.people p where p.id=me and p.code=payload->>'owner')
     or coalesce(payload->>'event','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
     or coalesce(payload->>'skill','') not in ('pinyin','fromPinyin','meaning','order')
     or coalesce(payload->>'item','') !~ '^(word\.[a-f0-9-]+|order\.[1-7]\.[a-zA-Z0-9.-]+)$'
     or length(payload->>'item')>100 or jsonb_typeof(payload->'correct') is distinct from 'boolean'
     then raise exception 'Invalid review result.'; end if;
   insert into ct_private.review_receipts values(me,(payload->>'event')::uuid) on conflict do nothing;
   if found then
     insert into ct_private.review_skills as prior values(me,tier,payload->>'item',payload->>'skill',
       (payload->>'correct')::boolean::int,case when (payload->>'correct')::boolean then now()+interval '1 day' else now() end,(select word from ct_private.words where level=tier and word=payload->>'word'))
     on conflict(learner,level,item,skill) do update set
       streak=case when excluded.streak=0 then 0 else least(prior.streak+1,6) end,
       due=case when excluded.streak=0 then now() else now()+ (array[1,3,7,14,30,60])[least(prior.streak+1,6)]*interval '1 day' end;
   end if;
   return jsonb_build_object('saved',true);
 elsif action='preferences' then
   if coalesce(payload->>'level','') !~ '^[1-7]$' or coalesce(payload->>'mode','') not in ('study','game') then raise exception 'Invalid preference.'; end if;
   update ct_private.people set study_level=case when payload->>'mode'='study' then (payload->>'level')::integer else study_level end,
     game_level=case when payload->>'mode'='game' then (payload->>'level')::integer else game_level end where id=me and code=payload->>'owner';
   if not found then raise exception 'Account changed.'; end if;
   return jsonb_build_object('saved',true);
 elsif action='encounter' then
   if not exists(select from ct_private.people p where p.id=me and p.code=payload->>'owner')
      or coalesce(payload->>'source','') not in ('learning','arcade')
      or coalesce(payload->>'event','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      or jsonb_typeof(payload->'words') is distinct from 'array' then raise exception 'Invalid encounter.'; end if;
   if jsonb_array_length(payload->'words') not between 1 and 64 then raise exception 'Invalid word count.'; end if;
   insert into ct_private.encounters(learner,event,word,source)
   select distinct me,(payload->>'event')::uuid,w.word,payload->>'source'
   from jsonb_array_elements_text(payload->'words') s(word) join ct_private.words w using(word)
   on conflict do nothing;
   return jsonb_build_object('saved',true);
 elsif action='collection' then
   page_no:=least(100000,greatest(0,coalesce((payload->>'page')::integer,0)));
   term:=left(coalesce(payload->>'search',''),80);
   with counts as materialized (
     select e.word,w.pinyin,w.meaning,w.level,
       count(*) filter(where e.source='learning') learning,
       count(*) filter(where e.source in ('arcade','duel')) arcade,
       count(*) filter(where e.source='duel') duels,count(*) encounters,max(e.seen_at) last_seen
     from ct_private.encounters e left join ct_private.words w on w.word=e.word
     where e.learner=me and (term='' or strpos(e.word,term)>0 or strpos(lower(w.pinyin),lower(term))>0 or strpos(lower(w.meaning),lower(term))>0)
     group by e.word,w.pinyin,w.meaning,w.level
   ), rows as (select c.*,case when recall.failed then 'Needs review' when recall.recalled then 'Recalled' else 'Seen' end recall
     from (select * from counts order by last_seen desc,word limit 30 offset page_no*30) c
     left join lateral (select bool_or(streak=0) failed,bool_or(streak>0) recalled from ct_private.review_skills s where s.learner=me and s.word=c.word) recall on true)
   select jsonb_build_object('total',(select count(*) from counts),'rows',coalesce((select jsonb_agg(to_jsonb(rows) order by last_seen desc,word) from rows),'[]')) into result;
   return result;
 elsif action='challenge' then
   if coalesce(payload->>'level','1') !~ '^[1-7]$' then raise exception 'Choose an HSK level.'; end if;
   tier:=coalesce((payload->>'level')::integer,1);
   select id into peer from ct_private.people where code=payload->>'code';
   perform 1 from ct_private.friends where a=least(me,peer) and b=greatest(me,peer) and accepted for update;
   if peer is null or not found then raise exception 'Choose an accepted friend.'; end if;
   select * into r from ct_private.rooms where me in(host,guest) and peer in(host,guest) and finished is null
     and coalesce(ends,created+interval '15 minutes')>clock_timestamp() limit 1;
   if not found then
     insert into ct_private.limits(owner,day,games) values(me,(now() at time zone 'UTC')::date,1)
     on conflict(owner,day) do update set games=ct_private.limits.games+1 where ct_private.limits.games<20;
     if not found then raise exception 'Daily challenge limit reached.'; end if;
     select * into built from ct_private.duel_deck(tier);
     if coalesce(jsonb_array_length(built.deck),0)<>6 then raise exception 'This level is not ready.'; end if;
     insert into ct_private.rooms(host,guest,hsk_level,deck,answers) values(me,peer,tier,built.deck,built.answers) returning * into r;
   end if;
   return ct_private.room_view(r,me,clock_timestamp())||jsonb_build_object('level',r.hsk_level);
 end if;
 if action='sync' and payload?'owner' and not exists(select from ct_private.people where id=me and code=payload->>'owner') then raise exception 'Account changed.'; end if;
 result:=ct_private.ct_action(action,payload);
 if action='snapshot' then
   return jsonb_set(result,'{profile}',result->'profile'||(select jsonb_build_object('role',ct_private.classroom_role(me),
     'studyLevel',p.study_level,'gameLevel',p.game_level) from ct_private.people p where p.id=me));
 elsif action in('room','ready','answer') then
   select * into r from ct_private.rooms where code=result->>'code' and me in(host,guest);
   if action='answer' and r.hsk_level is not null then
     idx:=(payload->>'index')::integer;
     insert into ct_private.encounters(learner,event,word,source)
     values(me,md5(r.seed::text||':'||idx)::uuid,r.answers->>idx,'duel') on conflict do nothing;
   end if;
   return result||jsonb_build_object('level',r.hsk_level);
 end if;
 return result;
end $$;
revoke all on function public.ct_action(text,jsonb) from public,anon;
grant execute on function public.ct_action(text,jsonb) to authenticated;
revoke all on function ct_private.duel_deck(integer),ct_private.index_pack(),ct_private.index_supplement() from public,anon,authenticated;
commit;
