import test from 'node:test';
import assert from 'node:assert/strict';
import {units,words,sections} from '../public/curriculum.js';
import {recordAnswer,introduceSkills,readState,updateState,reviewQueue,shuffle,storageKey} from '../public/study-state.js';
import {beginObservations} from '../public/study-observations.js';
import {questionFor} from '../public/study.js';
import {boards,gradeBoard} from '../public/workshop.js';

function memoryStorage(){const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};}
test('fifteen unique Mandarin items have examples containing the taught word, pinyin and explanations',()=>{
  assert.equal(new Set(words.map(w=>w.id)).size,15);
  assert.equal(new Set(words.map(w=>w.meaning)).size,15);
  for(const word of words){
    assert.match(word.text,/\p{Script=Han}/u);
    assert.ok(word.sentence.includes(word.text));
    for(const key of ['pinyin','meaning','reading','translation','note'])assert.ok(word[key]);
    for(const skill of ['shape','meaning','sound']){
      const q=questionFor(word,skill);
      assert.equal(new Set(q.choices).size,3);assert.ok(q.choices.includes(q.answer));
      if(skill==='sound'){assert.equal(q.text,'');assert.equal(q.audio,word.text);}
    }
  }
});
test('review is skill-specific, seeded skills leave misses due, correct recalls space out',()=>{
  const state=readState(memoryStorage()),word=units[0].items[0],now=1234;
  recordAnswer(state,word.id,'meaning',true,now);
  recordAnswer(state,word.id,'shape',false,now);
  introduceSkills(state,[word],now);
  assert.deepEqual(reviewQueue(state,now).map(q=>q.skill),['shape']);
  recordAnswer(state,word.id,'shape',true,now+1);
  assert.equal(reviewQueue(state,now+1).length,0);
  recordAnswer(state,word.id,'meaning',true,now+86400000);
  assert.equal(state.review[word.id+'/meaning'].due,now+4*86400000);
  assert.deepEqual(reviewQueue(state,now+86400000).map(q=>q.skill),['sound']);
});
test('retried storage edits keep earlier completions',()=>{
  const db=memoryStorage();db.setItem(storageKey,'{');
  updateState(s=>s.lessons.greetings={completedAt:1},db);
  updateState(s=>s.lessons.canteen={completedAt:2},db);
  assert.deepEqual(Object.keys(readState(db).lessons),['greetings','canteen']);
});
test('exam practice has two six-item sections with unique stimuli, one right answer and feedback',()=>{
  for(const pack of Object.values(sections)){
    assert.equal(new Set(pack.map(q=>q[0])).size,6);
    for(const q of pack){assert.equal(new Set(q.slice(2,5)).size,3);assert.ok(q[5]);}
  }
});
test('Workshop scoring requires complete correctly ordered slots and applies hint cost',()=>{
  for(const b of boards){
    assert.equal(gradeBoard(b,b.parts,false),2);
    assert.equal(gradeBoard(b,b.parts,true),1);
    assert.equal(gradeBoard(b,b.spares,false),0);
    assert.equal(gradeBoard(b,[],false),0);
  }
  assert.deepEqual(shuffle(['a','b','c'],()=>0),['b','c','a']);
});
test('analytics sticks to initial owner and first try even across retries, finish and navigation cleanup',async()=>{
  let user='A', delivered;
  const requests=[];
  const evidence=beginObservations({active:true,request:async(path,body)=>{
    requests.push([path,body]);if(path==='snapshot')return {code:user};
    if(body.ownerCode!==user)throw Error('owner changed');
    delivered=body;
  }});
  evidence.record('greetings.0','shape',false);evidence.record('greetings.0','shape',true);
  evidence.record('unsafe item','shape',true);evidence.record('greetings.0','unverified',true);
  user='B';
  await Promise.all([evidence.flush(),evidence.flush()]);
  assert.equal(delivered,undefined);
  assert.deepEqual(requests,[['snapshot',{}],['observe',{ownerCode:'A',events:[{item:'greetings.0',skill:'shape',correct:false}]}]]);
});
test('guest or expired sessions cannot enqueue answers for whoever signs in next',async()=>{
  let requests=0;
  for(const active of [false,true]){
    const evidence=beginObservations({active,request:async()=>{requests++;throw Error('signed out');}});
    evidence.record('test','sound',true);await evidence.flush();
  }
  assert.equal(requests,1);
});
