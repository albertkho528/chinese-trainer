import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeSkills} from '../public/classroom.js';

test('individual and class summaries highlight a supported strength and the lowest evidenced practice priority',()=>{
  const weak={skill:'sound',attempts:12,correct:3,accuracy:25,status:'practice'};
  const strong={skill:'reading',attempts:20,correct:18,accuracy:90,status:'strong'};
  const rows=[strong,weak,{skill:'shape',attempts:1,correct:0,accuracy:0,status:'insufficient'},{skill:'meaning',attempts:5,correct:2,accuracy:40,status:'practice'}];
  assert.deepEqual(summarizeSkills(rows),{focus:weak,strength:strong});
  assert.equal(rows[0],strong);
});
test('empty and limited samples cannot produce a strength or priority',()=>{
  for(const rows of [[],[{skill:'tones',attempts:0,status:'practice'}],[{skill:'listening',attempts:2,status:'insufficient'}]]) {
    assert.deepEqual(summarizeSkills(rows),{focus:undefined,strength:undefined});
  }
});
