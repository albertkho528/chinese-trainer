// Each batch is bound to the account that opened the practice session.
const skills = new Set(['shape','meaning','sound','reading','listening','components','tones','pinyin','fromPinyin','order']);
function signedIn() {
  try { return Boolean(globalThis.localStorage?.getItem('ct.account.active.v1')); } catch { return false; }
}
async function post(path,body){
  const response=await fetch('/api/classroom/'+path,{
    method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  if(!response.ok) throw Error('Classroom observations unavailable');
  return response.json();
}
export function beginObservations({active=signedIn(),request=post}={}){
  // Capture identity at session start. The backend checks it again on submit.
  const owner=active?request('snapshot',{}).then(result=>typeof result.code==='string'?result.code:null).catch(()=>null):null;
  const events=new Map();
  let closed=false;
  return {
    record(item,skill,correct){
      if(!owner||closed||events.size>=30||typeof correct!=='boolean'||typeof item!=='string'||!/^[a-zA-Z0-9._:-]{1,100}$/.test(item)||!skills.has(skill))return;
      const key=item+'/'+skill;
      if(!events.has(key)) events.set(key,{item,skill,correct});
    },
    async flush(){
      if(closed || !owner) return;
      closed=true;
      if(!events.size) return;
      const ownerCode=await owner;
      if(!ownerCode) return;
      try { await request('observe',{ownerCode,events:[...events.values()]}); }
      catch { /* A signed-out account or lost network must not block learning. */ }
    }
  };
}
