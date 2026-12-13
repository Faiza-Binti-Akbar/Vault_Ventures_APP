const { ApiError } = require('../../middleware/api-error');
const { createHash } = require('node:crypto');
const invalid = () => new ApiError(400, 'VALIDATION_FAILED', 'Use up to 50 distinct unlisted skill names, at most 120 characters each.', [{ field: 'unlistedRequiredSkills', message: 'Add distinct skill names; keep catalogue and unlisted selections within 50 in total.' }]);
function normalize(value) {
  if (!Array.isArray(value) || value.length > 50) throw invalid();
  const result = value.map(label => {
    if (typeof label !== 'string' || /[\p{Cc}\p{Cf}]/u.test(label)) throw invalid();
    const text = label.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (!text || [...text].length > 120) throw invalid();
    return text;
  });
  if (new Set(result.map(label => label.toLowerCase())).size !== result.length) throw invalid();
  return result.sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);
}
async function read(db, businessId) {
  const [rows] = await db.execute('SELECT label FROM business_unlisted_skills WHERE business_id=? ORDER BY normalized_label', [businessId]);
  return normalize(rows.map(row => row.label));
}
async function replace(db, businessId, values) {
  if (values === undefined) return;
  await db.execute('DELETE FROM business_unlisted_skills WHERE business_id=?', [businessId]);
  if (values.length) await db.query('INSERT INTO business_unlisted_skills(business_id,normalized_label,label) VALUES ?', [values.map(label => [businessId, createHash('sha256').update(label.toLowerCase()).digest('hex'), label])]);
}
async function assertTotal(db, businessId) {
  const [[row]] = await db.execute(`SELECT (SELECT COUNT(*) FROM business_required_skills WHERE business_id=?) +
    (SELECT COUNT(*) FROM business_unlisted_skills WHERE business_id=?) AS count`, [businessId, businessId]);
  if (row.count > 50) throw invalid();
}
module.exports = { normalize, read, replace, assertTotal };
