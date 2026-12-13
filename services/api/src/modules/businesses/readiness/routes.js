const { randomUUID } = require('node:crypto');
const { ApiError } = require('../../../middleware/api-error');
const { rubric, questions, factorOrder, hash, score } = require('./scoring');
const repository = require('./repository');

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const invalid = (message) => new ApiError(400, 'VALIDATION_FAILED', message);
const notFound = () => new ApiError(404, 'NOT_FOUND', 'Assessment not found.');
const plain = (value) => value && typeof value === 'object' && !Array.isArray(value);

function checkRevision(req, header, revision, allowZero) {
  const value = req.get(header);
  const pattern = allowZero ? /^"(?:0|[1-9][0-9]*)"$/ : /^"[1-9][0-9]*"$/;
  if (!pattern.test(value ?? '')) throw invalid(`Provide a quoted revision in ${header}.`);
  if (value !== `"${revision}"`) throw new ApiError(409, 'STALE_VERSION', 'Saved data changed. Reload before continuing.');
}

function applyPatch(body, saved) {
  if (!plain(body) || Object.keys(body).some((key) => !['answers', 'resumeFactor'].includes(key))) {
    throw invalid('Send only answers and resumeFactor.');
  }
  const { answers: patches = [], resumeFactor = saved.resumeFactor } = body;
  if ((resumeFactor !== null && !factorOrder.has(resumeFactor)) || !Array.isArray(patches) || patches.length > questions.size) {
    throw invalid('Invalid answers or resume factor.');
  }
  const answers = new Map(Object.entries(saved.answers));
  const seen = new Set();
  for (const entry of patches) {
    if (!plain(entry) || Object.keys(entry).length !== 2 || !Object.hasOwn(entry, 'questionId') || !Object.hasOwn(entry, 'answerCode')) {
      throw invalid('Every answer must contain questionId and answerCode.');
    }
    const { questionId, answerCode } = entry;
    const question = questions.get(questionId);
    if (!question || seen.has(questionId) || (answerCode !== null && !question.options.some((option) => option.code === answerCode))) {
      throw invalid('Use distinct question IDs and an approved option or null.');
    }
    seen.add(questionId);
    if (answerCode === null) answers.delete(questionId);
    else answers.set(questionId, answerCode);
  }
  return { answers: Object.fromEntries([...answers].sort(([a], [b]) => a.localeCompare(b))), resumeFactor };
}

function mount(router, operation, findBusiness) {
  const path = '/:businessId/readiness';
  const scoped = (handler) => operation(async (req, db, owner) => {
    const business = await findBusiness(db, owner, req.params.businessId, req.method !== 'GET');
    return handler(req, db, business);
  });

  router.get(path + '/rubric', scoped(async (_req, db) => {
    await repository.activeRubric(db);
    return { data: rubric };
  }));

  router.get(path + '/inputs', scoped(async (_req, db, business) => {
    const { versionId, ...data } = await repository.inputs(db, business.internalId);
    return { data };
  }));
  router.get(path + '/input-versions/:revision', scoped(async(req,db,business)=>{
    if(!/^[1-9][0-9]*$/.test(req.params.revision))throw invalid('Invalid input revision.');
    const row=await repository.inputVersion(db,business.internalId,req.params.revision);
    if(!row)throw notFound();
    return {data:row};
  }));

  router.patch(path + '/inputs', scoped(async (req, db, business) => {
    const saved = await repository.inputs(db, business.internalId);
    checkRevision(req, 'If-Match', saved.revision, true);
    const { answers, resumeFactor } = applyPatch(req.body, saved);
    await repository.activeRubric(db);
    return { data: await repository.saveInputs(db, business.internalId, saved, answers, resumeFactor) };
  }));

  router.get(path + '/current', scoped(async (_req, db, business) => {
    const [summary] = await repository.summaries(db, [business]);
    const row = summary.assessmentId && await repository.findAssessment(db, business.internalId, summary.assessmentId);
    return { data: { ...summary, assessment: row ? await repository.detail(db, row) : null } };
  }));

  router.post(path + '/assessments', scoped(async (req, db, business) => {
    if (req.body !== undefined && (!plain(req.body) || Object.keys(req.body).length)) throw invalid('Send an empty body.');
    const saved = await repository.inputs(db, business.internalId);
    checkRevision(req, 'If-Match', saved.revision, true);
    checkRevision(req, 'X-Business-Revision', business.revision, false);
    if (!saved.versionId) throw new ApiError(422, 'READINESS_INPUTS_REQUIRED', 'Save at least one answer before calculating.');
    const weightSetId = await repository.activeRubric(db);
    const target = business.fundingTargetBdt;
    const fingerprint = hash(JSON.stringify([business.id, rubric.version, saved.revision, target]));
    const result = score(saved.answers, target);
    const { id, created } = await repository.storeAssessment(db, {
      businessId: business.internalId, versionId: saved.versionId, weightSetId, fingerprint, target, publicId: randomUUID(),
    }, result);
    return { status: created ? 201 : 200, data: await repository.detail(db, await repository.findAssessment(db, business.internalId, id)) };
  }));

  router.get(path + '/assessments', scoped(async (req, db, business) => {
    const { cursor, limit = '20' } = req.query;
    if (typeof limit !== 'string' || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(limit)
        || (cursor !== undefined && (typeof cursor !== 'string' || !uuid.test(cursor)))) throw invalid('Invalid history page.');
    const anchor = cursor ? await repository.findAssessment(db, business.internalId, cursor) : null;
    if (cursor && !anchor) throw notFound();
    const size = Number(limit);
    const rows = await repository.history(db, business.internalId, size + 1, anchor?.internalId);
    const data = rows.slice(0, size).map(repository.publicAssessment);
    return { data, page: { limit: size, cursor: cursor ?? null, nextCursor: rows.length > size ? data.at(-1).id : null } };
  }));

  router.get(path + '/assessments/:assessmentId', scoped(async (req, db, business) => {
    if (!uuid.test(req.params.assessmentId)) throw invalid('Invalid assessment identifier.');
    const row = await repository.findAssessment(db, business.internalId, req.params.assessmentId);
    if (!row) throw notFound();
    return { data: await repository.detail(db, row) };
  }));
}

module.exports = { mount, applyPatch };
