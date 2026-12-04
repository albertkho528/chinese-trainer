import {loadResource,selectedLevel,rememberLevel,levelLabel} from './resources.js';
import {applyCampus} from './curriculum.js';
import {mountCatalog,loadLevel,nextLesson,band} from './hsk-practice.js';
import {mountClassroom} from './classroom.js';
import {icon} from './icons.js';
import {getCompletedLessons,applyCompletedLessons,mountStudy} from './study.js';
import {mountWorkshop,catalogBoards} from './workshop.js';
import {mountTones,tonePool} from './tones.js';
import {mountAccount,mountLive,syncProgress} from './account.js';
import {setMuted,isMuted,stopAudio} from './audio.js';

const main=document.querySelector('main');
const navNames={exam:'Reading and listening',campus:'Campus foundations',home:'Overview',track:'HSK learning path',wordgame:'HSK arcade',learn:'Learning path',lesson:'Character lesson',review:'Word review',hsk:'HSK practice',arcade:'Arcade',workshop:'Hanzi Workshop',tones:'Tone Signal',live:'Play a friend',account:'Account',classroom:'Classroom'};
const syncOptions={getProgress:getCompletedLessons,applyProgress:applyCompletedLessons};
let dispose;
function go(view,params={}) {location.hash=view+(params.unitId?'/'+encodeURIComponent(params.unitId):'')}
function heading(title,subtitle){return '<header class="intro"><h1>'+title+'</h1><p>'+subtitle+'</p></header>'}
function games(level){
  const name=levelLabel(level)+' · '+band(level);
  const games=[['workshop','Hanzi Workshop','Build characters from their components.'],['tones','Tone Signal','Listen for a tone and draw its contour.']];
  return '<div class="games">'+games.map(([key,title,help])=>'<a class="game" href="#'+key+'/'+level+'"><img src="/art/'+key+'.svg" alt=""><div><small>'+name+'</small><h3>'+title+'</h3><p>'+help+'</p></div>'+icon('next')+'</a>').join('')+
    '<a class="game" href="#wordgame/'+level+'"><span class="hsk-icon" lang="zh-CN">词</span><div><small>'+name+'</small><h3>Vocabulary &amp; sentences</h3><p>Match readings and meanings, or rebuild a sentence.</p></div>'+icon('next')+'</a></div>';
}
function duelLink(level){return '<a class="duel" href="#live/'+level+'"><i>'+icon('live')+'</i><div><h3>Live friend duel</h3><p>'+levelLabel(level)+' · Race a friend on six shared vocabulary questions.</p></div>'+icon('arrow')+'</a>'}
function arcade(level){
  main.innerHTML=heading('Arcade','Choose your HSK level for solo games and friend duels.')+
    '<label class="st-kicker">Game level <select id="arcade-level">'+Array.from({length:7},(_,i)=>'<option value="'+(i+1)+'">'+levelLabel(i+1)+' · '+band(i+1)+'</option>').join('')+'</select></label>'+
    duelLink(level)+'<div class="section-title"><h2>Solo games</h2></div>'+games(level);
  const select=main.querySelector('select');select.value=level;select.onchange=()=>{rememberLevel(+select.value,'game');location.hash='arcade/'+select.value};
}
function overview(){
  const level=selectedLevel();
  main.innerHTML=heading('Your study desk','Continue your Mandarin study or practise with a friend.')+
    '<section class="hero"><div class="hero-copy"><div class="eyebrow"><i></i> LEARNING PATH</div><h2 id="next-title">Continue your learning path</h2><p id="next-info">'+levelLabel(level)+'</p><a class="cta" id="next-unit" href="#learn">Open lesson '+icon('arrow')+'</a></div><img src="/art/campus.svg" alt="Illustrated Beijing campus and tiled rooftops"></section>'+
    '<div class="section-title"><h2>Study</h2></div><nav class="desk-tabs"><a class="st-quiet" href="#learn">Learning path</a><a class="st-quiet" href="#track/'+level+'/practice">HSK practice</a><a class="st-quiet" href="#review">Word review</a></nav>'+
    '<div class="section-title"><h2>Arcade</h2><a href="#arcade">All games '+icon('arrow')+'</a></div>'+games(selectedLevel('game'))+duelLink(selectedLevel('game'));
  const title=main.querySelector('#next-title'),link=main.querySelector('#next-unit'),info=main.querySelector('#next-info');
  loadLevel(level).then(data=>{
    const next=nextLesson(level,data);title.textContent=next.label.replace('Continue · ','');link.href=next.href;
    const count=Object.keys(getCompletedLessons()).filter(k=>k.startsWith('hsk.'+level+'.')&&!k.endsWith('.grammar')).length;
    info.textContent=count+' of '+Math.ceil(data.words.length/16)+' vocabulary lessons complete';
  }).catch(()=>{});
}
function asyncMount(load,mount){
  let active=true,cleanup;
  main.textContent='Loading practice…';
  load.then(data=>{if(active){main.replaceChildren();cleanup=mount(data)}}).catch(()=>{if(active)main.textContent='Practice could not load. Reopen this page to try again.'});
  return ()=>{active=false;cleanup?.()};
}
function closeNav(){
 document.body.classList.remove('open');document.querySelector('#scrim').hidden=true;document.querySelector('#menu').setAttribute('aria-expanded','false');
}
function render(){
 if(typeof dispose==='function')dispose();dispose=null;stopAudio();closeNav();
 let [view,...params]=location.hash.slice(1).split('/');const [unitId]=params;if(!Object.hasOwn(navNames,view))view='home';
 const group=({campus:'learn',exam:'learn',hsk:'learn',track:'learn',wordgame:'arcade',lesson:'learn',tones:'arcade',workshop:'arcade'})[view]||view;
 for(const a of document.querySelectorAll('[data-nav]')){if(a.dataset.nav===group)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
 document.querySelector('#location').textContent=navNames[view];document.title=navNames[view]+' · Chinese Trainer';
 main.replaceChildren();
 const options={...syncOptions,unitId,onNavigate:go,onHome:()=>go('home'),onProgress:()=>syncProgress(syncOptions).catch(()=>{})};
 const game=['arcade','wordgame','workshop','tones','live'].includes(view);
 const level=/^[1-7]$/.test(unitId)?Number(unitId):selectedLevel(game?'game':'study');
 if(['arcade','workshop','tones','live'].includes(view))rememberLevel(level,'game');
 if(view==='home')overview();
 else if(view==='arcade')arcade(level);
 else if(view==='learn'||view==='hsk'||view==='track'||view==='wordgame'){
   const parts=view==='hsk'?[level,'practice']:params.length?params:[level];
   dispose=mountCatalog(main,view==='wordgame'?view:'track',parts,options.onProgress);
 }
 else if(view==='account')dispose=mountAccount(main,options);
 else if(view==='classroom')dispose=mountClassroom(main,options);
 else if(view==='live')dispose=mountLive(main,{...options,level});
 else if(view==='workshop')dispose=asyncMount(Promise.all([loadLevel(level),loadResource('components')]),([data,map])=>
   mountWorkshop(main,{...options,boards:catalogBoards(data.words,map),levelLabel:levelLabel(level),onExit:()=>go('arcade')}));
 else if(view==='tones')dispose=asyncMount(loadLevel(level),data=>mountTones(main,{pool:tonePool(data.words),levelLabel:levelLabel(level),onExit:()=>go('arcade')}));
 else dispose=asyncMount(loadResource('campus').catch(()=>null),data=>{if(data)applyCampus(data);return mountStudy(main,view==='exam'?'hsk':view,options)});
 main.focus({preventScroll:true});window.scrollTo(0,0);
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const effects=document.querySelector('#effects');
function updateEffects(){effects.innerHTML=icon(isMuted()?'mute':'sound')+' Effects '+(isMuted()?'off':'on');effects.setAttribute('aria-pressed',String(!isMuted()))}
effects.onclick=()=>{setMuted(!isMuted());updateEffects()};updateEffects();
document.querySelector('#scrim').onclick=closeNav;document.querySelector('nav').onclick=closeNav;
document.querySelector('#menu').onclick=()=>{document.body.classList.add('open');document.querySelector('#scrim').hidden=false;document.querySelector('#menu').setAttribute('aria-expanded','true');document.querySelector('.brand').focus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNav()});
const reconnect=()=>syncProgress(syncOptions).then(()=>{
  const route=location.hash;
  if(!route||route==='#home')overview();
  else if(route==='#learn'||route==='#hsk'||/^#track\/[1-7](?:\/(?:practice|page-\d+))?$/.test(route))render();
}).catch(()=>{});
window.addEventListener('online',reconnect);window.addEventListener('hashchange',render);render();reconnect();
