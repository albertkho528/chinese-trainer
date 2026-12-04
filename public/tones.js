import {encounter} from './collection.js';
import {playClip, speak, sfx, stopAudio} from './audio.js';
import {beginObservations} from './study-observations.js';

const labels = ['Level', 'Rising', 'Dipping', 'Falling'];
const curves = ['M2 8H26','M2 20L26 5','M2 8L13 21L26 6','M2 5L26 20'];
const readings = {ma:['mā','má','mǎ','mà'], shi:['shī','shí','shǐ','shì'], yi:['yī','yí','yǐ','yì']};
const tips = ['The pitch stays high and steady.','The pitch rises.','Hear the dip and rise in this isolated syllable.','The pitch falls sharply.'];

function shuffled(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i],items[j]] = [items[j],items[i]];
  }
  return items;
}
// Present all four tones at least once per session.
export function tonePool(words){
  return words.flatMap(([word,forms])=>{
    if([...word].length!==1 || new Set(forms.map(([p])=>p.toLowerCase())).size!==1)return [];
    const reading=forms[0][0].toLowerCase(),nfd=reading.normalize('NFD');
    const tone=['\u0304','\u0301','\u030c','\u0300'].findIndex(mark=>nfd.includes(mark))+1;
    if(!tone || reading.includes(' '))return [];
    return [{word,reading,tone,base:nfd.replace(/[\u0300\u0301\u0304\u030c]/g,'').normalize('NFC')}];
  });
}
export function toneDeck(pool) {
  if(pool?.length){
    const all=shuffled([...pool]),first=[1,2,3,4].map(t=>all.find(w=>w.tone===t)).filter(Boolean);
    return shuffled([...first,...all.filter(w=>!first.includes(w)).slice(0,6-first.length)]);
  }
  const pots = [1,2,3,4].map(tone => shuffled(Object.keys(readings).map(base => ({base,tone}))));
  const first = pots.map(pot => pot.pop());
  return shuffled([...first,...shuffled(pots.flat()).slice(0,2)]);
}

// Screen coordinates are normalized to 0..1. Lower pitch has a larger y.
export function classifyContour(points) {
  if (points.length < 3 || points.at(-1).x - points[0].x < .18) return null;
  const start = points[0].y;
  const end = points.at(-1).y;
  const ys = points.map(p => p.y);
  const bottom = Math.max(...ys);
  const top = Math.min(...ys);
  if (bottom - Math.max(start,end) > .14 && bottom - start > .18) return 3;
  if (bottom - top < .19) return 1;
  if (start - end > .15) return 2;
  if (end - start > .15) return 4;
  return null;
}

export function mountTones(container,{onExit,onComplete,pool,levelLabel} = {}) {
  let observations = beginObservations();
  let deck = toneDeck(pool);
  let round = 0;
  let score = 0;
  let heard = false;
  let locked = false;
  let disposed = false;
  let pointer = null;
  let trace = [];
  const sheet = new URL('./tones.css',import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some(link => link.href === sheet)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = sheet; document.head.append(link);
  }
  const buttonRow = labels.map((label,i) => '<button type="button" data-number="'+(i+1)+'" data-action="tone-pick" disabled><svg aria-hidden="true" viewBox="0 0 28 25"><path d="'+curves[i]+'"/></svg>'+label+'</button>').join('');
  function render() {
    stopAudio(); heard = false; locked = false; pointer = null; trace = [];
    const intro = '<section class="tone-panel"><header class="tone-head"><button type="button" data-action="tone-back">Back to Arcade</button><span>'+(levelLabel||'Basic')+' · Listening practice</span></header><h2>Tone Signal</h2>';
    if (round === deck.length) {
      container.innerHTML = intro+'<div class="tone-result"><p>Session complete</p><strong>'+score+' / '+deck.length+'</strong><p>Correct tone contours</p><button type="button" data-action="tone-replay">Play again</button></div></section>';
      return;
    }
    container.innerHTML = intro+'<div class="tone-meta"><span>Signal '+(round+1)+' of '+deck.length+'</span><span>'+score+' correct</span></div><h3>Listen for the pitch</h3><p>Play the syllable. Draw its tone from left to right, or choose a contour below.</p><button class="tone-listen" type="button" data-action="tone-listen">Play syllable</button><div class="tone-chart"><span>High</span><svg viewBox="0 0 500 160" preserveAspectRatio="none" role="img" aria-label="Tone drawing area"><path class="tone-grid" d="M0 20H500 M0 60H500 M0 100H500 M0 140H500"/><polyline class="tone-trace" points=""/></svg><span>Low</span></div><div class="tone-options">'+buttonRow+'</div><p class="tone-status" role="status">Play the recording to begin.</p><button class="tone-next" type="button" data-action="tone-next" hidden>Next signal</button></section>';
  }
  const status = text => { container.querySelector('.tone-status').textContent = text; };
  function answer(guess) {
    if (!heard || locked) return;
    if (guess === null) { status('Try a longer stroke from left to right, or choose a contour.'); return; }
    const {base,tone,word,reading} = deck[round];
    if(word)encounter('arcade',[word]);
    const correct = guess === tone;
    locked = true;
    observations.record('tone.'+(word?word.codePointAt(0).toString(16):base)+tone,'tones',correct);
    if (correct) score++;
    sfx(correct ? 'correct' : 'incorrect');
    container.querySelectorAll('[data-number]').forEach(el => {
      el.disabled = true;
      if (Number(el.dataset.number) === tone) el.classList.add('tone-answer');
    });
    status((correct ? 'Correct. ' : 'The recording was ')+(word?word+' · '+reading:readings[base][tone-1])+' · '+labels[tone-1]+'. '+tips[tone-1]);
    const next = container.querySelector('.tone-next');
    next.hidden = false;
    if (round+1 === deck.length) next.textContent = 'See results';
    next.focus();
  }
  async function click(event) {
    const button = event.target.closest('button[data-action]');
    if (!button || !container.contains(button) || button.disabled) return;
    switch (button.dataset.action) {
      case 'tone-back': stopAudio(); onExit?.(); break;
      case 'tone-listen': {
        const {base,tone,word,reading} = deck[round];
        const recorded=Object.hasOwn(readings,base);
        const ok=recorded?await playClip(base+tone):await speak(word);
        if (disposed || !container.contains(button)) return;
        heard ||= ok||Boolean(reading);
        if (!locked) {
          container.querySelectorAll('[data-number]').forEach(el => { el.disabled = !heard; });
          status(ok ? 'Draw or choose the contour you heard.' : reading?'Reading mode · '+reading+'. Choose the contour indicated by its tone mark.':'Audio could not start. Check your connection and try again.');
        }
        break;
      }
      case 'tone-pick': answer(Number(button.dataset.number)); break;
      case 'tone-next':
        if (!locked) return;
        round++;
        if (round === deck.length) { void observations.flush(); sfx('complete'); onComplete?.({game:'tones',score,total:deck.length}); }
        render(); break;
      case 'tone-replay': observations = beginObservations(); round = 0; score = 0; deck = toneDeck(pool); render(); break;
    }
  }
  function draw(event) {
    const svg = container.querySelector('.tone-chart svg');
    if (!svg || !heard || locked) return;
    if (event.type === 'pointerdown') {
      if (!svg.contains(event.target) || pointer !== null || event.button !== 0) return;
      trace = []; pointer = event.pointerId; svg.setPointerCapture(pointer);
    } else if (pointer !== event.pointerId) return;
    if (event.type === 'pointercancel') { trace = []; pointer = null; return; }
    const clamp = n => Math.max(0,Math.min(1,n));
    const rect = svg.getBoundingClientRect();
    const point = {x:clamp((event.clientX-rect.left)/rect.width), y:clamp((event.clientY-rect.top)/rect.height)};
    // Skip oversampling tiny movements and cap the size of a single submission.
    if (trace.length < 512 && (!trace.length || Math.hypot(point.x-trace.at(-1).x,point.y-trace.at(-1).y) > .007)) trace.push(point);
    svg.querySelector('polyline').setAttribute('points',trace.map(p => (p.x*500).toFixed(1)+','+(p.y*160).toFixed(1)).join(' '));
    if (event.type === 'pointerup') { pointer = null; answer(classifyContour(trace)); }
  }
  const types = ['pointerdown','pointermove','pointerup','pointercancel'];
  container.addEventListener('click',click);
  types.forEach(type => container.addEventListener(type,draw));
  render();
  return () => {
    disposed = true; void observations.flush(); stopAudio();
    container.removeEventListener('click',click);
    types.forEach(type => container.removeEventListener(type,draw));
  };
}
