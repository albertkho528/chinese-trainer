const resources=new Map();
export function loadResource(name){
  if(!resources.has(name))resources.set(name,(async()=>{
    for(const path of ['/api/resources/'+name,'/resources/'+name+'.json']){
      try{const r=await fetch(path);if(r.ok)return await r.json()}catch{}
    }
    resources.delete(name);throw Error('Practice material is temporarily unavailable.');
  })());
  return resources.get(name);
}
export function selectedLevel(mode='study'){
  try{return Math.max(1,Math.min(7,Number(localStorage.getItem(mode==='game'?'ct.hsk.game':'ct.hsk.level'))||1))}catch{return 1}
}
export function rememberLevel(level,mode='study'){
  try{
    const key=mode==='game'?'ct.hsk.game':'ct.hsk.level';
    if(localStorage.getItem(key)===String(level))return;
    localStorage.setItem(key,String(level));
    const owner=localStorage.getItem('ct.account.active.v1');
    if(owner && owner!=='yes')void fetch('/api/preferences',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({mode,level,owner})}).catch(()=>{});
  }catch{}
}
export function applyLevels(profile){
  try{
    for(const [key,value] of [['ct.hsk.level',profile.studyLevel],['ct.hsk.game',profile.gameLevel]]){
      if(Number.isInteger(value)&&value>=1&&value<=7)localStorage.setItem(key,String(value));
    }
  }catch{}
}
export function levelLabel(n){return 'HSK '+(+n===7?'7–9':n)}
