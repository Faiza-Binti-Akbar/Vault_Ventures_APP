const { ApiError } = require('../../middleware/api-error');
function normalize(value) {
  if (!Array.isArray(value) || value.length > 2 || new Set(value).size !== value.length || value.some(mode=>!['micro','large_standard'].includes(mode))) throw new ApiError(400,'VALIDATION_FAILED','Choose distinct approved investment preference modes.',[{field:'acceptedInvestmentTypes',message:'Choose Micro or Large / Standard, or leave undeclared.'}]);
  return [...value].sort();
}
async function read(db,id) {
  const [rows]=await db.execute('SELECT mode FROM business_accepted_investment_modes WHERE business_id=? ORDER BY mode',[id]);
  return rows.map(row=>row.mode).sort();
}
function validate(modes,values) {
  for(const [mode,field] of [['micro','microProposedTerms'],['large_standard','largeStandardProposedTerms']]) {
    if(values[field] && !modes.includes(mode)) throw new ApiError(400,'VALIDATION_FAILED','Clear a proposal before removing its investment preference.',[{field,message:'Proposal text requires its selected mode. Clear both together to remove.'}]);
  }
}
async function replace(db,id,modes) {
  if(modes===undefined)return;
  await db.execute('DELETE FROM business_accepted_investment_modes WHERE business_id=?',[id]);
  if(modes.length)await db.query('INSERT INTO business_accepted_investment_modes(business_id,mode) VALUES ?',[modes.map(mode=>[id,mode])]);
}
module.exports={normalize,read,validate,replace};
