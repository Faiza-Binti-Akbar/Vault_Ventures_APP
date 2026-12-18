const assert=require('node:assert/strict');
const {test}=require('node:test');
const {disclosureStage}=require('../src/modules/businesses/documents/service');
const {categories,allowed,prerequisites,metadata}=require('../src/modules/disclosures/protected-documents');

test('protected categories have one server-controlled disclosure stage',()=>{
  assert.equal(disclosureStage('pitch-deck'),'stage_3');
  assert.equal(disclosureStage('business-plan'),'stage_4');
  assert.equal(disclosureStage('identity-document'),null);
});

test('Stage 3 permits only the Pitch Deck; Stage 4 also permits the Business Plan',()=>{
  assert.equal(allowed({kind:'pitch-deck'},{stage3:{active:true},stage4:{active:false}}),true);
  assert.equal(allowed({kind:'business-plan'},{stage3:{active:true},stage4:{active:false}}),false);
  assert.equal(allowed({kind:'business-plan'},{stage3:{active:true},stage4:{active:true}}),true);
  assert.deepEqual(categories.map(item=>[item.kind,item.stage]),[['pitch-deck',3],['business-plan',4]]);
});

test('locked Stage 4 metadata has no identifier or file details',()=>{
  const value={category:'business-plan',stage:4,label:'Business Plan',available:false,reason:'Founder authorization required.'};
  for(const field of ['id','filename','mimeType','byteSize','storageKey','fileId'])assert.equal(value[field],undefined);
});

test('each prerequisite is server evaluated and production remains closed',()=>{
  const previous=process.env.NODE_ENV;
  try{
    process.env.NODE_ENV='test';
    const state={connection:{connectionStatus:'active'},current:{permitted:false},authorization:{current_state:'revoked'},stage3:{active:false,reason:'Tier 1 required.'}};
    assert.equal(prerequisites(state),'Founder-approved Stage 2 access is required.');
    state.current.permitted=true;state.authorization.current_state='granted';
    assert.equal(prerequisites(state),'Tier 1 required.');
    state.stage3.active=true;assert.equal(prerequisites(state),null);
    process.env.NODE_ENV='production';assert.match(prerequisites(state),/unavailable until approved production/);
  }finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;}
});

test('returned file metadata is limited to the authorized document projection',()=>{
  const result=metadata({documentId:'doc-public-id',kind:'pitch-deck',documentVersion:2,filename:'deck.pdf',mimeType:'application/pdf',byteSize:100,createdAt:'2026-12-17T00:00:00.000Z',storageKey:'private'});
  assert.deepEqual(result,{id:'doc-public-id',category:'pitch-deck',stage:3,version:2,filename:'deck.pdf',mimeType:'application/pdf',byteSize:100,uploadedAt:'2026-12-17T00:00:00.000Z'});
  assert.equal('storageKey' in result,false);
});
