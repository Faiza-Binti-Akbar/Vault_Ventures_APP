const {test}=require('node:test');
const assert=require('node:assert/strict');
const {preview,selection}=require('../src/modules/businesses/analysis/sources');
const investment=require('../src/modules/businesses/business.investment');
test('approved investment intent rejects ambiguous modes and orphaned proposal text',()=>{
 assert.deepEqual(investment.normalize(['micro','large_standard']),['large_standard','micro']);
 for(const modes of [null,'micro',['micro','micro'],['standard'],[{}]])assert.throws(()=>investment.normalize(modes));
 assert.throws(()=>investment.validate([],{microProposedTerms:'Private discussion'}));
 investment.validate([],{microProposedTerms:null,largeStandardProposedTerms:null});
});
test('AI source preview selects an exact allowlist without provider use or fabricated consent',async()=>{
 const source=await preview(undefined,{businessName:'Owner text',contentRevision:1,fundingTargetBdt:'999.00',microProposedTerms:'Private terms'},{selectedFields:['businessName']});
 assert.deepEqual(source.source,{business:{businessName:'Owner text'}});
 assert.equal(source.providerAvailable,false);assert.equal(source.consentRecorded,false);
 const unchanged=await preview(undefined,{businessName:'Owner text',contentRevision:2,fundingTargetBdt:'1.00'},{selectedFields:['businessName']});
 assert.equal(unchanged.sourceHash,source.sourceHash);
 assert.notEqual(unchanged.contentRevision,source.contentRevision);
 for(const field of ['answers','fundingTargetBdt','microProposedTerms','documents','unlistedRequiredSkills','contact'])assert.throws(()=>selection({selectedFields:[field]}));
 assert.throws(()=>selection({selectedFields:['businessName','businessName']}));
 assert.throws(()=>selection({selectedFields:[],consent:true}));
});
