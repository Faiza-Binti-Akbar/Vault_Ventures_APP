const { MySqlProfileRepository } = require('./profile.repository.mysql');
const { ProfileService } = require('./profile.service');
const { ApiError } = require('../../middleware/api-error');

let configured;
function service() {
  if (!configured) {
    const enabled = process.env.PROFILE_PERSISTENCE_ENABLED === 'true';
    const repository = enabled
      ? new MySqlProfileRepository(require('../../config/database'), { demoRolesEnabled: process.env.PROFILE_ROLES_DEMO_ENABLED === 'true' })
      : { assertReady: async () => false };
    configured = new ProfileService(repository, { demoCompletionEnabled: process.env.PROFILE_COMPLETION_DEMO_ENABLED === 'true' });
  }
  return configured;
}

async function getMyProfile(req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const profile = await service().get(req.auth.participant.account_db_id);
    res.status(200).json({ data: profile, meta: { requestId: req.requestId } });
  } catch (error) { next(error); }
}

async function updateMyProfile(req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const profile = await service().update(req.auth.participant.account_db_id, req.body, req.get('X-Profile-Role'));
    res.status(200).json({ data: profile, meta: { requestId: req.requestId } });
  } catch (error) { next(error); }
}

async function getProfileCatalog(req, res, next) {
  try {
    const repository = service().repository;
    if (!repository.getCatalog) {
      throw new ApiError(503, 'PROFILE_CATALOG_REQUIRED', 'Profile catalog is not enabled');
    }
    const items = await repository.getCatalog(req.params.listCode);
    res.json({ data: items, page: { cursor: null, nextCursor: null, limit: 20 }, meta: { requestId: req.requestId } });
  } catch (error) { next(error); }
}

async function getHeldRoles(req, res, next) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const allowed = new Set(['founder', 'investor', 'professional']);
    const data = req.auth.participant.roles.filter((role) => allowed.has(role))
      .map((roleCode) => ({ roleCode, status: 'active' }));
    const { repository } = service();
    const roleManagementAvailable = Boolean(await repository.roleReady?.());
    res.json({ data, page: { cursor: null, nextCursor: null, limit: 20 }, meta: { requestId: req.requestId, roleManagementAvailable } });
  } catch (error) { next(error); }
}

function changeRole(enrollment) {
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const { repository } = service();
      if (!repository.changeRole) throw new ApiError(503, 'ROLE_MANAGEMENT_UNAVAILABLE', 'Demo role management is unavailable.');
      const data = await repository.changeRole(req.auth.participant.account_db_id, req.body, enrollment);
      res.status(enrollment ? 201 : 200).json({ data: enrollment ? data : { activeRole: data.roleCode }, meta: { requestId: req.requestId } });
    } catch (error) { next(error); }
  };
}

module.exports = { getMyProfile, updateMyProfile, getProfileCatalog, getHeldRoles, changeRole };
