const express = require('express');
const { participantAuth } = require('../auth/auth.controller');
const { getMyProfile, updateMyProfile } = require('./profile.controller');

const router = express.Router();
router.get('/', participantAuth, getMyProfile);
router.patch('/', participantAuth, updateMyProfile);

module.exports = router;
