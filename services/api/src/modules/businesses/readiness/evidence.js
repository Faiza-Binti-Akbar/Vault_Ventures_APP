const { hash } = require('./scoring');

// Resolve labels only from the assessment's stored definition, never today's rubric.
function evidence(definition, answers, factor) {
  return factor.questions.map(question => {
    const answerCode = answers[question.id] ?? null;
    const option = question.options.find(item => item.code === answerCode);
    return { questionId: question.id, prompt: question.prompt, answerCode,
      answerLabel: option?.label ?? null, points: option?.points ?? null };
  });
}

function provenance(row) {
  const definition = typeof row.definition_json === 'string' ? JSON.parse(row.definition_json) : row.definition_json;
  if (hash(JSON.stringify(definition)) !== row.definition_sha256) throw new Error('Assessment rubric integrity failure');
  const answers = typeof row.answers_json === 'string' ? JSON.parse(row.answers_json) : row.answers_json;
  return { definition, answers, source: { rubricHash: row.definition_sha256,
    inputSchemaVersion: row.schema_version, inputCreatedAt: row.inputCreatedAt,
    answersHash: hash(JSON.stringify(answers)), fundingTargetBdt: row.funding_target_bdt } };
}

module.exports = { evidence, provenance };
