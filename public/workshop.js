import {encounter} from './collection.js';
import { beginObservations } from './study-observations.js';
import { speak, sfx } from './audio.js';
import { shuffle } from './study-state.js';

export const boards=[
  {glyph:'休',pinyin:'xiū',clue:'to rest',parts:['亻','木'],spares:['女','日'],hints:['person','tree'],layout:'across',note:'亻 appears on the left and 木 on the right.'},
  {glyph:'明',pinyin:'míng',clue:'bright',parts:['日','月'],spares:['口','目'],hints:['sun','moon'],layout:'across',note:'日 and 月 sit side by side in 明.'},
  {glyph:'好',pinyin:'hǎo',clue:'good',parts:['女','子'],spares:['亻','木'],hints:['woman','child'],layout:'across',note:'Look for 女 on the left and 子 on the right.'},
  {glyph:'男',pinyin:'nán',clue:'male',parts:['田','力'],spares:['日','门'],hints:['field','strength'],layout:'down',note:'田 sits above 力.'},
  {glyph:'林',pinyin:'lín',clue:'woods',parts:['木','木'],spares:['禾','本'],hints:['tree','tree'],layout:'across',note:'Two 木 components stand side by side.'},
  {glyph:'尖',pinyin:'jiān',clue:'pointed',parts:['小','大'],spares:['少','人'],hints:['small','large'],layout:'down',note:'小 fits directly above 大.'}
];
export function catalogBoards(words,components){
  const entries=words.filter(([glyph])=>[...glyph].length===1 && /^[⿰⿱]..$/u.test(components[glyph]||''));
  const parts=[...new Set(entries.flatMap(([glyph])=>[...components[glyph]].slice(1)))];
  return entries.map(([glyph,forms])=>{
    const [shape,a,b]=[...components[glyph]],across=shape==='⿰';
    return {glyph,pinyin:forms[0][0],clue:forms[0][1][0],parts:[a,b],layout:across?'across':'down',
      spares:shuffle(parts.filter(v=>v!==a&&v!==b)).slice(0,2),hints:[a,b],
      note:across?a+' goes on the left and '+b+' on the right.':a+' goes above '+b+'.'};
  });
}
const html=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function gradeBoard(board,selection,hinted){
  return selection.length===board.parts.length && board.parts.every((p,i)=>p===selection[i]) ? (hinted?1:2):0;
}
export function mountWorkshop(root,options={}){
  let observations=beginObservations();
  const pool=options.boards||boards;
  let deck=shuffle(pool).slice(0,5), i=0, score=0, round;
  function begin(){
    encounter('arcade',[deck[i].glyph]);
    round={tiles:shuffle([...deck[i].parts,...deck[i].spares]),picks:[null,null],active:0,hint:false,locked:false,message:''};
    draw();
  }
  function place(which,slot){
    if(!Number.isInteger(which)||which<0||which>=round.tiles.length||round.picks.includes(which)||round.locked)return;
    round.picks[slot]=which;round.active=1-slot;round.message='';sfx('tap');draw();
    root.querySelector(round.picks.every(n=>n!==null)?'[data-check]':'[data-tile]:not(:disabled)')?.focus({preventScroll:true});
  }
  function draw(){
    const b=deck[i],r=round,labels=b.layout==='down'?['Top','Bottom']:['Left','Right'];
    root.innerHTML='<section class="study-view wk-view"><header class="st-heading"><p class="st-kicker">Arcade · '+(options.levelLabel||'Basic')+'</p><h1>Hanzi Workshop</h1><p>Build the character from its components.</p></header><div class="wk-score"><span>Build '+(i+1)+' of '+deck.length+'</span><strong>'+score+' points</strong></div>'+
      '<article class="st-card wk-board"><p class="st-kicker">Build the character for</p><h2>'+html(b.clue)+'</h2>'+
      (r.locked?'<div class="wk-reveal"><strong lang="zh-CN">'+b.glyph+'</strong><span>'+html(b.pinyin)+'</span></div>':
      '<div class="wk-grid '+b.layout+'">'+r.picks.map((p,n)=>'<button class="wk-slot'+(r.active===n?' active':'')+'" data-slot="'+n+'" aria-label="'+labels[n]+' slot, '+(p===null?'empty':r.tiles[p])+'" aria-pressed="'+(r.active===n)+'"><small>'+labels[n]+'</small><strong lang="zh-CN">'+(p===null?'·':r.tiles[p])+'</strong></button>').join('')+'</div><p class="wk-instruction">Choose a tile for the '+labels[r.active].toLowerCase()+' slot.</p>'+
      '<div class="wk-tray">'+r.tiles.map((tile,n)=>'<button data-tile="'+n+'" aria-label="Place '+tile+'" '+(r.picks.includes(n)?' disabled':'draggable="true"')+' lang="zh-CN">'+tile+'</button>').join('')+'</div>')+
      '<div class="wk-notice" role="status">'+(r.locked?b.note:r.message||(r.hint?labels[0]+': '+b.hints[0]+' · '+labels[1]+': '+b.hints[1]:''))+'</div><div class="st-actions">'+
      (r.locked?'<button class="st-quiet" data-say>Hear '+b.glyph+'</button><button class="st-main" data-next>'+(i===deck.length-1?'See result':'Next build')+'</button>':
      '<button class="st-quiet" data-hint '+(r.hint?'disabled':'')+'>Use hint (−1 pt)</button><button class="st-main" data-check '+(r.picks.includes(null)?'disabled':'')+'>Check build</button>')+'</div></article></section>';
    root.querySelectorAll('[data-slot]').forEach(el=>{
      const n=Number(el.dataset.slot);
      el.onclick=()=>{r.active=n;r.picks[n]=null;r.message='';draw();root.querySelector('[data-tile]:not(:disabled)')?.focus({preventScroll:true});};
      el.ondragover=e=>e.preventDefault();
      el.ondrop=e=>{e.preventDefault();const raw=e.dataTransfer.getData('application/x-hanzi-tile');if(/^[0-3]$/.test(raw))place(Number(raw),n);};
    });
    root.querySelectorAll('[data-tile]').forEach(el=>{
      el.onclick=()=>place(Number(el.dataset.tile),r.active);
      el.ondragstart=e=>{e.dataTransfer.setData('application/x-hanzi-tile',el.dataset.tile);e.dataTransfer.effectAllowed='move';};
    });
    const hint=root.querySelector('[data-hint]');
    if(hint)hint.onclick=()=>{r.hint=true;r.message='';draw();};
    const check=root.querySelector('[data-check]');
    if(check)check.onclick=()=>{
      const points=gradeBoard(b,r.picks.map(n=>r.tiles[n]),r.hint);
      if(!r.hint) observations.record('workshop.u'+b.glyph.codePointAt(0).toString(16),'components',points>0);
      if(points){score+=points;r.locked=true;sfx('correct');}
      else{r.message='Try again. Select a slot to replace its tile.';sfx('incorrect');}
      draw();root.querySelector(r.locked?'[data-next]':'[data-slot]')?.focus({preventScroll:true});
    };
    const say=root.querySelector('[data-say]');
    if(say)say.onclick=async()=>{if(!await speak(b.glyph)&&root.contains(say))root.querySelector('.wk-notice').textContent='Pronunciation: '+html(b.pinyin)+'. Audio unavailable on this device.';};
    const next=root.querySelector('[data-next]');
    if(next)next.onclick=()=>++i<deck.length?begin():finish();
  }
  function finish(){
    void observations.flush();
    const exit=options.onExit||options.onHome;
    sfx('complete');options.onProgress?.({type:'workshop',score,total:2*deck.length});
    root.innerHTML='<section class="study-view"><header class="st-heading"><p class="st-kicker">Hanzi Workshop</p><h1>Workshop complete</h1></header><article class="st-card"><p class="st-kicker">Session score</p><strong class="st-result">'+score+'<small> / '+deck.length*2+'</small></strong><div class="st-example"><small>Characters built</small><strong lang="zh-CN">'+deck.map(b=>b.glyph).join(' · ')+'</strong></div><div class="st-actions"><button class="st-main" data-again>Play again</button>'+(exit?'<button class="st-quiet" data-home>Back to arcade</button>':'')+'</div></article></section>';
    root.querySelector('[data-again]').onclick=()=>{observations=beginObservations();deck=shuffle(pool).slice(0,5);i=0;score=0;begin();};
    if(exit)root.querySelector('[data-home]').onclick=exit;
  }
  begin();
  return ()=>{void observations.flush();};
}
