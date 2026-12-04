import {mountCatalog} from './hsk-practice.js';
import {mountClassroom} from './classroom.js';
import {icon} from './icons.js';
import {getStudyOverview,getCompletedLessons,applyCompletedLessons,mountStudy} from './study.js';
import {mountWorkshop} from './workshop.js';
import {mountTones} from './tones.js';
import {mountAccount,mountLive,syncProgress} from './account.js';
import {setMuted,isMuted,stopAudio} from './audio.js';

const main=document.querySelector('main');
const navNames={home:'Overview',track:'HSK learning path',wordgame:'HSK arcade',learn:'Learning path',lesson:'Character lesson',review:'Word review',hsk:'HSK practice',arcade:'Arcade',workshop:'Hanzi Workshop',tones:'Tone Signal',live:'Play a friend',account:'Account',classroom:'Classroom'};
const syncOptions={getProgress:getCompletedLessons,applyProgress:applyCompletedLessons};
let dispose;
function go(view,params={}) {location.hash=view+(params.unitId?'/'+encodeURIComponent(params.unitId):'')}
function heading(title,subtitle){return '<header class="intro"><h1>'+title+'</h1><p>'+subtitle+'</p></header>'}
function games(){return '<div class="games">'+[['workshop','Hanzi Workshop','Basic · Assemble the parts of a character.'],['tones','Tone Signal','Basic · Hear a syllable and trace its pitch.']].map(([id,title,blurb])=>'<a class="game" href="#'+id+'"><img src="/art/'+id+'.svg" alt=""/><div><h3>'+title+'</h3><p>'+blurb+'</p></div>'+icon('next')+'</a>').join('')+'<a class="game" href="#wordgame/1"><span class="hsk-icon" lang="zh-CN">词</span><div><h3>Vocabulary &amp; sentence games</h3><p>HSK 1–9 · Basic to advanced</p></div>'+icon('next')+'</a></div>'}
function duelLink(){return '<a class="duel" href="#live"><i>'+icon('live')+'</i><div><h3>Live friend duel</h3><p>Basic · Meet in a ready room and play the same character round together.</p></div>'+icon('arrow')+'</a>'}
function overview(){
  const {units,nextUnit,completedCount,totalUnits}=getStudyOverview();
  const current=nextUnit||units[0],done=getCompletedLessons(),url=u=>'#lesson/'+encodeURIComponent(u.id);
  main.innerHTML=heading('Your study desk','Practise Mandarin characters, listening and HSK skills.')+
  '<section class="hero"><div class="hero-copy"><div class="eyebrow"><i></i> HSK 1 FOUNDATIONS</div><h2>'+current.title+'</h2><p>'+current.subtitle+'</p><a class="cta" href="'+url(current)+'">'+(completedCount?'Continue learning':'Start lesson')+' '+icon('arrow')+'</a></div><img src="/art/campus.svg" alt="Illustrated Beijing campus and tiled rooftops"/></section>'+
  '<div class="section-title"><h2>Learning path</h2><a href="#learn">View course '+icon('arrow')+'</a></div><section class="course"><div class="course-head"><div class="book">'+icon('learn')+'</div><div><h3>HSK 1 Foundations</h3><p>Simplified Mandarin</p></div><div class="progress"><small>'+completedCount+' of '+totalUnits+' units complete</small><progress max="'+totalUnits+'" value="'+completedCount+'"></progress></div></div>'+
  units.map((u,i)=>'<a class="unit" href="'+url(u)+'"><span class="num '+(u.id===current.id?'current':'')+'">'+(done[u.id]?icon('check'):String(i+1).padStart(2,'0'))+'</span><div><b>'+u.title+'</b><small>'+u.subtitle+'</small></div><span class="state">'+(done[u.id]?'Completed':u.id===current.id?'Up next':'Practice')+'</span>'+icon('next')+'</a>').join('')+'</section>'+
  '<a class="duel" href="#track/1"><i>'+icon('learn')+'</i><div><h3>HSK vocabulary &amp; sentence path</h3><p>Choose a level and practise reading, meaning and word order.</p></div>'+icon('arrow')+'</a>'+
  '<div class="section-title"><h2>Arcade</h2><a href="#arcade">All games '+icon('arrow')+'</a></div>'+games()+duelLink();
}
function closeNav(){
 document.body.classList.remove('open');document.querySelector('#scrim').hidden=true;document.querySelector('#menu').setAttribute('aria-expanded','false');
}
function render(){
 if(typeof dispose==='function')dispose();dispose=null;stopAudio();closeNav();
 let [view,...params]=location.hash.slice(1).split('/');const [unitId]=params;if(!Object.hasOwn(navNames,view))view='home';
 const group=({track:'learn',wordgame:'arcade',lesson:'learn',tones:'arcade',workshop:'arcade'})[view]||view;
 for(const a of document.querySelectorAll('[data-nav]')){if(a.dataset.nav===group)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
 document.querySelector('#location').textContent=navNames[view];document.title=navNames[view]+' · Chinese Trainer';
 main.replaceChildren();
 const options={...syncOptions,unitId,onNavigate:go,onHome:()=>go('home'),onProgress:()=>syncProgress(syncOptions).catch(()=>{})};
 if(view==='home')overview();
 else if(view==='arcade')main.innerHTML=heading('Arcade','Play a friend live or practise a single skill on your own.')+duelLink()+'<div class="section-title"><h2>Solo games</h2></div>'+games();
 else if(view==='track'||view==='wordgame')dispose=mountCatalog(main,view,params,options.onProgress);
 else if(view==='account')dispose=mountAccount(main,options);
 else if(view==='classroom')dispose=mountClassroom(main,options);
 else if(view==='live')dispose=mountLive(main,options);
 else if(view==='workshop')dispose=mountWorkshop(main,{...options,onHome:()=>go('arcade'),onExit:()=>go('arcade')});
 else if(view==='tones')dispose=mountTones(main,{onExit:()=>go('arcade')});
 else dispose=mountStudy(main,view,options);
 main.focus({preventScroll:true});window.scrollTo(0,0);
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const effects=document.querySelector('#effects');
function updateEffects(){effects.innerHTML=icon(isMuted()?'mute':'sound')+' Effects '+(isMuted()?'off':'on');effects.setAttribute('aria-pressed',String(!isMuted()))}
effects.onclick=()=>{setMuted(!isMuted());updateEffects()};updateEffects();
document.querySelector('#scrim').onclick=closeNav;document.querySelector('nav').onclick=closeNav;
document.querySelector('#menu').onclick=()=>{document.body.classList.add('open');document.querySelector('#scrim').hidden=false;document.querySelector('#menu').setAttribute('aria-expanded','true');document.querySelector('.brand').focus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeNav()});
const reconnect=()=>syncProgress(syncOptions).then(()=>{if(!location.hash||location.hash==='#home')overview()}).catch(()=>{});
window.addEventListener('online',reconnect);window.addEventListener('hashchange',render);render();reconnect();
