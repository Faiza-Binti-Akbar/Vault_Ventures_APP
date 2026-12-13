const { createHash } = require('node:crypto');
const rubric = require('./rubric.json');

const hash = (value) => createHash('sha256').update(value).digest('hex');
const definitionHash = hash(JSON.stringify(rubric));
const questions = new Map(rubric.factors.flatMap((factor) => factor.questions.map((q) => [q.id, q])));
const factorOrder = new Map(rubric.factors.map((factor, index) => [factor.code, index]));

function assertWeights(rows) {
  const weights = new Map(rows.map((row) => [row.factor_code, row.weight_bps]));
  if (rows.length !== rubric.factors.length || rows.reduce((sum, row) => sum + row.weight_bps, 0) !== 10000
      || rubric.factors.some((factor) => weights.get(factor.code) !== factor.weightBps)) {
    throw new Error('Invalid Readiness scoring weights');
  }
}

function score(answers, fundingTargetBdt) {
  const recommendations = [];
  const factors = rubric.factors.map((factor) => {
    let numerator = 0;
    const missing = [];
    for (const question of factor.questions) {
      const option = question.options.find((choice) => choice.code === answers[question.id]);
      if (option) numerator += option.points;
      else missing.push(question.id);
    }
    if (factor.code === 'funding_requirement_realism' && fundingTargetBdt === null) missing.push('funding_target_bdt');
    const incomplete = missing.length > 0;
    const weak = !incomplete && numerator < 120;
    if (weak) recommendations.push({ factorCode: factor.code, message: factor.recommendation });
    return { code: factor.code, numerator, weightBps: factor.weightBps, incomplete, weak, missing };
  });
  const incomplete = factors.some((factor) => factor.incomplete);
  const overallScore = incomplete ? null : Math.floor((factors.reduce((sum, factor) => sum + factor.numerator, 0) + 8) / 16);
  return { factors, recommendations, incomplete, overallScore };
}

module.exports = { rubric, questions, factorOrder, definitionHash, hash, assertWeights, score };
