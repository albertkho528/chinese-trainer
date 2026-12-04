import {useStudyProfile} from './study-state.js';
import {flushCollection} from './collection.js';
import {levelLabel,selectedLevel,applyLevels} from './resources.js';
const SIGNED = 'ct.account.active.v1';
function stored(key){try{return localStorage.getItem(key);}catch{return null;}}
function save(key,value){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);}catch{/* Local storage can be disabled. */}}
let verifiedCode=null,session=Boolean(stored(SIGNED)), syncQueue=Promise.resolve();
async function api(path,data){
  const response=await fetch('/api/'+path,data===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'Please try again.'),{status:response.status});
  return result;
}
export function syncProgress(opts={}){
  syncQueue=syncQueue.catch(()=>{}).then(async()=>{
    if(!session||!opts.getProgress||!opts.applyProgress)return;
    if(!verifiedCode||verifiedCode!==stored(SIGNED)){
      const state=await api('snapshot',{});useStudyProfile(state.profile.code);verifiedCode=state.profile.code;save(SIGNED,verifiedCode);applyLevels(state.profile);
    }
    void flushCollection();
    const lessons=await opts.getProgress();
    const owner=stored(SIGNED),merged=await api('sync',{lessons,owner});if(owner===stored(SIGNED))await opts.applyProgress(merged);
  });
  return syncQueue;
}
function h(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;}
function btn(label,fn,secondary=false){
  const el=h('button',label,secondary?'ct-quiet':'ct-action');el.type='button';el.onclick=fn;return el;
}
function field(label,name,type='text',autocomplete='off'){
  const el=h('label',label);const inp=h('input');inp.name=name;inp.type=type;inp.required=true;inp.autocomplete=autocomplete;el.append(inp);return el;
}
function section(title,desc){
  const box=h('section',undefined,'ct-box');box.append(h('h2',title));if(desc)box.append(h('p',desc));return box;
}
function row(name,meta){const n=h('div',undefined,'ct-row'),info=h('div');info.append(h('strong',name));if(meta)info.append(h('small',meta));n.append(info);return n;}
function styles(){
  if(document.querySelector('[data-account-styles]'))return;
  const link=h('link');link.rel='stylesheet';link.href='/account.css';link.dataset.accountStyles='';document.head.append(link);
}
function mount(root,opts,live){
  styles();
  let alive=true, busy=false, signup=false, snapshot, room=null, pollTimer, clockTimer, serverOffset=0, lastRoomKey='';
  const wrapper=h('div',undefined,'ct-account'),header=h('header',undefined,'ct-heading'),status=h('p','','ct-status'),body=h('div',undefined,'ct-panels');
  header.append(h('span',live?'LIVE ARCADE':'YOUR PROFILE','ct-label'),h('h1',live?'Play a friend':'Account'),h('p',live?'Choose a friend and race on the same HSK vocabulary deck.':'Your study progress, profile, and friends.'));
  status.setAttribute('role','status');wrapper.append(header,status,body);root.replaceChildren(wrapper);
  let challengeLevel=opts.level||selectedLevel('game'),lobbyTimer;
  function message(text){if(alive)status.textContent=text;}
  async function task(work){
    if(busy||!alive)return;
    busy=true;wrapper.setAttribute('aria-busy','true');message('');
    try{await work();}catch(e){message(e instanceof TypeError?'Connection interrupted. Try again.':e.message);}
    finally{busy=false;wrapper.removeAttribute('aria-busy');}
  }
  function form(box,fields,label,submit){
    const f=h('form');const b=h('button',label,'ct-action');b.type='submit';f.append(...fields,b);
    f.onsubmit=e=>{e.preventDefault();task(()=>submit(Object.fromEntries(new FormData(f))));};box.append(f);
  }
  function stopRoom(){clearTimeout(pollTimer);clearInterval(clockTimer);room=null;lastRoomKey='';}
  function auth(configured){
    session=false;verifiedCode=null;useStudyProfile(null);save(SIGNED,null);body.replaceChildren();
    const summary=section('Device progress');const count=Object.keys(opts.getProgress?.()||{}).length;
    summary.append(h('strong',String(count),'ct-large'),h('p',count===1?'lesson completed':'lessons completed'));
    const box=section(configured?(signup?'Create an account':'Sign in'):'Cloud accounts',configured?'Use your email to sync lessons and play with friends.':'This installation currently saves learning progress on your device. The host can enable accounts and friend matches in its cloud settings.');
    if(configured){
      const pass=field('Password','password','password',signup?'new-password':'current-password');
      if(signup)pass.querySelector('input').minLength=8;
      form(box,[field('Email','email','email','email'),pass],signup?'Create account':'Sign in',async fields=>{
        const res=await api(signup?'signup':'login',fields);
        if(res.confirmation){signup=false;auth(true);message('Confirm your email, then sign in.');return;}
        await refresh();await syncProgress(opts);
      });
      box.append(btn(signup?'Use existing account':'Create account',()=>{signup=!signup;auth(true);},true));
    }
    body.append(box,summary);
  }
  async function refresh(){
    const data=await api('snapshot',{});if(!alive)return;
    snapshot=data;session=true;if(verifiedCode!==data.profile.code)useStudyProfile(data.profile.code);verifiedCode=data.profile.code;save(SIGNED,data.profile.code);applyLevels(data.profile);dashboard();
  }
  async function change(action,data,note){await api(action,data);await refresh();message(note);}
  function dashboard(){
    stopRoom();clearTimeout(lobbyTimer);body.replaceChildren();
    if(!live){
      const role={admin:'Administrator',teacher:'Teacher',student:'Student'}[snapshot.profile.role]||'Student';
      const prof=section(snapshot.profile.name==='Learner'?'Your profile':snapshot.profile.name);
      prof.append(h('strong','Account role · '+role,'ct-label'));
      if(role==='Administrator'){const manage=h('a','Manage classroom roles','ct-quiet');manage.href='#classroom';prof.append(manage);}
      prof.append(h('p','Your friend code'),h('code',snapshot.profile.code,'ct-code'));
      const name=field('Display name','name','text','nickname');name.querySelector('input').value=snapshot.profile.name;name.querySelector('input').maxLength=32;
      form(prof,[name],'Save name',p=>change('profile',p,'Name saved.'));
      prof.append(btn('Sign out',()=>task(async()=>{await api('logout',{});auth(true);message('Signed out.');}),true));
      const progress=section('Device progress');progress.append(h('strong',String(Object.keys(opts.getProgress?.()||{}).length),'ct-large'),h('p','Completed lessons on this device'));
      const collection=section('Word collection','See how often you meet each word in lessons and games.');
      collection.append(btn('Open collection',()=>task(()=>showCollection(0,''))));
      body.append(prof,collection,progress);
    }
    const friends=section('Friends','Share your friend code to connect with a study partner.');
    if(live)friends.append(h('code',snapshot.profile.code,'ct-code'));
    form(friends,[field('Friend code','code')],'Invite',p=>change('invite',p,'Invitation sent.'));
    const tier=h('label','Duel level '),select=h('select');
    for(let n=1;n<=7;n++){const option=h('option',levelLabel(n));option.value=n;select.append(option);}
    select.value=challengeLevel;select.onchange=()=>{challengeLevel=+select.value};tier.append(select);friends.append(tier);
    for(const f of snapshot.friends){
      const r=row(f.name,f.accepted?'Connected':f.outgoing?'Invitation sent':'Incoming invitation');
      if(f.accepted)r.append(btn('Challenge',()=>task(async()=>{const s=await api('challenge',{code:f.code,level:challengeLevel});enter(s); })));
      else if(!f.outgoing)r.append(btn('Accept',()=>task(()=>change('accept',{code:f.code},'Friend added.'))));
      r.append(btn(f.accepted?'Remove':f.outgoing?'Cancel':'Decline',()=>task(()=>change('remove',{code:f.code},'Friend list updated.')),true));friends.append(r);
    }
    friends.append(btn('Refresh friends',()=>task(refresh),true));
    const rooms=section('Match rooms','Both players choose Ready. After a three-second countdown, you have one minute to match six words to their meanings and pinyin.');
    form(rooms,[field('Room code','code')],'Open room',async p=>enter(await api('room',p)));
    for(const g of snapshot.rooms){
      const r=row(g.opponent,'Room '+g.code+' · '+g.state);
      r.append(btn(g.state==='finished'?'View result':'Open match',()=>task(async()=>enter(await api('room',{code:g.code}))),true));rooms.append(r);
    }
    const board=section('Weekly leaderboard','Points from finished matches. The week begins Monday at 00:00 UTC.');
    for(const e of snapshot.board){const r=row(e.name,e.code===snapshot.profile.code?'You':null);r.prepend(h('b','#'+e.rank,'ct-rank'));r.append(h('span',e.points+' pts'));board.append(r);}
    body.append(friends,rooms,board);
    if(live)watchLobby(rooms);
  }
  function watchLobby(panel){
    clearTimeout(lobbyTimer);
    lobbyTimer=setTimeout(async()=>{
      if(!alive||room||!panel.isConnected)return;
      if(!document.hidden && !busy){
        try{
          const fresh=await api('snapshot',{});
          if(alive && !room && panel.isConnected){
            for(const match of fresh.rooms.filter(r=>r.state==='lobby'&&!snapshot.rooms.some(prior=>prior.code===r.code))){
              snapshot.rooms.push(match);
              const item=row('Duel invitation from '+match.opponent,'Room '+match.code);
              item.append(btn('Join duel',()=>task(async()=>enter(await api('room',{code:match.code})))));
              panel.prepend(item);
            }
          }
        }catch{}
      }
      if(alive && !room && panel.isConnected)watchLobby(panel);
    },4500);
  }
  async function showCollection(page,search){
    await flushCollection();
    const data=await api('collection',{page,search});
    if(!alive)return;
    const box=section('Word collection',data.total+' distinct '+(data.total===1?'word':'words')+(search?' matching your search.':' encountered.'));
    const filter=field('Search Hanzi, pinyin or meaning','search');
    filter.querySelector('input').required=false;filter.querySelector('input').value=search;
    form(box,[filter],'Search',v=>showCollection(0,v.search.trim()));
    if(!data.rows.length)box.append(h('p',search?'No matching words.':'Open a lesson or play an arcade round to start your collection.'));
    for(const w of data.rows){
      const record=row(w.word+' · '+(w.pinyin||''),[w.meaning,w.recall||'Seen'].filter(Boolean).join(' · '));
      record.append(h('small','Learning '+w.learning+' · Arcade '+w.arcade+(w.duels?' (including '+w.duels+' live)':'')));
      box.append(record);
    }
    if(page>0)box.append(btn('Previous page',()=>task(()=>showCollection(page-1,search)),true));
    if((page+1)*30<data.total)box.append(btn('Next page',()=>task(()=>showCollection(page+1,search)),true));
    box.append(btn('Back to account',dashboard,true));body.replaceChildren(box);
  }
  function schedule(){
    clearTimeout(pollTimer);
    if(!alive||!room||room.state==='finished'||document.hidden)return;
    pollTimer=setTimeout(poll,room.state==='lobby'?3000:1800);
  }
  async function poll(){
    if(!alive||!room||document.hidden)return;
    if(busy){schedule();return;}
    const code=room.code, seq=revision;
    try{
      const state=await api('room',{code});
      if(!alive||code!==room?.code||seq!==revision)return;
      applyRoom(state);
    } catch {if(alive && code===room?.code)message('Connection interrupted. Reconnecting…');}
    finally {schedule();}
  }
  let revision=0;
  function rememberRoom(code){
    if(!snapshot)return;
    const key='ct.room.'+snapshot.profile.code;
    try { if(code)sessionStorage.setItem(key,code); else sessionStorage.removeItem(key); }catch{}
  }
  async function resumeRoom(){
    if(!live||!snapshot||!alive)return;
    let code;try{code=sessionStorage.getItem('ct.room.'+snapshot.profile.code);}catch{}
    if(code&&snapshot.rooms.some(r=>r.code===code&&r.state!=='finished'))enter(await api('room',{code}));
  }
  function enter(data){
    if(!alive)return;
    rememberRoom(data.code);stopRoom();revision++;applyRoom(data);
    clockTimer=setInterval(tick,200);schedule();
  }
  function visibility(){if(document.hidden)clearTimeout(pollTimer);else if(room)poll();}
  document.addEventListener('visibilitychange',visibility);
  function tick(){
    if(!room||!alive)return;
    const node=body.querySelector('[data-timer]');if(!node)return;
    const ref=room.state==='countdown'?room.starts:room.state==='live'?room.ends:room.lobbyExpires;
    if(!ref)return;const sec=Math.max(0,Math.ceil((Date.parse(ref)-(Date.now()+serverOffset))/1000));
    node.textContent=(room.state==='countdown'?'Starts in ':room.state==='live'?'Time left ':'Lobby closes in ')+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  }
  function applyRoom(s){
    if(!alive)return;
    room=s;serverOffset=Date.parse(s.now)-Date.now();
    const key=[s.code,s.state,s.ready,s.opponentReady,s.score,s.opponentScore,s.index,s.opponentIndex].join('/');
    if(key===lastRoomKey){tick();return;}lastRoomKey=key;
    body.replaceChildren();const box=section(s.level?levelLabel(s.level)+' · Vocabulary duel':'Hanzi Showdown');box.classList.add('ct-arena');
    const top=h('div',undefined,'ct-roomtop');top.append(h('code','ROOM '+s.code,'ct-code'),h('span',s.state,'ct-state'));
    box.append(top);
    const scores=h('div',undefined,'ct-scoreboard');
    for(const [who,points,done] of [['You',s.score,s.index],[s.opponent,s.opponentScore,s.opponentIndex]]){
      const side=h('div');side.append(h('small',who),h('strong',String(points)),h('small',done+' / '+s.total+' answered'));scores.append(side);
    }
    box.append(scores);
    if(s.state!=='finished'){
      const timer=h('p','','ct-timer');timer.dataset.timer='';box.append(timer);
    }
    if(s.state==='lobby'){
      box.append(h('p',s.opponentReady?s.opponent+' is ready.':'Waiting for '+s.opponent+' to ready up.'));
      if(!s.ready)box.append(btn('Ready',()=>task(async()=>{revision++;applyRoom(await api('ready',{code:s.code}));schedule();})));
      else box.append(h('p','You are ready.'));
    }else if(s.state==='countdown'){box.append(h('h3','Get ready'),h('p','Both players start on the same board.'));}
    else if(s.state==='live' && s.question){
      const q=s.question;box.append(h('span','ROUND '+(s.index+1)+' / '+s.total,'ct-label'),h('h3',q.clue),h('p',q.pieces.join(' + '),'ct-pieces'));
      const grid=h('div',undefined,'ct-choices');
      for(const choice of q.options){const b=btn(choice,()=>task(async()=>{revision++;applyRoom(await api('answer',{code:s.code,index:s.index,choice}));schedule();}),true);b.lang='zh-CN';grid.append(b);}
      box.append(grid);
    }else if(s.state==='live')box.append(h('h3','Board complete'),h('p','Waiting for the other player or the final bell.'));
    else box.append(h('h3',!s.starts?'Room expired':s.score===s.opponentScore?'Match tied':s.score>s.opponentScore?'You won':'Match complete'),h('p',s.starts?'Final score · '+s.score+' to '+s.opponentScore:'Neither player will receive points for this room.'));
    box.append(btn('Back to lobby',()=>task(async()=>{revision++;rememberRoom(null);await refresh();}),true));body.append(box);tick();
  }
  task(async()=>{
    let config;
    try{config=await api('status');}catch{auth(false);message('Cloud connection unavailable.');return;}
    if(!alive)return;if(!config.configured){auth(false);return;}
    try{await refresh();await syncProgress(opts);await resumeRoom();}catch(e){if(e.status===401)auth(true);else throw e;}
  });
  return ()=>{alive=false;clearTimeout(lobbyTimer);stopRoom();document.removeEventListener('visibilitychange',visibility);};
}
export function mountAccount(root,options={}){return mount(root,options,false);}
export function mountLive(root,options={}){return mount(root,options,true);}
