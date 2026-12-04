import { units, words } from './curriculum.js';

export const storageKey = 'chinese-trainer.study.1';
export const skills = ['shape','meaning','sound'];
const day = 86400000;
const intervals = [1,3,7,14,30,60];
const empty = () => ({ lessons:{}, review:{}, exams:{} });
let memory = empty();
function scopedKey(storage){
  const code=storage?.getItem('ct.account.active.v1');
  return code && code!=='yes'?storageKey+'.'+code:storageKey;
}
export function useStudyProfile(code,storage=browserStorage()){
  memory=empty();
  if(!storage || !code)return;
  // Move the original single-device progress once. Later accounts use their own key.
  try{
    const key=storageKey+'.'+code, legacy=storage.getItem(storageKey);
    if(legacy && !storage.getItem(key) && !storage.getItem(storageKey+'.migrated')){
      storage.setItem(key,legacy);storage.setItem(storageKey+'.migrated','1');storage.removeItem(storageKey);
    }
  }catch{}
}
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }
function dictionary(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
export function readState(storage = browserStorage()) {
  if (!storage) return memory;
  try {
    const raw = JSON.parse(storage.getItem(scopedKey(storage))) || {};
    return {lessons:dictionary(raw.lessons),review:dictionary(raw.review),exams:dictionary(raw.exams)};
  } catch { return memory; }
}
export function updateState(change, storage = browserStorage()) {
  const state = readState(storage);
  change(state);
  memory = state;
  try { storage?.setItem(scopedKey(storage),JSON.stringify(state)); } catch { /* Memory remains usable in this session. */ }
  return state;
}
export function recordAnswer(state,id,skill,correct,now=Date.now()) {
  const key = id + '/' + skill;
  const previous = Number(state.review[key]?.streak) || 0;
  const streak = correct ? Math.min(Math.max(previous,0)+1,intervals.length) : 0;
  state.review[key] = {streak, due: now + (correct ? intervals[streak-1]*day : 0)};
}
export function introduceSkills(state,pack,now=Date.now()) {
  for(const word of pack) for(const skill of skills) {
    state.review[word.id+'/'+skill] ||= {streak:0,due:now+day};
  }
}
export function reviewQueue(state=readState(),now=Date.now()) {
  return Object.entries(state.review).map(([key,value]) => {
    const [id,skill]=key.split('/');
    return {word:words.find(w=>w.id===id),skill,due:value?.due};
  }).filter(q=>q.word && skills.includes(q.skill) && Number.isFinite(q.due) && q.due<=now).sort((a,b)=>a.due-b.due);
}
function isLessonId(id) {
  return units.some(u=>u.id===id) || /^hsk\.[1-7]\.(grammar|[1-9]\d{0,2})$/.test(id);
}
export function getCompletedLessons() {
  const state=readState();
  return Object.fromEntries(Object.keys(state.lessons).filter(isLessonId).map(id=>[id,true]));
}
export function applyCompletedLessons(remote) {
  updateState(state=>{
    for (const [id,done] of Object.entries(remote||{})) {
      if(done===true && id.startsWith('hsk.') && isLessonId(id)) state.lessons[id] ||= {synced:true};
    }
    for (const u of units) {
      if(remote?.[u.id]===true && !state.lessons[u.id]) {
        state.lessons[u.id]={synced:true};
        introduceSkills(state,u.items);
      }
    }
  });
}
export function getStudyOverview() {
  const state=readState();
  const rows=units.map((u,i)=>({...u,completed:!!state.lessons[u.id],number:i+1}));
  return {units:rows,nextUnit:rows.find(u=>!u.completed)||rows[0],dueCount:reviewQueue(state).length,completedCount:rows.filter(u=>u.completed).length,totalUnits:rows.length};
}
export function shuffle(items, random=Math.random) {
  const list=[...items];
  for(let i=list.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}
