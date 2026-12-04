import {encounter,sentenceWords} from './collection.js';
import { units, words, sections } from './curriculum.js';
import { beginObservations } from './study-observations.js';
import { speak, sfx } from './audio.js';
import { readState, updateState, reviewQueue, recordAnswer, introduceSkills, shuffle, getStudyOverview } from './study-state.js';
export { getStudyOverview, getCompletedLessons, applyCompletedLessons } from './study-state.js';

const names = {shape:'Character recognition',meaning:'Word meaning',sound:'Listening'};
const soundIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 8q4 4 0 8m3-11q7 7 0 14"/></svg>';
const control = (label,key,secondary=false) => '<button type="button" class="st-'+(secondary?'quiet':'main')+'" data-action="'+key+'">'+label+'</button>';
const listen = (label='Play Mandarin') => control(soundIcon+label,'play',true)+'<p class="st-audio-status" role="status"></p>';
const heading = (over,title,detail='') => '<header class="st-heading"><p class="st-kicker">'+over+'</p><h1>'+title+'</h1>'+(detail?'<p>'+detail+'</p>':'')+'</header>';
const progress = (i,len) => '<div class="st-progress"><span>Step '+i+' of '+len+'</span><progress value="'+i+'" max="'+len+'" aria-label="Session progress"></progress></div>';
function bind(root,key,fn) { root.querySelector('[data-action="'+key+'"]')?.addEventListener('click',fn); }
function audio(root,text,onPlayed) {
  bind(root,'play',async event=>{
    const button=event.currentTarget;
    let played=false;
    try { played=await speak(text); } catch { /* Device has no playback. */ }
    if(!root.contains(button))return;
    if(played)onPlayed?.();
    root.querySelector('.st-audio-status').textContent=played?'':'Audio unavailable. Check the device volume, or return to the course and choose a reading drill.';
  });
}
export function questionFor(word,skill) {
  const field=skill==='shape'?'text':'meaning';
  return {
    word,skill,category:names[skill],prompt:skill==='shape'?'Which word means…':skill==='meaning'?'What does this word mean?':'Listen and choose the meaning.',
    text:skill==='shape'?word.meaning:skill==='meaning'?word.text:'', audio:skill==='sound'?word.text:'',
    answer:word[field],choices:shuffle([word[field], ...shuffle(words.filter(w=>w.id!==word.id)).slice(0,2).map(w=>w[field])]),
    why:word.text+' · '+word.pinyin+' · '+word.meaning
  };
}
export function mountStudy(root, mode='learn', options={}) {
  let observations;
  function startEvidence(){void observations?.flush();observations=beginObservations();}
  const show = html => {root.innerHTML='<section class="study-view">'+html+'</section>';};
  const nav = (view,params={}) => options.onNavigate ? options.onNavigate(view,params) : mountStudy(root,view,{...options,...params});
  function course() {
    const overview=getStudyOverview();
    show(heading('HSK 1 · Foundations','Campus foundations','Three short campus units introduce the words you’ll use to greet someone, order lunch, and find your way.')+
      '<div class="st-units">'+overview.units.map(u=>'<button class="st-unit" data-unit="'+u.id+'"><span class="st-index">0'+u.number+'</span><span><small>'+u.landmark+'</small><strong>'+u.title+'</strong><span>'+u.subtitle+'</span></span><b>'+(u.completed?'Revisit':'Open')+' →</b></button>').join('')+'</div>');
    root.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>nav('lesson',{unitId:b.dataset.unit}));
  }
  function lesson() {
    startEvidence();
    const unit=units.find(u=>u.id===options.unitId)||getStudyOverview().nextUnit;
    let i=0,pinyin=true,lastCard=-1;
    function draw() {
      const w=unit.items[i];
      if(lastCard!==i){encounter('learning',[w.text]);lastCard=i;}
      show(heading('HSK 1 · '+unit.landmark,unit.title)+progress(i+1,unit.items.length)+
        '<article class="st-card"><div class="st-study-pair"><div class="st-flash"><strong lang="zh-CN">'+w.text+'</strong>'+(pinyin?'<span>'+w.pinyin+'</span>':'')+'</div><div class="st-definition"><p class="st-kicker">Meaning</p><h2>'+w.meaning+'</h2><p>'+w.note+'</p><div class="st-tools">'+listen('Hear the word')+control(pinyin?'Hide pinyin':'Show pinyin','pinyin',true)+'</div></div></div>'+
        '<div class="st-example"><small>In a sentence</small><strong lang="zh-CN">'+w.sentence+'</strong>'+(pinyin?'<span>'+w.reading+'</span>':'')+'<p>'+w.translation+'</p></div></article>'+
        '<div class="st-actions">'+control(i?'Previous word':'Course map','prev',true)+control(i===unit.items.length-1?'Start skills check':'Next word','next')+'</div>');
      audio(root,w.text);
      bind(root,'pinyin',()=>{pinyin=!pinyin;draw();root.querySelector('[data-action=pinyin]').focus();});
      bind(root,'prev',()=>{if(i===0)nav('learn');else{i--;draw();}});
      bind(root,'next',()=>{
        if(++i<unit.items.length){draw();return;}
        const skillPlan=['meaning','shape','meaning','sound','shape'];
        quiz(unit.title,unit.items.map((w,j)=>questionFor(w,skillPlan[j])),result=>{
          const passed=result.correct>=4;
          if(passed){
            updateState(state=>{state.lessons[unit.id]={completedAt:Date.now()};introduceSkills(state,unit.items);});
            options.onProgress?.({type:'lesson',unitId:unit.id,correct:result.correct});
          }
          recap(passed?'Unit complete':'A little more practice',result,passed?'Your review schedule is ready. Missed skills return first.':'Four correct answers complete this unit. Revisit the words and try the skills check again.',passed?'Back to course':'Revisit unit',passed?()=>nav('learn'):lesson);
        });
      });
    }
    draw();
  }
  function quiz(title,questions,complete) {
    let i=0,correct=0;
    const missed=[];
    function draw(){
      const q=questions[i];
      encounter('learning',q.word?[q.word.text]:sentenceWords(q.text||q.audio));
      show(heading(q.category,title)+progress(i+1,questions.length)+'<article class="st-card"><h2>'+q.prompt+'</h2>'+
        (q.text?'<p class="st-stimulus" lang="'+(q.skill==='shape'?'en':'zh-CN')+'">'+q.text+'</p>':'')+(q.audio?listen():'')+
        '<div class="st-choices">'+q.choices.map((v,j)=>'<button data-choice="'+j+'">'+v+'</button>').join('')+'</div><div class="st-feedback" role="status"></div></article>');
      const buttons=[...root.querySelectorAll('[data-choice]')];
      if(q.audio){
        buttons.forEach(b=>b.disabled=true);
        audio(root,q.audio,()=>{if(!root.querySelector('.st-feedback strong'))buttons.forEach(b=>b.disabled=false);});
      }
      buttons.forEach((b,j)=>b.onclick=()=>{
        if(b.disabled)return;
        const right=q.answer===q.choices[j];
        buttons.forEach((el,n)=>{el.disabled=true;if(q.choices[n]===q.answer)el.classList.add('st-right');});
        if(right)correct++;else{b.classList.add('st-wrong');missed.push(q.why);}
        observations?.record(q.word?.id||q.id,q.skill,right);
        if(q.word)updateState(s=>recordAnswer(s,q.word.id,q.skill,right));
        sfx(right?'correct':'incorrect');
        root.querySelector('.st-feedback').innerHTML='<strong>'+(right?'Correct':'Answer: '+q.answer)+'</strong><p>'+q.why+'</p>'+control(i===questions.length-1?'View result':'Continue','continue');
        bind(root,'continue',()=>++i<questions.length?draw():complete({correct,total:questions.length,missed}));
        root.querySelector('[data-action=continue]').focus({preventScroll:true});
      });
    }
    draw();
  }
  function recap(title,result,note,label,callback) {
    void observations?.flush();
    sfx('complete');
    show(heading('Session complete',title)+'<article class="st-card"><strong class="st-result">'+result.correct+'<small> / '+result.total+'</small></strong><p>Correct on first attempt</p><p>'+note+'</p>'+
      (result.missed.length?'<div class="st-example"><small>Worth another look</small>'+result.missed.map(s=>'<p>'+s+'</p>').join('')+'</div>':'')+'</article><div class="st-actions">'+control(label,'return')+'</div>');
    bind(root,'return',callback);
  }
  function review(){
    const queue=reviewQueue().slice(0,10);
    show(heading('Spaced review','Review your words')+'<article class="st-card"><p class="st-kicker">Due this session</p><strong class="st-result">'+queue.length+'</strong><h2>'+(queue.length?'Skills to practice':'You’re all caught up')+'</h2><p>'+(queue.length?'Recall the words you’ve studied. Each skill has its own review schedule.':'Complete a lesson to schedule its words. Your first successful recall returns tomorrow.')+'</p>'+control(queue.length?'Start review':'Browse lessons','start')+'</article>');
    root.querySelector('.study-view').insertAdjacentHTML('beforeend','<a class="duel" href="#track/1"><div><h3>HSK level review</h3><p>Choose your level to revisit due vocabulary and sentence patterns.</p></div></a>');
    bind(root,'start',()=>queue.length?(startEvidence(),quiz('Word review',queue.map(q=>questionFor(q.word,q.skill)),result=>{
      options.onProgress?.({type:'review'});recap('Review complete',result,'Your next review dates have been updated.','Back to review',review);
    })):nav('learn'));
  }
  function hsk(){
    const state=readState();
    show(heading('HSK 3.0 · Level 1','Exam practice','Original starter drills for selected reading and listening skills. Scores reflect this practice set only.')+
      '<div class="st-units">'+Object.keys(sections).map((s,i)=>'<button class="st-unit" data-section="'+s+'"><span class="st-index">0'+(i+1)+'</span><span><small>6 questions · Untimed</small><strong>'+(i?'Listening':'Reading')+'</strong><span>'+(state.exams[s]?'Latest score: '+Number(state.exams[s].correct)+'/6':i?'Recognize words from audio.':'Read a sentence and identify the details.')+'</span></span><b>Start →</b></button>').join('')+'</div>');
    root.querySelector('.study-view').insertAdjacentHTML('beforeend','<a class="st-quiet" href="#track/1/practice">Back to HSK practice</a>');
    root.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>{
      const s=b.dataset.section;
      startEvidence();
      quiz('Section practice',shuffle(sections[s]).map(([stim,prompt,answer,a,b,why])=>({id:'hsk3.1.'+s+'.'+sections[s].findIndex(q=>q[0]===stim),skill:s,category:'HSK 1 · '+s,prompt,answer,text:s==='reading'?stim:'',audio:s==='listening'?stim:'',choices:shuffle([answer,a,b]),why})),result=>{
        updateState(st=>{st.exams[s]={correct:result.correct,total:result.total,at:Date.now(),pack:'hsk3.0-level1-pilot1'};});
        options.onProgress?.({type:'hsk',section:s});recap('Section complete',result,'Your latest section score is saved on this device.','Choose a section',hsk);
      });
    });
  }
  if(mode==='lesson')lesson();
  else if(mode==='review')review();
  else if(mode==='hsk')hsk();
  else course();
  return ()=>{void observations?.flush();};
}
