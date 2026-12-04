import {encounter,sentenceWords,saveReview,cloudDue} from './collection.js';
import {selectedLevel,rememberLevel} from './resources.js';
import {shuffle, readState, updateState, recordAnswer} from './study-state.js';
import {beginObservations} from './study-observations.js';
import {sfx} from './audio.js';

export const packSize = 16;
export const labels = ['','HSK 1','HSK 2','HSK 3','HSK 4','HSK 5','HSK 6','HSK 7–9'];
export const band = n => n <= 2 ? 'Basic' : n <= 4 ? 'Intermediate' : 'Advanced';
const drills = {
  fromPinyin:['Pinyin → Hanzi','Choose the characters for this reading and meaning.'],
  pinyin:['Hanzi → Pinyin','Choose the reading for this meaning.'],
  meaning:['Hanzi → Meaning','Choose the meaning for this reading.'],
  order:['Sentence builder','Put the tiles in order to express the English sentence.']
};
const cache = new Map(), expires=new Map();
const bags = new Map();
export function loadLevel(level){
  if(!cache.has(level)||Date.now()>(expires.get(level)||0)){
    expires.set(level,Date.now()+300000);
    for(const key of bags.keys())if(key.startsWith(level+'.'))bags.delete(key);
    const request = async url => {
      const response = await fetch(url);
      if(!response.ok) throw Error('Catalog unavailable');
      const data = await response.json();
      if(!data.words?.length || !data.sentences?.length) throw Error('Empty level');
      return data;
    };
    cache.set(level,request('/api/hsk/'+level).catch(()=>request('/hsk/'+level+'.json')).catch(error=>{
      cache.delete(level);throw error;
    }));
  }
  return cache.get(level);
}
function nextRound(items,key,size){
  let bag=bags.get(key)||[];
  const result=bag.splice(0,size);
  if(result.length<size){
    const rest=shuffle(items.filter(item=>!result.includes(item)));
    result.push(...rest.splice(0,Math.min(size-result.length,rest.length)));
    // A new cycle starts with the unseen items. Refill only after using them.
    bag=rest;
  }
  bags.set(key,bag);
  return result;
}
const canon = text => text.normalize('NFC').toLowerCase().trim();
function glosses(forms){return new Set(forms.flatMap(([,gs])=>gs.flatMap(g=>g.split(';').map(canon))))}
export function reviewHistory(local,remoteDue){
  if(remoteDue===null)return local;
  // Earlier releases scheduled practice only on this device. Retain those items
  // until the learner answers them and the server acknowledges the new schedule.
  const review=Object.fromEntries(Object.entries(local).filter(([,entry])=>!entry?.cloud));
  for(const row of remoteDue)review[row.item+'/'+row.skill]=row;
  return review;
}
const wordId = text => 'word.'+[...text].map(c=>c.codePointAt(0).toString(16)).join('-');
export function wordQuestion(word,skill,words){
  const [hanzi,forms]=word, [reading,meanings]=forms[0], meaning=meanings[0];
  const readings=new Set(forms.map(([p])=>canon(p)));
  const equivalents=glosses(forms);
  const answer=skill==='fromPinyin'?hanzi:skill==='pinyin'?reading:meaning;
  const choices=[answer], seen=new Set([canon(answer)]);
  for(const [other,candidates] of shuffle(words)){
    if(other===hanzi)continue;
    const [p,gs]=candidates[0];
    if(skill==='fromPinyin' && candidates.some(([r])=>canon(r)===canon(reading)))continue;
    if(skill==='pinyin' && readings.has(canon(p)))continue;
    if(skill==='meaning' && gs[0].split(';').some(g=>equivalents.has(canon(g))))continue;
    const choice=skill==='fromPinyin'?other:skill==='pinyin'?p:gs[0];
    if(seen.has(canon(choice)))continue;
    choices.push(choice);seen.add(canon(choice));
    if(choices.length===4)break;
  }
  return {skill, id:wordId(hanzi),words:[hanzi],answer,
    prompt:skill==='fromPinyin'?reading:hanzi,context:skill==='meaning'?reading:meaning,
    choices:shuffle(choices),explanation:hanzi+' · '+reading+' · '+meaning};
}
export function orderQuestion(level,[id,prompt,solution,explanation,...alternatives]){
  const answers=[solution,...alternatives].map(s=>s.split('|').join(''));
  const tiles=shuffle(solution.split('|'));
  // Avoid revealing an accepted answer in the starting tray.
  if(answers.includes(tiles.join(''))){
    for(let i=1;i<tiles.length;i++){
      [tiles[0],tiles[i]]=[tiles[i],tiles[0]];
      if(!answers.includes(tiles.join('')))break;
      [tiles[0],tiles[i]]=[tiles[i],tiles[0]];
    }
  }
  return {skill:'order',words:sentenceWords(solution.split('|')),id:'order.'+level+'.'+id,prompt,answer:answers[0],answers,tiles,explanation};
}
function el(tag,text,style){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(style)node.className=style;
  return node;
}
function button(text,fn,style='st-quiet'){
  const node=el('button',text,style);node.type='button';node.onclick=fn;return node;
}
function link(text,href){
  const node=el('a',text,'st-quiet');node.href=href;return node;
}
export function nextLesson(level,data,done=readState().lessons){
  const packs=Math.ceil(data.words.length/packSize);
  for(let n=1;n<=packs;n++){
    if(!done['hsk.'+level+'.'+n])return {label:'Continue · '+labels[level]+' vocabulary lesson '+n,href:'#track/'+level+'/'+n};
    if(n===1&&!done['hsk.'+level+'.grammar'])return {label:'Continue · '+labels[level]+' sentence builder',href:'#track/'+level+'/grammar'};
  }
  return level<7?{label:'Start '+labels[level+1],href:'#track/'+(level+1)}:{label:'Practise the advanced level',href:'#track/7/practice'};
}
export function mountCatalog(root,route,params,onProgress){
  const arcade=route==='wordgame',level=Number(params[0])||selectedLevel();
  const frame=el('section',undefined,'study-view');root.replaceChildren(frame);
  if(!Number.isInteger(level)||level<1||level>7){frame.append(link('Choose an HSK level','#track/1'));return;}
  rememberLevel(level,arcade?'game':'study');
  let active=true, evidence;
  const routeBase='#'+(arcade?'wordgame':'track')+'/'+level;
  const heading=title=>{
    const header=el('header',undefined,'st-heading');
    header.append(el('p',labels[level]+' · '+band(level),'st-kicker'),el('h1',title));
    frame.replaceChildren(header);
  };
  heading(arcade?'HSK arcade':'HSK learning path');
  const loading=el('p','Loading this level…');loading.setAttribute('role','status');frame.append(loading);
  const finish=(key)=>{
    if(!key)return;
    updateState(s=>{s.lessons[key]={completedAt:Date.now()}});
    onProgress?.();
  };
  const selectionIsReplayable=()=>params[1]!=='review';
  function run(questions,title,lessonKey){
    evidence=beginObservations();
    let index=0,score=0;
    function draw(){
      heading(title);
      const q=questions[index],card=el('article',undefined,'st-card');
      encounter(arcade?'arcade':'learning',q.words);
      frame.append(el('p','Question '+(index+1)+' of '+questions.length,'st-kicker'),card);
      card.append(el('p',drills[q.skill][1]),el('h2',q.prompt));
      let graded=false;
      function grade(right){
        if(graded)return;graded=true;
        card.querySelectorAll('button').forEach(b=>b.disabled=true);
        updateState(state=>recordAnswer(state,q.id,q.skill,right));
        saveReview(level,q.id,q.skill,right,q.skill==='order'?null:q.words[0]);
        score+=Number(right);evidence.record(q.id,q.skill,right);sfx(right?'correct':'incorrect');
        const feedback=el('div',undefined,'st-feedback');feedback.setAttribute('role','status');
        feedback.append(el('strong',right?'Correct':'Answer · '+q.answer),el('p',q.explanation));
        const next=button(index+1===questions.length?'View result':'Continue',()=>{
          if(++index<questions.length){draw();return;}
          void evidence.flush();
          const passed=score>=Math.ceil(.8*questions.length);
          if(passed)finish(lessonKey);
          heading(lessonKey?(passed?'Lesson complete':'Keep practising'):'Round complete');
          const recap=el('article',undefined,'st-card');
          recap.append(el('h2',score+' / '+questions.length),el('p',lessonKey?'Score at least '+Math.ceil(.8*questions.length)+' of '+questions.length+' to complete this lesson.':'Correct on the first attempt.'));
          if(passed && lessonKey){
            const next=nextLesson(level,data);
            recap.append(link(next.label,next.href));
          }
          recap.append(link(arcade?'Choose a game':'Back to level',routeBase));
          if((arcade||!passed) && selectionIsReplayable())recap.append(button('Try again',()=>open(data)));
          frame.append(recap);
        },'st-main');
        feedback.append(next);card.append(feedback);next.focus();
      }
      if(q.skill!=='order'){
        card.append(el('p',q.context));
        const choices=el('div',undefined,'st-choices');card.append(choices);
        q.choices.forEach(v=>{
          const b=button(v,()=>{
            for(const option of choices.children)if(option.textContent===q.answer)option.classList.add('st-right');
            if(v!==q.answer)b.classList.add('st-wrong');
            grade(v===q.answer);
          },'');choices.append(b);
        });
        return;
      }
      const placed=[],line=el('div',undefined,'tile-line'),tray=el('div',undefined,'tile-line');
      const check=button('Check sentence',()=>grade(q.answers.includes(placed.map(i=>q.tiles[i]).join(''))),'st-main');
      line.setAttribute('aria-label','Your sentence');tray.setAttribute('aria-label','Available tiles');
      const tiles=()=>{
        line.replaceChildren();tray.replaceChildren();
        if(!placed.length)line.append(el('span','Your sentence'));
        const tile=(i,selected)=>button(q.tiles[i],()=>{
          if(selected)placed.splice(placed.indexOf(i),1);else placed.push(i);
          tiles();
          (selected?tray:line).querySelector('button:last-of-type')?.focus();
        });
        for(const i of placed)line.append(tile(i,true));
        q.tiles.forEach((_,i)=>{if(!placed.includes(i))tray.append(tile(i,false))});
        check.disabled=placed.length!==q.tiles.length;
      };
      tiles();card.append(line,tray,check);
    }
    draw();
  }
  let data;
  function open(loaded){
    data=loaded;
    const {words,sentences}=data;
    const selection=params[1];
    if(!arcade && selection==='mixed'){
      const kinds=shuffle(['pinyin','meaning','fromPinyin']);
      const questions=shuffle(words).slice(0,8).map((w,i)=>wordQuestion(w,kinds[i%3],words));
      questions.push(...shuffle(sentences).slice(0,2).map(s=>orderQuestion(level,s)));
      run(shuffle(questions),'HSK mixed practice');return;
    }
    if(arcade && Object.hasOwn(drills,selection)){
      const pool=selection==='order'?sentences:words;
      const picked=nextRound(pool,level+'.'+selection,Math.min(10,pool.length));
      run(picked.map(item=>selection==='order'?orderQuestion(level,item):wordQuestion(item,selection,words)),drills[selection][0]);return;
    }
    const due=[];
    if(!arcade){
      const state=readState(), now=Date.now();
      const review=reviewHistory(state.review,remoteDue);
      for(const word of words){
        const id=wordId(word[0]);
        for(const skill of ['pinyin','fromPinyin','meaning']){
          const entry=review[id+'/'+skill];
          if(entry && entry.due<=now)due.push({word,skill,due:entry.due});
        }
      }
      for(const sentence of sentences){
        const entry=review['order.'+level+'.'+sentence[0]+'/order'];
        if(entry && entry.due<=now)due.push({sentence,due:entry.due});
      }
    }
    if(!arcade && selection==='review' && due.length){
      const questions=due.sort((a,b)=>a.due-b.due).slice(0,10).map(item=>item.sentence?orderQuestion(level,item.sentence):wordQuestion(item.word,item.skill,words));
      run(questions,'Review this level');return;
    }
    if(!arcade && selection==='grammar'){
      const first=sentences[0],card=el('article',undefined,'st-card');
      heading('Sentence builder');encounter('learning',sentenceWords(first[2].split('|')));
      card.append(el('p','Worked example','st-kicker'),el('h2',first[2].split('|').join(' · ')),el('p',first[1]),el('p',first[3]),
        button('Practise word order',()=>run(shuffle(sentences).map(s=>orderQuestion(level,s)),'Sentence builder','hsk.'+level+'.grammar'),'st-main'));
      frame.append(card);return;
    }
    const packs=Math.ceil(words.length/packSize);
    if(!arcade && /^\d+$/.test(selection) && +selection>0 && +selection<=packs){
      const start=(+selection-1)*packSize, pack=words.slice(start,start+packSize), title='Vocabulary lesson '+selection;
      heading(title);encounter('learning',pack.map(w=>w[0]));
      const list=el('dl',undefined,'hsk-words st-card');
      for(const [word,forms] of pack){
        const term=el('dt',word);term.lang='zh-CN';
        list.append(term,el('dd',forms[0][0]+' · '+forms[0][1][0]));
      }
      const action=button('Start skills check',()=>{
        const kinds=shuffle(['fromPinyin','pinyin','meaning']);
        run(shuffle(pack).map((w,i)=>wordQuestion(w,kinds[i%3],words)),title,'hsk.'+level+'.'+selection);
      },'st-main');
      frame.append(el('p','Study the readings and meanings, then check recall in both directions.'),list,action);return;
    }
    heading(arcade?'Choose a game':'Learning desk');
    const practice=selection==='practice';
    if(!arcade){
      const tabs=el('nav',undefined,'desk-tabs');tabs.setAttribute('aria-label','Study mode');
      const pathTab=link('Learning path',routeBase),practiceTab=link('HSK practice',routeBase+'/practice');
      (practice?practiceTab:pathTab).setAttribute('aria-current','page');tabs.append(pathTab,practiceTab);frame.append(tabs);
    }
    const label=el('label','Practice level ','st-kicker'),select=el('select');
    labels.slice(1).forEach((name,i)=>{const option=el('option',name+' · '+band(i+1));option.value=i+1;select.append(option)});
    select.value=level;select.onchange=()=>{location.hash=(arcade?'wordgame':'track')+'/'+select.value+(practice?'/practice':'')};label.append(select);frame.append(label);
    const list=el('div',undefined,'st-units');
    const row=(title,detail,path,state)=>{
      const a=el('a',undefined,'hsk-row');a.href=routeBase+'/'+path;
      const copy=el('span');copy.append(el('strong',title),el('small',detail));a.append(copy,el('b',state||'Open'));list.append(a);
    };
    if(arcade){
      for(const [skill,[title,desc]] of Object.entries(drills))row(title,desc,skill,'Play');
    }else if(practice){
      row('Mixed HSK practice','Ten questions covering pinyin, meaning and sentence order.','mixed','Start');
      row('Sentence builder','Practise the sentence patterns at this level.','grammar','Start');
      if(due.length)row('Review missed and due items',due.length+' skills due.','review','Start');
      if(level===1)list.append(link('Reading and listening sections','#exam'));
    }else{
      const done=readState().lessons;
      const next=nextLesson(level,data);
      frame.append(link(next.label,next.href));
      if(level===1)list.append(link('Campus foundations · three guided units','#campus'));
      frame.append(el('p',words.length+' words · '+packs+' vocabulary lessons · '+sentences.length+' sentence patterns'));
      if(due.length)row('Review this level',due.length+' skills due for recall.','review','Start');
      row('Sentence builder','Study a worked example and arrange the tiles.','grammar',done['hsk.'+level+'.grammar']?'Completed':'Open');
      const completed=Array.from({length:packs},(_,i)=>done['hsk.'+level+'.'+(i+1)]);
      const nextIndex=completed.findIndex(value=>!value);
      const pages=Math.ceil(packs/12);
      const requested=/^page-(\d+)$/.exec(selection||'');
      const page=requested?Math.min(pages,Math.max(1,Number(requested[1]))):Math.floor(Math.max(0,nextIndex)/12)+1;
      frame.append(el('p',completed.filter(Boolean).length+' of '+packs+' vocabulary lessons complete.'));
      const pager=el('div',undefined,'st-actions');
      if(page>1)pager.append(link('Previous lessons',routeBase+'/page-'+(page-1)));
      pager.append(el('span','Page '+page+' of '+pages));
      if(page<pages)pager.append(link('More lessons',routeBase+'/page-'+(page+1)));
      const search=el('input');search.type='search';search.placeholder='Find a word in '+labels[level];search.setAttribute('aria-label',search.placeholder);
      const results=el('div',undefined,'st-units');
      search.oninput=()=>{
        results.replaceChildren();
        const term=canon(search.value);if(!term)return;
        let hits=0;
        for(let i=0;i<words.length&&hits<12;i++){
          const [w,forms]=words[i];
          if(![w,forms[0][0],...forms[0][1]].some(t=>canon(t).includes(term)))continue;
          const n=Math.floor(i/packSize)+1;
          results.append(link(w+' · '+forms[0][0]+' · Lesson '+n,routeBase+'/'+n));hits++;
        }
        if(!hits)results.append(el('p','No matching words at this level.'));
      };
      frame.append(search,results,pager);
      for(let i=(page-1)*12;i<Math.min(packs,page*12);i++){
        const sample=words.slice(i*packSize,i*packSize+3);
        row('Lesson '+(i+1)+' · '+sample.map(w=>w[0]).join(' · '),sample.slice(0,2).map(w=>w[1][0][1][0]).join(' / '),i+1,done['hsk.'+level+'.'+(i+1)]?'Completed':'Open');
      }
    }
    frame.append(list);if(arcade)frame.append(link('All arcade games','#arcade'));
  }
  let remoteDue=null;
  const needsReview=!arcade && (!params[1]||['practice','review'].includes(params[1])||params[1].startsWith('page-'));
  Promise.all([loadLevel(level),needsReview?cloudDue(level).catch(()=>null):null]).then(([result,review])=>{
    if(active){remoteDue=review;open(result)}
  }).catch(()=>{
    if(!active)return;loading.textContent='This level could not be loaded.';frame.append(button('Retry',()=>location.reload()));
  });
  return ()=>{active=false;void evidence?.flush()};
}
