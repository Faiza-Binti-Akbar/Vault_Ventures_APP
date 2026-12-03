const { validateProfileInput } = require('./profile.validation');

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const present = (value) => value !== undefined && value !== null && value !== '';
function valid(role, fields) {
  try { validateProfileInput(role, fields); return true; }
  catch (error) {
    if (error.code === 'VALIDATION_FAILED') return false;
    throw error;
  }
}
const experience = (role, fields) => Array.isArray(fields.experiences) && fields.experiences.length > 0
  && valid(role, { experiences: fields.experiences.map(({ roleTitle, durationMonths, industryCode, organisation }) => ({
    roleTitle, durationMonths,
    ...(role === 'founder' ? { industryCode } : { organisation }),
  })) });

function demoCompletion(role, fields) {
  const { displayName, bio } = fields;
  const checks = [
    ['Add a display name', text(displayName) && valid(role, { displayName })],
    ['Write a biography', text(bio) && valid(role, { bio })],
  ];
  if (role === 'founder' || role === 'professional') checks.push(['Add structured experience', experience(role, fields)]);
  if (role === 'investor') {
    const { investorType, availableAmount, minAmount, maxAmount, industries, stagePreference, riskPreference } = fields;
    checks.push(
      ['Choose your investor type', present(investorType) && valid(role, { investorType })],
      ['Set available investment and the minimum and maximum range',
        [availableAmount, minAmount, maxAmount].every(present) && valid(role, { availableAmount, minAmount, maxAmount })],
      ['Select preferred industries', Array.isArray(industries) && industries.length > 0 && valid(role, { industries })],
      ['Select a business stage', present(stagePreference) && valid(role, { stagePreference })],
      ['Select a risk preference', present(riskPreference) && valid(role, { riskPreference })],
    );
  }
  if (role === 'professional') {
    const { skills, availabilityHoursPerWeek, availableFrom, compensationType, compensationMin, compensationMax, equityPct } = fields;
    checks.push(
      ['Choose a skill and proficiency', Array.isArray(skills) && skills.length > 0 && valid(role, { skills })],
      ['Set weekly availability and a start date', present(availabilityHoursPerWeek) && present(availableFrom)
        && valid(role, { availabilityHoursPerWeek, availableFrom })],
      ['Choose compensation and fill the applicable salary or equity expectations',
        ['salary', 'equity', 'hybrid'].includes(compensationType) &&
        (compensationType === 'equity' || ([compensationMin, compensationMax].every(present)
          && valid(role, { compensationMin, compensationMax }))) &&
        (compensationType === 'salary' || (present(equityPct) && valid(role, { equityPct })))],
    );
  }
  const actions = checks.flatMap(([label, complete], index) => {
    if (complete) return [];
    const section = index < 2 ? 'personal' : role !== 'investor' && index === 2 ? 'experience' : role;
    return [{ label, section }];
  });
  return {
    calculationStatus: 'demo',
    percentage: Math.round((checks.length - actions.length) * 100 / checks.length),
    missing: actions.map(({ label }) => label),
    actions,
  };
}

module.exports = { demoCompletion };
