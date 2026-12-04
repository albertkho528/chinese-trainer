import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {wordQuestion,orderQuestion} from '../public/hsk-practice.js';
import {getCompletedLessons,applyCompletedLessons} from '../public/study-state.js';
import worker from '../worker/index.js';

test('all HSK packs contain distinct words and solvable shuffled sentences', async()=>{
  const seen=new Set(),sizes=[506,750,953,972,1059,1123,5606];
  let total=0;
  for(const [index,size] of sizes.entries()){
    const level=index+1;
    const {words,sentences}=JSON.parse(await readFile(new URL('../public/hsk/'+level+'.json',import.meta.url)));
    assert.equal(words.length,size);
    for(const [word,forms] of words){
      assert.ok(!seen.has(word));seen.add(word);
      assert.ok(forms.every(([p,g])=>p && g.length && g.every(Boolean)));
    }
    total+=sentences.length;
    const ids=new Set();
    for(const entry of sentences){
      const q=orderQuestion(level,entry);
      assert.ok(!ids.has(q.id));ids.add(q.id);
      assert.ok(!q.answers.includes(q.tiles.join('')));
      for(const order of entry.slice(2).filter((_,i)=>i!==1)){
        assert.deepEqual(order.split('|').sort(),[...q.tiles].sort());
      }
    }
  }
  assert.equal(total,128);
});

test('questions disambiguate homophones, alternative readings and equivalent meanings',()=>{
  const target=['好',[['hǎo',['good; fine']],['hào',['to be fond of']]]];
  const pool=[target,['号',[['hào',['number']],['hǎo',['to wail']]]],['佳',[['jiā',['fine']]]],
    ['水',[['shuǐ',['water']]]],['茶',[['chá',['tea']]]],['书',[['shū',['book']]]],['家',[['jiā',['home']]]]];
  for(const skill of ['fromPinyin','pinyin','meaning']){
    const q=wordQuestion(target,skill,pool);
    assert.equal(new Set(q.choices).size,4);assert.ok(q.choices.includes(q.answer));assert.ok(q.context);
    assert.ok(!q.choices.includes({fromPinyin:'号',pinyin:'hào',meaning:'fine'}[skill]));
  }
});

test('HSK completions merge with existing campus completions',()=>{
  applyCompletedLessons({greetings:true,'hsk.7.351':true,'hsk.1.grammar':true,invalid:true});
  assert.deepEqual(getCompletedLessons(),{greetings:true,'hsk.7.351':true,'hsk.1.grammar':true});
});

test('public catalog route reads ordered database packs and falls back to the snapshot',async t=>{
  const pack={pack:0,words:[['学',[['xué',['learn']]]]],sentences:[['example']]};
  const mock=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).searchParams.get('level'),'eq.2');
    assert.equal(new URL(url).searchParams.get('order'),'pack.asc');
    return Response.json([pack]);
  });
  const request=new Request('https://test.local/api/hsk/2');
  const env={SUPABASE_URL:'https://db.test',SUPABASE_ANON_KEY:'public',ASSETS:{fetch:r=>new Response(new URL(r.url).pathname)}};
  const result=await worker.fetch(request,env);
  assert.equal(result.headers.get('x-catalog-source'),'database');
  assert.deepEqual(await result.json(),{words:pack.words,sentences:pack.sentences});
  mock.mock.mockImplementation(async()=>new Response(null,{status:503}));
  assert.equal(await (await worker.fetch(request,env)).text(),'/hsk/2.json');
});

test('every arcade tier has enough distinct component and tone targets, and the path advances',async()=>{
  const {catalogBoards}=await import('../public/workshop.js');
  const {tonePool,toneDeck}=await import('../public/tones.js');
  const {nextLesson}=await import('../public/hsk-practice.js');
  const components=JSON.parse(await readFile(new URL('../public/resources/components.json',import.meta.url)));
  for(let n=1;n<=7;n++){
    const data=JSON.parse(await readFile(new URL('../public/hsk/'+n+'.json',import.meta.url)));
    const boards=catalogBoards(data.words,components),tones=tonePool(data.words);
    assert.ok(boards.length>=100 && tones.length>=100);
    assert.ok(boards.every(b=>b.parts.length===2 && b.spares.length===2));
    assert.equal(new Set(toneDeck(tones).map(w=>w.tone)).size,4);
    const done={};
    assert.equal(nextLesson(n,data,done).href,'#track/'+n+'/1');
    done['hsk.'+n+'.1']=true;
    assert.equal(nextLesson(n,data,done).href,'#track/'+n+'/grammar');
    done['hsk.'+n+'.grammar']=true;
    assert.equal(nextLesson(n,data,done).href,'#track/'+n+'/2');
  }
});

test('cloud review keeps legacy due items and accepts successful recalls from another device',async()=>{
  const {reviewHistory}=await import('../public/hsk-practice.js');
  const local={'word.1/meaning':{due:1},'word.2/pinyin':{due:2,cloud:true}};
  const remote=[{item:'word.3',skill:'meaning',due:3}];
  assert.deepEqual(Object.keys(reviewHistory(local,remote)),['word.1/meaning','word.3/meaning']);
  assert.equal(reviewHistory(local,null),local);
});
