import { PGlite } from '@electric-sql/pglite';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// This isolated test adapter creates ephemeral accounts and delegates all game logic to PostgreSQL.
export async function localBackend({ownerEmail}={}){
  const db=new PGlite();
  await db.exec(`create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;`);
  await db.exec(await readFile(new URL('../supabase/001_chinese_trainer.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/002_classrooms.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/003_hsk_catalog.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/004_learning_activity.sql',import.meta.url),'utf8'));
  // Seed representative full packs in each tier; production uses every pack.
  for(let level=1;level<=7;level++){
    const data=JSON.parse(await readFile(new URL('../public/hsk/'+level+'.json',import.meta.url),'utf8'));
    await db.query('insert into public.ct_hsk_packs values ($1,0,$2,$3)',[level,JSON.stringify(data.words.slice(0,16)),JSON.stringify(data.sentences)]);
  }
  const users=new Map(), tokens=new Map(), refresh=new Map();
  const issue=user=>{
    const access_token=randomUUID(), refresh_token=randomUUID();tokens.set(access_token,user.id);refresh.set(refresh_token,user);
    return Response.json({access_token,refresh_token,expires_in:3600});
  };
  return {db, async handle(req) {
    const url=new URL(req.url),data=await req.json(),bearer=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
    const email=String(data.email||'').trim().toLowerCase();
    if(url.pathname==='/auth/v1/signup'){
      if(users.has(email)||!email||!data.password)return Response.json({error:'Invalid account'},{status:400});
      const salt=randomBytes(16);
      const user={id:randomUUID(),salt,hash:scryptSync(data.password,salt,32)};
      await db.query('insert into auth.users values($1,$2,now())',[user.id,email]);
      if(ownerEmail && email===ownerEmail)await db.query('insert into ct_private.classroom_owner(user_id,expected_email) values($1,$2)',[user.id,email]);
      users.set(email,user);return issue(user);
    }
    if(url.pathname==='/auth/v1/token'){
      if(url.searchParams.get('grant_type')==='refresh_token'){
        const u=refresh.get(data.refresh_token);return u?issue(u):Response.json({},{status:401});
      }
      const u=users.get(email);
      return u&&timingSafeEqual(u.hash,scryptSync(data.password,u.salt,32))?issue(u):Response.json({},{status:400});
    }
    if(url.pathname==='/auth/v1/logout'){tokens.delete(bearer);return Response.json({});}
    const id=tokens.get(bearer);
    if(!id)return Response.json({},{status:401});
    const rpc=new Map([['/rest/v1/rpc/ct_action','ct_action'],['/rest/v1/rpc/ct_classroom_action','ct_classroom_action']]).get(url.pathname);
    if(!rpc)return Response.json({},{status:404});
    try {
      const output=await db.transaction(async tx=>{
        await tx.exec('set local role authenticated');
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);
        return (await tx.query('select public.'+rpc+'($1,$2::jsonb) result',[data.action,JSON.stringify(data.payload)])).rows[0].result;
      });return Response.json(output);
    }catch(error){return Response.json({code:error.code,message:error.message},{status:400});}
  }};
}
