begin;
create table public.ct_hsk_packs (
  level smallint not null check (level between 1 and 7),
  pack smallint not null check (pack >= 0),
  words jsonb not null check (jsonb_typeof(words)='array' and jsonb_array_length(words) between 1 and 16),
  sentences jsonb not null default '[]' check (jsonb_typeof(sentences)='array'),
  primary key (level,pack)
);
alter table public.ct_hsk_packs enable row level security;
revoke all on public.ct_hsk_packs from public, anon, authenticated;
grant select on public.ct_hsk_packs to anon, authenticated;
create policy read_catalog on public.ct_hsk_packs for select to anon, authenticated using (true);
insert into ct_private.skill_catalog values
 ('pinyin','Read the character aloud, then check its pinyin and tone marks.'),
 ('fromPinyin','Read the tone marks and use the gloss to choose the matching characters.'),
 ('order','Identify the subject and main verb, then place modifiers and complements around them.');
commit;
