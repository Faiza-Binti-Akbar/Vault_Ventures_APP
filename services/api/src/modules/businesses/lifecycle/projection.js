function project(business) {
  return Object.fromEntries(['id','businessName','description','industry','industryLabel','businessStage','stageLabel',
    'location','businessModelSummary','marketCompetitionSummary','tractionValidationSummary'].map((key) => [key, business[key]]));
}
module.exports = { project };
