// Private Business-side inputs for a future matcher, not a match result.
// Preserve unknown values; do not infer hours, proficiency, terms or preferences.
function demandContext(business, skills) {
  const value = key => business[key] ?? null;
  const compensation = value('compensationPreference');
  return {
    version: 'business-demand-v1',
    industryCode: value('industry'), stageCode: value('businessStage'),
    locationText: value('location'), fundingTargetBdt: value('fundingTargetBdt'),
    risk: { code: value('riskLevel'), vocabulary: 'risk_level', profileField: 'riskPreference' },
    requiredSkills: skills.map(({ code, active }) => ({ code, active: Boolean(active) })),
    compensation: { codes: compensation === null ? null : compensation === 'hybrid' ? ['salary', 'equity'] : [compensation], profileField: 'compensationType' },
    involvement: { code: value('expectedInvolvement'), profileField: 'involvementLevel', comparison: 'explicit_mapping_required' },
    experience: { code: value('requiredExperienceLevel'), profileField: 'experienceLevel', comparison: 'distinct_from_skill_proficiency' },
    commitment: { code: value('requiredAvailability'), profileField: 'availabilityHoursPerWeek', comparison: 'no_hour_threshold_defined' },
    matchingAvailable: false,
  };
}

module.exports = { demandContext };
