'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const disclosureRepository = require('../src/modules/disclosures/repository');
const { projectStage3Progress, projectStage4State, projectStage4Progress } = disclosureRepository;

const founderGate = {
  status: 'locked', accessAvailable: false, authorized: false,
  canAuthorize: true, canRevoke: false, reason: 'Founder confirmation required.', latestEventId: null,
};

test('Stage 4 access, authorization and Founder permission are separate response states', () => {
  assert.equal(typeof disclosureRepository.mutateAdvanced,'function','Disclosure routes must resolve the advanced mutation handler');
  const founder = projectStage4State(founderGate, true);
  assert.equal(founder.accessAvailable, false);
  assert.equal(founder.authorized, false);
  assert.equal(founder.canAuthorize, true);
  const founderProgress = projectStage4Progress(founderGate, true);
  assert.equal(founderProgress.available, false);
  assert.equal(founderProgress.effective, false);
  assert.equal(founderProgress.canAuthorize, true);

  const viewer = projectStage4State(founderGate, false);
  assert.equal(viewer.accessAvailable, false);
  assert.equal(viewer.authorized, false);
  assert.equal(viewer.canAuthorize, false);
  assert.equal(projectStage4Progress(founderGate, false).canAuthorize, false);

  const authorized = projectStage4State({
    ...founderGate, status: 'authorized', accessAvailable: true, authorized: true,
    canAuthorize: false, canRevoke: true, latestEventId: 'a1b2c3d4-a1b2-c3d4-a1b2-c3d4a1b2c3d4',
  }, true);
  assert.equal(authorized.accessAvailable, true);
  assert.equal(authorized.authorized, true);
  assert.equal(authorized.canAuthorize, false);
  assert.equal(authorized.canRevoke, true);
  assert.equal(projectStage4Progress({ ...founderGate, accessAvailable: true, status: 'authorized' }, true).available, true);

  const revoked = projectStage4State({
    ...founderGate, status: 'revoked', canAuthorize: true,
  }, true);
  assert.equal(revoked.accessAvailable, false);
  assert.equal(revoked.authorized, false);
  assert.equal(revoked.canAuthorize, true);
});

test('Locked Stage 3 progress always emits boolean access and reevaluation states', () => {
  const progress = projectStage3Progress({ available: false, active: false }, true);
  assert.deepEqual({ available: progress.available, effective: progress.effective, canReevaluate: progress.canReevaluate },
    { available: false, effective: false, canReevaluate: false });
  assert.equal(progress.authorization, 'locked');
});
