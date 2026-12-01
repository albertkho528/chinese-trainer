import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordingFilename} from '../public/audio.js';
import {classifyContour,toneDeck} from '../public/tones.js';

test('every course word and playable syllable has a bundled recording', () => {
  const keys = Array.from({length:15}, (_,i) => 'word-'+i)
    .concat(['ma','shi','yi'].flatMap(base => [1,2,3,4].map(tone => base+tone)));
  for (const key of keys) {
    const name = recordingFilename(key);
    const bytes = readFileSync(new URL('../public/audio/'+name,import.meta.url));
    assert.ok(bytes.length > 5000,key);
    if (key === 'word-0') assert.equal(bytes.toString('ascii',0,4),'OggS');
    else assert.ok(bytes.toString('ascii',0,3) === 'ID3' || bytes[0] === 255,key);
  }
  assert.equal(recordingFilename('../secret'),null);
});
test('tone classifier recognizes four gestures and rejects incomplete traces', () => {
  for (const [ys,expected] of [[[.1,.12,.08],1],[[.85,.5,.2],2],[[.32,.87,.2],3],[[.08,.46,.85],4]]) {
    assert.equal(classifyContour(ys.map((y,i) => ({x:i*.5,y}))),expected);
  }
  assert.equal(classifyContour([]),null);
  assert.equal(classifyContour([{x:.4,y:.1},{x:.41,y:.4},{x:.42,y:.8}]),null);
});
test('every session includes all four tones and six distinct prompts', () => {
  for (let i=0;i<50;i++) {
    const deck = toneDeck();
    assert.equal(deck.length,6);
    assert.equal(new Set(deck.map(({tone}) => tone)).size,4);
    assert.equal(new Set(deck.map(({base,tone}) => base+tone)).size,6);
  }
});
