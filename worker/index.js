const classroomActions = new Set(['snapshot','setRole','create','join','leave','observe','report']);
const actions = new Set(['snapshot','profile','sync','invite','accept','remove','challenge','room','ready','answer','encounter','collection','reviewDue','practiceAnswer','preferences']);
function reply(data,status=200,cookies=[]) {
  const headers=new Headers({'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  cookies.forEach(value=>headers.append('set-cookie',value));
  return new Response(JSON.stringify(data),{status,headers});
}
function sessionCookies(session, secure) {
  const flags='; Path=/api; HttpOnly; SameSite=Strict'+(secure?'; Secure':'');
  return [
    'ct_access='+(session?.access_token||'')+'; Max-Age='+(session ? Number(session.expires_in)||3600 : 0)+flags,
    'ct_refresh='+(session?.refresh_token||'')+'; Max-Age='+(session ? 2592000 : 0)+flags
  ];
}
async function bodyOf(request){
  const reader=request.body?.getReader();
  if (!reader || Number(request.headers.get('content-length'))>32768) throw Error('Size');
  let bytes=0, content='';
  const decoder=new TextDecoder();
  while(true){
    const {done,value}=await reader.read();if(done)break;
    bytes+=value.length;if(bytes>32768){await reader.cancel();throw Error('Size');}
    content+=decoder.decode(value,{stream:true});
  }
  const data=JSON.parse(content+decoder.decode());
  if (!data || Array.isArray(data) || typeof data!=='object')throw Error('Invalid object');
  return data;
}
async function api(request,env,url) {
  const path=url.pathname.slice(5);
  const configured=Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
  const resource=/^resources\/(campus|components)$/.exec(path)?.[1];
  if(resource && request.method==='GET'){
    if(configured){
      try{
        const endpoint=new URL('/rest/v1/ct_resources',env.SUPABASE_URL);
        endpoint.search=new URLSearchParams({name:'eq.'+resource,select:'content'});
        const response=await fetch(endpoint,{headers:{apikey:env.SUPABASE_ANON_KEY}});
        if(response.ok){
          const [row]=await response.json();
          if(row)return Response.json(row.content,{headers:{'cache-control':'public, max-age=3600','x-catalog-source':'database'}});
        }
      }catch{}
    }
    return env.ASSETS.fetch(new Request(new URL('/resources/'+resource+'.json',url)));
  }
  const level=/^hsk\/([1-7])$/.exec(path)?.[1];
  if(level && request.method==='GET'){
    if(configured){
      try {
        const endpoint=new URL('/rest/v1/ct_hsk_packs',env.SUPABASE_URL);
        endpoint.search=new URLSearchParams({level:'eq.'+level,select:'pack,words,sentences',order:'pack.asc'});
        const upstream=await fetch(endpoint,{headers:{apikey:env.SUPABASE_ANON_KEY}});
        if(upstream.ok){
          const packs=await upstream.json();
          if(packs.length && packs.every((p,i)=>p.pack===i && p.words.length) && packs[0].sentences.length){
            return Response.json({words:packs.flatMap(p=>p.words),sentences:packs[0].sentences},
              {headers:{'cache-control':'public, max-age=3600','x-catalog-source':'database'}});
          }
        }
      } catch { /* Use the published snapshot when the catalog is unavailable. */ }
    }
    return env.ASSETS.fetch(new Request(new URL('/hsk/'+level+'.json',url)));
  }
  if(path==='status' && request.method==='GET')return reply({configured});
  if(request.method!=='POST')return reply({error:'Use POST.'},405);
  if(request.headers.get('origin')!==url.origin || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return reply({error:'Unsupported request.'},403);
  let data;
  try {data=await bodyOf(request);}catch{return reply({error:'Invalid request body.'},400);}
  if (!configured)return reply({error:'Cloud accounts are not configured.'},503);
  const remote=async(path,body,access)=>{
    const headers={apikey:env.SUPABASE_ANON_KEY,'content-type':'application/json'};
    if(access)headers.authorization='Bearer '+access;
    const result=await fetch(new URL(path,env.SUPABASE_URL),{method:'POST',headers,body:JSON.stringify(body)});
    return {ok:result.ok,status:result.status,data:await result.json().catch(()=>({}))};
  };
  const cookies=Object.fromEntries((request.headers.get('cookie')||'').split(';').map(c=>c.trim().split(/=(.*)/s).slice(0,2)));
  const secure=url.protocol==='https:';
  if(path==='logout'){
    if(cookies.ct_access)await remote('/auth/v1/logout?scope=local',{},cookies.ct_access).catch(()=>{});
    return reply({signedOut:true},200,sessionCookies(null,secure));
  }
  if(path==='login'||path==='signup'){
    if(typeof data.email!=='string'||data.email.length>320||typeof data.password!=='string'||!data.password||data.password.length>256)return reply({error:'Enter your email and password.'},400);
    const auth=await remote(path==='login'?'/auth/v1/token?grant_type=password':'/auth/v1/signup',{email:data.email.trim(),password:data.password});
    if(!auth.ok)return reply({error:auth.status===429?'Too many attempts. Try again later.': 'Check your email, password and confirmation status.'},auth.status===429?429:400);
    return auth.data.access_token?reply({signedIn:true},200,sessionCookies(auth.data,secure)):reply({confirmation:true});
  }
  const classroom = path.startsWith('classroom/');
  const action = classroom ? path.slice('classroom/'.length) : path;
  if(!(classroom ? classroomActions : actions).has(action))return reply({error:'Unknown request.'},404);
  const endpoint = classroom ? 'ct_classroom_action' : 'ct_action';
  const rpc=token=>remote('/rest/v1/rpc/'+endpoint,{action,payload:data},token);
  let result=cookies.ct_access?await rpc(cookies.ct_access):{status:401};
  let next=[];
  if(result.status===401&&cookies.ct_refresh){
    const auth=await remote('/auth/v1/token?grant_type=refresh_token',{refresh_token:cookies.ct_refresh});
    if(auth.ok&&auth.data.access_token){next=sessionCookies(auth.data,secure);result=await rpc(auth.data.access_token);}
  }
  if(result.ok)return reply(result.data,200,next);
  if(result.status===401)return reply({error:'Sign in to continue.'},401);
  if(result.data?.code==='P0001')return reply({error:result.data.message},400,next);
  return reply({error:'The account service is temporarily unavailable.'},503,next);
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 try{return await api(request,env,url);}catch{return reply({error:'The account service is temporarily unavailable.'},503);}
}};
