import {updateState} from './study-state.js';
// One UUID identifies one presentation; replaying a pending request cannot increase counts.
const marker='ct.account.active.v1', prefix='ct.encounter.';
let running;
function owner(){try{return localStorage.getItem(marker)}catch{return null}}
export function sentenceWords(text){
  const chunks=(Array.isArray(text)?text:[text]).filter(Boolean);
  const terms=new Set();
  for(const chunk of chunks){
    if(/^\p{Script=Han}+$/u.test(chunk))terms.add(chunk);
    if(typeof Intl.Segmenter==='function'){
      for(const part of new Intl.Segmenter('zh',{granularity:'word'}).segment(chunk))
        if(part.isWordLike && /\p{Script=Han}/u.test(part.segment))terms.add(part.segment);
    }
  }
  return [...terms];
}
export function encounter(source,words){
  if(words?.length)enqueue('encounter',{source,words:[...new Set(words)].slice(0,64)});
}
export function saveReview(level,item,skill,correct,word){enqueue('practiceAnswer',{level,item,skill,correct,word})}
export async function cloudDue(level){
  if(!owner())return null;
  await flushCollection();
  const r=await fetch('/api/reviewDue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({level})});
  return r.ok?await r.json():null;
}
function enqueue(action,payload){
  const code=owner();if(!code||code==='yes')return;
  const event=crypto.randomUUID(),data={action,event,...payload,owner:code};
  try{localStorage.setItem(prefix+event,JSON.stringify(data));}catch{return;}
  void flushCollection();
}
export function flushCollection(){
  if(running)return running;
  running=drain().catch(()=>{}).finally(()=>{running=null});
  return running;
}
async function drain(){
  const code=owner();if(!code||code==='yes')return;
  while(owner()===code){
    const entries=Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>[k,JSON.parse(localStorage.getItem(k)||'null')]).filter(([,v])=>v?.owner===code);
    if(!entries.length)return;
    for(const [key,body] of entries){
      if(owner()!==code)return;
      const {action,...payload}=body;
      if(!['practiceAnswer','encounter'].includes(action)){localStorage.removeItem(key);continue;}
      const r=await fetch('/api/'+action,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
      if(!r.ok)return;
      if(action==='practiceAnswer' && owner()===code){
        updateState(state=>{const entry=state.review[payload.item+'/'+payload.skill];if(entry)entry.cloud=true;});
      }
      localStorage.removeItem(key);
    }
  }
}
if(typeof window!=='undefined')window.addEventListener('online',flushCollection);
