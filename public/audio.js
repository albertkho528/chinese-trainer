// Bundled Mandarin recordings and original synthesized feedback. See audio/credits.txt.
const words = ['你好','谢谢','学生','老师','请问','水','茶','米饭','两','瓶','学校','教室','书店','左边','右边'];
let playing = null;
let generation = 0;
let context;
let muted = false;
try { muted = localStorage.getItem('ct:sound-muted') === 'true'; } catch {}

export function isMuted() { return muted; }
export function setMuted(value) {
  muted = Boolean(value);
  try { localStorage.setItem('ct:sound-muted', String(muted)); } catch {}
}
export function stopAudio() {
  generation++;
  playing?.pause();
  playing = null;
  globalThis.speechSynthesis?.cancel();
}

export function recordingFilename(key) {
  if (key === 'word-0') return 'greeting.ogg';
  if (/^(ma|yi|shi)[1-4]$/.test(key) || /^word-([1-9]|1[0-4])$/.test(key)) return key + '.mp3';
  return null;
}
export async function playClip(key) {
  const file = recordingFilename(key);
  if (!file) return false;
  stopAudio();
  const ticket = generation;
  try {
    const audio = new Audio(new URL('./audio/' + file, import.meta.url));
    playing = audio;
    await audio.play();
    return ticket === generation;
  } catch { return false; }
}
export async function speak(text) {
  const index = words.indexOf(text);
  if (index >= 0) {
    const attempt = playClip('word-' + index);
    const ticket = generation;
    if (await attempt) return true;
    if (generation !== ticket) return false;
  }
  stopAudio();
  const synth = globalThis.speechSynthesis;
  const voice = synth?.getVoices().find(v => /^(cmn|zh)([-_](CN|Hans|SG|TW|Hant)([-_]|$)|$)/i.test(v.lang));
  if (!voice || !globalThis.SpeechSynthesisUtterance) return false;
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voice;
  line.lang = voice.lang;
  line.rate = .88;
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 2500);
    const finish = ok => { clearTimeout(timer); resolve(ok); };
    line.onstart = () => finish(true);
    line.onerror = () => finish(false);
    synth.speak(line);
  });
}

// A quiet inharmonic overtone gives each cue a woody mallet attack.
const cues = {
  tap: [[0,620,.055]],
  correct: [[0,587.33,.15],[.085,880,.22]],
  incorrect: [[0,293.66,.12],[.085,246.94,.15]],
  complete: [[0,523.25,.18],[.09,659.25,.20],[.18,783.99,.28]],
};
export function sfx(type = 'tap') {
  if (muted || !Object.hasOwn(cues,type)) return;
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    context ??= new AC();
    if (context.state === 'suspended') context.resume().catch(() => {});
    for (const [delay,hz,length] of cues[type]) {
      for (const [multiple,level,decay] of [[1,.085,length],[2.74,.025,length*.46]]) {
        const start = context.currentTime + delay;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.frequency.value = hz * multiple;
        gain.gain.setValueAtTime(.0001,start);
        gain.gain.exponentialRampToValueAtTime(level,start+.006);
        gain.gain.exponentialRampToValueAtTime(.0001,start+decay);
        osc.connect(gain).connect(context.destination);
        osc.start(start);
        osc.stop(start+decay+.01);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      }
    }
  } catch { /* Audio feedback is optional. */ }
}
