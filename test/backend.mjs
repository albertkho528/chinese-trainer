import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {localBackend} from '../test-support/local-backend.mjs';

const origin='https://trainer.example';
const env={SUPABASE_URL:'https://fixture.example',SUPABASE_ANON_KEY:'local-test',ASSETS:{fetch:()=>new Response('static')}};
function client(){
  const jar=new Map();
  return async(action,payload={},options={})=>{
    const req=new Request(origin+'/api/'+action,{method:'POST',headers:{
      Origin:origin,'Content-Type':'application/json',Cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),...options
    },body:JSON.stringify(payload)});
    const response=await worker.fetch(req,env);
    for(const cookie of response.headers.getSetCookie()){
      const [key,value]=cookie.split(';')[0].split('=');if(value)jar.set(key,value);else jar.delete(key);
    }
    return {status:response.status,body:await response.json()};
  };
}
test('static and guest routes do not require a database',async()=>{
  assert.equal(await (await worker.fetch(new Request(origin),env)).text(),'static');
  assert.deepEqual(await (await worker.fetch(new Request(origin+'/api/status'),{})).json(),{configured:false});
  assert.equal((await client()('snapshot')).status,401);
  assert.equal((await client()('ready',{},{Origin:'https://other.example'})).status,403);
  assert.equal((await client()('ready',{}, {'Content-type':'text/plain'})).status,403);
});
test('two authenticated clients play one live, resumable, server-scored match',async t=>{
  const {db,handle}=await localBackend();
  t.after(()=>db.close());
  t.mock.method(globalThis,'fetch',(target,init)=>handle(new Request(target,init)));
  const a=client(),b=client(),c=client();
  const ok=async(result)=>{const {status,body}=await result;assert.equal(status,200,JSON.stringify(body));return body;};
  const email='a@example.test',password='example-password';
  for(const [i,player] of [a,b,c].entries())await ok(player('signup',{email:[email,'b@example.test','c@example.test'][i],password}));
  const sa=await ok(a('snapshot')), sb=await ok(b('snapshot'));await ok(c('snapshot'));
  assert.match(sa.profile.code,/^[1-9][0-9]{7}$/);
  assert.deepEqual(await ok(a('sync',{lessons:{one:true}})),{one:true});
  const secondDevice=client();await ok(secondDevice('login',{email,password}));assert.deepEqual(await ok(secondDevice('sync',{lessons:{two:true}})),{one:true,two:true});
  assert.equal((await a('challenge',{code:sb.profile.code})).status,400);
  await ok(a('invite',{code:sb.profile.code}));await ok(b('accept',{code:sa.profile.code}));
  const [room1,room2]=await Promise.all([ok(a('challenge',{code:sb.profile.code,level:7})),ok(b('challenge',{code:sa.profile.code,level:7}))]);
  assert.equal(room1.code,room2.code);assert.equal(room1.state,'lobby');assert.equal(room1.question,null);
  assert.equal(room1.level,7);assert.equal(sa.profile.role,'student');
  const code=room1.code;
  assert.match(code,/^[A-F0-9]{8}$/);
  assert.equal((await c('room',{code})).status,400);
  assert.equal((await c('snapshot')).body.rooms.length,0);
  const q=await db.query("select has_schema_privilege('authenticated','ct_private','usage') as private_access, has_function_privilege('anon','public.ct_action(text,jsonb)','execute') as guest_rpc");
  assert.deepEqual(q.rows[0],{private_access:false,guest_rpc:false});
  const ready=await ok(a('ready',{code}));assert.equal(ready.state,'lobby');assert.equal(ready.ready,true);assert.equal(ready.opponentReady,false);
  await Promise.all([ok(a('ready',{code})),ok(b('ready',{code}))]);
  const count=await ok(a('room',{code}));assert.equal(count.state,'countdown');assert.equal(count.question,null);
  assert.equal((await a('answer',{code,index:0,choice:'休'})).status,400);
  await db.query("update ct_private.rooms set starts=clock_timestamp()-interval '1 second',ends=clock_timestamp()+interval '59 seconds' where code=$1",[code]);
  for(let index=0;index<count.total;index++){
    const [pa,pb]=await Promise.all([ok(secondDevice('room',{code})),ok(b('room',{code}))]);
    assert.equal(pa.state,'live');assert.deepEqual(pa.question,pb.question);assert.equal(pa.index,index);
    assert.equal(pa.question.options.length,4);assert.equal(Object.hasOwn(pa.question,'answer'),false);
    if(index===0){
      assert.equal((await a('answer',{code,index:2,choice:pa.question.options[0]})).status,400);
      assert.equal((await a('answer',{code,index:0,choice:'not an option'})).status,400);
    }
    const choice=pa.question.options[0],result=await ok(a('answer',{code,index,choice}));
    const opponent=await ok(b('room',{code}));assert.equal(opponent.opponentIndex,index+1);assert.equal(opponent.opponentScore,result.score);
    await Promise.all([ok(b('answer',{code,index,choice})),ok(a('answer',{code,index,choice}))]);
    assert.equal((await a('answer',{code,index,choice:pa.question.options[1]})).status,400);
  }
  const result=await ok(b('room',{code}));assert.equal(result.state,'finished');assert.equal(result.score,result.opponentScore);
  assert.equal(result.index,6);assert.equal(result.opponentIndex,6);
  const snap=await ok(a('snapshot'));assert.equal(snap.board.length,2);
  assert.ok(snap.board.every(e=>e.points===result.score && e.rank===1));
  assert.equal((await ok(a('collection'))).rows.reduce((n,w)=>n+w.duels,0),6);
  assert.equal((await ok(c('collection'))).total,0);
  const sample={owner:sa.profile.code,event:'10000000-0000-4000-8000-000000000001',source:'learning',words:['我','我','missing']};
  await ok(a('encounter',sample));await ok(a('encounter',sample));
  assert.equal((await b('encounter',sample)).status,400);
  const repeated={...sample,event:'10000000-0000-4000-8000-000000000002',source:'arcade'};
  await ok(a('encounter',repeated));
  const [entry]=(await ok(secondDevice('collection',{search:'我'}))).rows.filter(r=>r.word==='我');
  assert.equal(entry.learning,1);assert.equal(entry.arcade,1);assert.equal(entry.encounters,2);
  const skill={owner:sa.profile.code,level:1,item:'word.6211',word:'我',skill:'meaning',correct:false,event:sample.event};
  await ok(a('practiceAnswer',skill));
  const due=await ok(secondDevice('reviewDue',{level:1}));assert.equal(due[0].item,skill.item);
  await ok(a('practiceAnswer',{...skill,correct:true,event:repeated.event}));
  await ok(a('practiceAnswer',{...skill,correct:true,event:repeated.event}));
  assert.deepEqual(await ok(secondDevice('reviewDue',{level:1})),[]);
  assert.equal((await ok(secondDevice('collection',{search:'我'}))).rows[0].recall,'Recalled');
  await ok(a('preferences',{owner:sa.profile.code,mode:'study',level:4}));
  assert.equal((await ok(secondDevice('snapshot'))).profile.studyLevel,4);
  const next=await ok(a('challenge',{code:sb.profile.code}));
  await Promise.all([ok(a('ready',{code:next.code})),ok(b('ready',{code:next.code}))]);
  await db.query("update ct_private.rooms set starts=clock_timestamp()-interval '61 seconds',ends=clock_timestamp()-interval '1 second' where code=$1",[next.code]);
  assert.equal((await a('answer',{code:next.code,index:0,choice:'明'})).status,400);
  assert.equal((await ok(a('room',{code:next.code}))).state,'finished');
  await ok(a('remove',{code:sb.profile.code}));assert.deepEqual((await ok(a('snapshot'))).friends,[]);
});
