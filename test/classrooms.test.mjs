import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFile(new URL('../supabase/' + name, import.meta.url), 'utf8');
const [owner, teacher, other, student, peer] = [1,2,3,4,5].map(n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'));

test('classroom privileges, observation integrity and enrollment boundaries', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
  `);
  for (const file of ['001_chinese_trainer.sql','002_classrooms.sql']) await db.exec(await migration(file));
  const op = async (sql, args = []) => {
    await db.exec('reset role');
    return db.query(sql, args);
  };
  const rpc = async (user, action, payload = {}) => {
    await db.exec('reset role; set role authenticated;');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
    return (await db.query('select public.ct_classroom_action($1,$2) as result',[action,JSON.stringify(payload)])).rows[0].result;
  };
  for (const [i, id] of [owner,teacher,other,student,peer].entries()) {
    await op('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,'learner'+i+'@example.test']);
  }
  const teacherCode = (await rpc(teacher,'snapshot')).code;
  const otherCode = (await rpc(other,'snapshot')).code;
  const studentCode = (await rpc(student,'snapshot')).code;
  const peerCode = (await rpc(peer,'snapshot')).code;
  await op('insert into ct_private.classroom_owner(user_id,expected_email) values($1,$2)',[owner,'learner0@example.test']);

  await t.test('only database-bound verified owner can grant teaching privileges', async () => {
    assert.equal((await rpc(owner,'snapshot')).role,'admin');
    await op(`update auth.users set raw_user_meta_data='{"role":"admin","email":"learner0@example.test"}' where id=$1`,[student]);
    assert.equal((await rpc(student,'snapshot')).role,'student');
    await assert.rejects(rpc(student,'setRole',{code:studentCode,role:'teacher'}),/Owner access/);
    await assert.rejects(rpc(student,'create',{name:'Escalation'}),/Teacher access/);
    await op('update auth.users set email_confirmed_at=null where id=$1',[owner]);
    await assert.rejects(rpc(owner,'setRole',{code:teacherCode,role:'teacher'}),/Owner access/);
    await op("update auth.users set email_confirmed_at=now(),email='changed@example.test' where id=$1",[owner]);
    assert.equal((await rpc(owner,'snapshot')).role,'student');
    await op("update auth.users set email='learner0@example.test' where id=$1",[owner]);
    await rpc(owner,'setRole',{code:teacherCode,role:'teacher'});
    await rpc(owner,'setRole',{code:otherCode,role:'teacher'});
    assert.equal((await rpc(teacher,'snapshot')).role,'teacher');
    await assert.rejects(rpc(teacher,'setRole',{code:peerCode,role:'teacher'}),/Owner access/);
    await assert.rejects(rpc(owner,'setRole',{code:peerCode,role:'admin'}),/Invalid role/);
  });

  const classroom = await rpc(teacher,'create',{name:'Campus Mandarin'});
  const observe = (id, code, events) => rpc(id,'observe',{ownerCode:code,events});
  const observation = (item, correct, skill='reading') => ({item,skill,correct});
  const reading = summary => summary.skills.find(x => x.skill === 'reading');
  const report = () => rpc(teacher,'report',{id:classroom.id});
  await t.test('roster, codes and class reports are private to their teacher', async () => {
    assert.match(classroom.joinCode,/^[A-F0-9]{32}$/);
    assert.equal((await rpc(teacher,'snapshot')).classes[0].joinCode,classroom.joinCode);
    assert.deepEqual((await rpc(other,'snapshot')).classes,[]);
    await assert.rejects(rpc(other,'report',{id:classroom.id}),/Class unavailable/);
    await assert.rejects(rpc(owner,'report',{id:classroom.id}),/Class unavailable/);
    await assert.rejects(rpc(student,'report',{id:classroom.id}),/Teacher access/);
    await observe(student,studentCode,[observation('before-class',true)]);
    await rpc(student,'join',{code:classroom.joinCode.toLowerCase()});
    await rpc(student,'join',{code:classroom.joinCode});
    await rpc(peer,'join',{code:classroom.joinCode});
    const enrolled = (await rpc(student,'snapshot')).classes[0];
    assert.equal(enrolled.name,'Campus Mandarin');
    assert.ok(!('joinCode' in enrolled));
    assert.ok(!('students' in enrolled));
    assert.equal(reading(await report()).attempts,0);
  });
  await t.test('only first practice outcomes count, with bounded and atomic batches',async () => {
    const first = observation('q1',false);
    await observe(student,studentCode,[first, observation('q1',true), observation('q2',true)]);
    await observe(student,studentCode,[observation('q1',true)]);
    let summary = await report();
    assert.equal(reading(summary).attempts,2);
    assert.equal(reading(summary).correct,1);
    assert.equal(reading(summary).status,'insufficient');
    await observe(student,studentCode,[observation('q3',false)]);
    await observe(peer,peerCode,[observation('q1',true),observation('q2',true),observation('q3',true)]);
    await assert.rejects(observe(peer,studentCode,[observation('q4',true)]),/different account/);
    await assert.rejects(observe(student,studentCode,[observation('q4',true),observation('q5','yes')]),/Invalid practice/);
    await assert.rejects(observe(student,studentCode,[{...first,learner:peer}]),/Invalid practice/);
    await assert.rejects(observe(student,studentCode,[observation('q4',true,'arbitrary')]),/Invalid practice/);
    await assert.rejects(observe(student,studentCode,Array(65).fill(first)),/batch size/);
    summary = await report();
    assert.equal(reading(summary).attempts,6);
    assert.equal(reading(summary).accuracy,67);
    assert.equal(reading(summary).status,'developing');
    const mine = reading(summary.students.find(s=>s.code===studentCode));
    const theirs = reading(summary.students.find(s=>s.code===peerCode));
    assert.equal(mine.status,'practice');
    assert.match(mine.recommendation,/sentence/);
    assert.equal(theirs.status,'strong');
    assert.equal(reading(await rpc(student,'snapshot')).attempts,4);
    assert.equal(summary.skills.find(s=>s.skill==='sound').accuracy,null);
  });
  await t.test('leaving or revoking a teacher immediately removes access',async () => {
    await rpc(student,'leave',{id:classroom.id});
    assert.equal((await report()).students.length,1);
    assert.equal(reading(await report()).attempts,3);
    await rpc(student,'join',{code:classroom.joinCode});
    assert.equal(reading((await report()).students.find(s=>s.code===studentCode)).attempts,0);
    await rpc(owner,'setRole',{code:teacherCode,role:'student'});
    assert.equal((await rpc(teacher,'snapshot')).role,'student');
    assert.deepEqual((await rpc(teacher,'snapshot')).classes,[]);
    await assert.rejects(report(),/Teacher access/);
    await assert.rejects(rpc(peer,'join',{code:classroom.joinCode}),/Class code unavailable/);
  });
  await t.test('anonymous and direct private reads or mutations are denied', async () => {
    await assert.rejects(rpc(null,'snapshot'),/Sign in/);
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query("select public.ct_classroom_action('snapshot','{}')"),/permission denied/);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select * from ct_private.enrollments'),/permission denied/);
    await assert.rejects(db.query("insert into ct_private.teachers values ($1)",[peer]),/permission denied/);
    await assert.rejects(db.query("select ct_private.skill_report(null,null)"),/permission denied/);
  });
});
