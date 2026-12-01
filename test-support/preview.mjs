import http from 'node:http';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {extname,resolve,sep} from 'node:path';
import {localBackend} from './local-backend.mjs';
import worker from '../worker/index.js';

const fixture=await localBackend({ownerEmail:process.env.LOCAL_OWNER_EMAIL});
const port=Number(process.env.PORT || 4174);
const origin='http://127.0.0.1:'+port;
const root=fileURLToPath(new URL('../',import.meta.url));
const base=resolve(root,existsSync(resolve(root,'dist/index.html'))?'dist':'public');
const mime={'.js':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const ASSETS={async fetch(request){
  let path=decodeURIComponent(new URL(request.url).pathname);
  const file=resolve(base,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(base+sep))return new Response(null,{status:404});
  try {return new Response(await readFile(file),{headers:{'Content-Type':mime[extname(file)]||'application/octet-stream'}});}
  catch{return new Response(null,{status:404});}
}};
const server=http.createServer(async(req,res)=>{
 try{
   if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end();return;}
   const chunks=[];for await (const c of req)chunks.push(c);
   const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined});
   const result=await worker.fetch(request,{ASSETS,SUPABASE_URL:origin,SUPABASE_ANON_KEY:'local-test'});
   res.statusCode=result.status;
   for(const [k,v] of result.headers)if(k!=='set-cookie')res.setHeader(k,v);
   const set=result.headers.getSetCookie();if(set.length)res.setHeader('Set-Cookie',set);
   res.end(Buffer.from(await result.arrayBuffer()));
 }catch(e){res.writeHead(500);res.end('Local preview error');console.error(e.message);}
});
// Intercept this process's outbound Supabase calls. No remote service or real credential is used.
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,init)=>{
  const target=new URL(url);
  if(target.origin===origin && (target.pathname.startsWith('/auth/v1/') || target.pathname.startsWith('/rest/v1/')))return fixture.handle(new Request(target,init));
  return nativeFetch(url,init);
};
server.listen(port,'127.0.0.1',()=>console.log('Ephemeral two-player test server: '+origin));
