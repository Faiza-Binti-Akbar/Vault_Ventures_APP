const { MySqlProfileRepository } = require('./profile.repository.mysql');
const { ProfileService } = require('./profile.service');

let configured;
function service() {
  if (!configured) {
    const enabled = process.env.PROFILE_PERSISTENCE_ENABLED === 'true';
    const repository = enabled
      ? new MySqlProfileRepository(require('../../config/database'))
      : { assertReady: async () => false };
    configured = new ProfileService(repository);
  }
  return configured;
}

async function getMyProfile(req, res, next) {
  try {
    const profile = await service().get(req.auth.participant.account_db_id);
    res.status(200).json({ data: profile, meta: { requestId: req.requestId } });
  } catch (error) { next(error); }
}

async function updateMyProfile(req, res, next) {
  try {
    const profile = await service().update(req.auth.participant.account_db_id, req.body);
    res.status(200).json({ data: profile, meta: { requestId: req.requestId } });
  } catch (error) { next(error); }
}

module.exports = { getMyProfile, updateMyProfile };
