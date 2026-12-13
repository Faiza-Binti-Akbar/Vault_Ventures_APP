function eligibility(business, verified, activeIndustry, activeStage) {
  const blockers = [];
  for (const [field,label] of [['businessName','Business name'],['description','Description'],['industry','Industry'],['businessStage','Business stage'],['location','Location']]) {
    if (!business[field]?.trim()) blockers.push({ field, code: 'REQUIRED', message: `${label} is required.`, destination: 'basics' });
  }
  if (business.industry && !activeIndustry) blockers.push({ field:'industry', code:'INACTIVE', message:'Choose an available industry.', destination:'basics' });
  if (business.businessStage && !activeStage) blockers.push({ field:'businessStage', code:'INACTIVE', message:'Choose an available stage.', destination:'basics' });
  if (!verified) blockers.push({ field:'email', code:'EMAIL_UNVERIFIED', message:'Verify your email before submission.', destination:'verify-email' });
  return { eligible: blockers.length === 0, blockers, adminReviewAvailable:false,
    reviewNotice:business.status==='pending_review'
      ? 'Your Business has been submitted and remains private while awaiting Admin review.'
      : blockers.length ? 'Complete the following requirements before submitting your Business for review.'
        : 'Your Business is ready to submit. It will remain private until authorized Admin review becomes available.' };
}
module.exports = { eligibility };
