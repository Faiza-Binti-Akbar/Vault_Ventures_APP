const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalize } = require('../src/modules/businesses/business.unlisted-skills');
test('unlisted expertise preserves distinct Unicode names without global catalogue mutation', () => {
  assert.deepEqual(normalize(['  Tissue   engineering ', 'Bioinformatics']), ['Bioinformatics','Tissue engineering']);
  assert.deepEqual(normalize(['café','cafe']), ['cafe','café']);
  assert.throws(()=>normalize(['ABC','ＡＢＣ']), /distinct/);
  for (const input of [null,'Expertise',[''],['x'.repeat(121)],['a\n b'],['a\u200Bb'],Array.from({length:51},(_,i)=>'Skill '+i)]) assert.throws(()=>normalize(input));
  assert.equal(normalize(Array.from({length:50},(_,i)=>'Specialism '+i)).length,50);
});
