const express = require('express');
const { participantAuth } = require('../auth/auth.controller');
const { getMyProfile, updateMyProfile } = require('./profile.controller');
const { ProfilePhotos, MAX_ENCODED } = require('./profile.photos');

const router = express.Router();
function photoRoute(kind, handler) {
  return async (req, res, next) => {
    try {
      const photos = new ProfilePhotos(require('../../config/database'), process.env.PROFILE_PHOTO_DIRECTORY, kind);
      res.setHeader('Cache-Control', 'private, no-store');
      await handler(photos, req.auth.participant.account_db_id, req, res);
    } catch (error) { next(error); }
  };
}

const parsePhoto = express.text({ type: 'text/plain', limit: MAX_ENCODED, inflate: false });
function parsePhotoUpload(req, res, next) {
  parsePhoto(req, res, (error) => {
    if (!error) return next();
    const { ApiError } = require('../../middleware/api-error');
    if (error.type === 'entity.too.large') return next(new ApiError(413, 'PHOTO_TOO_LARGE', 'Image exceeds 5 MB.'));
    return next(new ApiError(400, 'INVALID_PROFILE_PHOTO', 'Send an uncompressed base64 photo as plain text.'));
  });
}

for (const kind of ['photo', 'cover']) {
  const route = `/${kind}`;
  router.get(route, participantAuth, photoRoute(kind, async (photos, accountId, req, res) => {
    res.json({ data: await photos.read(accountId), meta: { requestId: req.requestId } });
  }));
  router.put(route, participantAuth, parsePhotoUpload, photoRoute(kind, async (photos, accountId, req, res) => {
    res.json({ data: await photos.replace(accountId, req.body), meta: { requestId: req.requestId } });
  }));
  router.delete(route, participantAuth, photoRoute(kind, async (photos, accountId, _req, res) => {
    await photos.remove(accountId);
    res.status(204).end();
  }));
}
router.get('/', participantAuth, getMyProfile);
router.patch('/', participantAuth, updateMyProfile);

module.exports = router;
