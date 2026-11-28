const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const sharp = require('sharp');
const { ProfilePhotos, validatedPhoto } = require('../src/modules/profiles/profile.photos');

async function encoded(format) {
  return (await sharp({ create: { width: 8, height: 8, channels: 3, background: '#abc' } })
    .toFormat(format).toBuffer()).toString('base64');
}

function mockPool() {
  const refs = new Map();
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, args) {
      const [account, storage_key, media_type] = args;
      if (sql.includes('FROM accounts')) return [[account <= 2 ? { id: account } : undefined].filter(Boolean)];
      if (sql.startsWith('SELECT')) return [[refs.get(account)].filter(Boolean)];
      if (sql.startsWith('INSERT')) refs.set(account, { storage_key, media_type });
      if (sql.startsWith('DELETE')) refs.delete(account);
      return [[]];
    },
  };
  return { async execute() { return [[{ version: 'installed' }]]; }, async getConnection() { return connection; } };
}

test('photo decoder accepts JPEG, PNG and WebP and rejects invalid content and oversize input', async () => {
  for (const type of ['jpeg', 'png', 'webp']) {
    const photo = await validatedPhoto(await encoded(type));
    assert.equal(photo.mediaType, 'image/' + type);
    assert.equal((await sharp(photo.bytes).metadata()).format, type);
  }
  await assert.rejects(validatedPhoto(Buffer.from('disguised text').toString('base64')), { code: 'INVALID_PROFILE_PHOTO' });
  const png = Buffer.from(await encoded('png'), 'base64');
  await assert.rejects(validatedPhoto(png.subarray(0, 26).toString('base64')), { code: 'INVALID_PROFILE_PHOTO' });
  await assert.rejects(validatedPhoto(Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')), { code: 'PHOTO_TOO_LARGE' });
});

test('photos persist across service instances, isolate owners and clean up replacement and removal', async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-profile-photo-'));
  context.after(async () => {
    for (const name of await fs.readdir(directory)) await fs.unlink(path.join(directory, name));
    await fs.rmdir(directory);
  });
  const pool = mockPool();
  const photos = new ProfilePhotos(pool, directory);
  assert.equal(await photos.read(1), null);
  assert.throws(() => photos.file('../outside'), /Invalid photo storage key/);
  await assert.rejects(photos.read(3), { code: 'NOT_FOUND' });
  const saved = await photos.replace(1, await encoded('jpeg'));
  const [previous] = await fs.readdir(directory);
  assert.match(previous, /^[a-f0-9]{64}$/);
  assert.deepEqual(await new ProfilePhotos(pool, directory).read(1), saved);
  assert.equal(await photos.read(2), null);
  await photos.remove(2);
  await assert.rejects(photos.replace(1, 'invalid'), { code: 'INVALID_PROFILE_PHOTO' });
  assert.deepEqual(await photos.read(1), saved);
  const replacement = await photos.replace(1, await encoded('webp'));
  const [current] = await fs.readdir(directory);
  assert.notEqual(current, previous);
  assert.deepEqual(await fs.readdir(directory), [current]);
  assert.deepEqual(await photos.read(1), replacement);
  await photos.remove(1);
  assert.equal(await photos.read(1), null);
  assert.deepEqual(await fs.readdir(directory), []);
});
