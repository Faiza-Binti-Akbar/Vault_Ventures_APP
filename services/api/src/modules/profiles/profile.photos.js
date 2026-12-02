const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { ApiError } = require('../../middleware/api-error');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ENCODED = 4 * Math.ceil(MAX_BYTES / 3);
const VERSION = '20261128120200_participant_profile_photos';
const TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const invalid = () => new ApiError(400, 'INVALID_PROFILE_PHOTO', 'Choose a valid JPEG, PNG or WebP image up to 5 MB.');

async function validatedPhoto(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw invalid();
  if (encoded.length > MAX_ENCODED) throw new ApiError(413, 'PHOTO_TOO_LARGE', 'Image exceeds 5 MB.');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MAX_BYTES) throw new ApiError(413, 'PHOTO_TOO_LARGE', 'Image exceeds 5 MB.');
  let format, clean;
  try {
    const image = sharp(bytes, { failOn: 'warning', limitInputPixels: 25000000 });
    ({ format } = await image.metadata());
    if (!Object.hasOwn(TYPES, format)) throw invalid();
    clean = await image.rotate().toFormat(format).toBuffer();
  } catch {
    throw invalid();
  }
  if (clean.length > MAX_BYTES) throw new ApiError(413, 'PHOTO_TOO_LARGE', 'Validated image exceeds 5 MB.');
  return { bytes: clean, mediaType: TYPES[format] };
}

class ProfilePhotos {
  constructor(pool, directory, kind = 'photo') {
    this.pool = pool;
    this.directory = directory;
    if (kind !== 'photo' && kind !== 'cover') throw new Error('Invalid profile media kind');
    this.table = kind === 'cover' ? 'participant_profile_covers' : 'participant_profile_photos';
    this.version = kind === 'cover' ? '20261201120000_participant_profile_covers' : VERSION;
  }
  async ready() {
    if (!this.directory || !path.isAbsolute(this.directory)) throw new ApiError(503, 'PROFILE_PHOTO_UNAVAILABLE', 'Profile photo storage is not configured.');
    const [rows] = await this.pool.execute('SELECT version FROM schema_migrations WHERE version = ?', [this.version]);
    if (!rows.length) throw new ApiError(503, 'PROFILE_PHOTO_UNAVAILABLE', 'Profile photo schema is not installed.');
  }
  file(key) {
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid photo storage key');
    return path.join(this.directory, key);
  }
  async cleanup(key) {
    if (!key) return;
    try { await fs.unlink(this.file(key)); }
    catch (error) {
      if (error.code !== 'ENOENT') console.warn('Profile photo cleanup failed');
    }
  }
  async read(accountId) {
    await this.ready();
    // Keep the owner row locked while reading, so replacement cannot unlink this file.
    return this.withOwner(accountId, async (_connection, current) => {
      if (!current) return null;
      return { mediaType: current.media_type, base64: (await fs.readFile(this.file(current.storage_key))).toString('base64') };
    });
  }
  async replace(accountId, encoded) {
    await this.ready();
    const photo = await validatedPhoto(encoded);
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    const key = crypto.randomBytes(32).toString('hex');
    await fs.writeFile(this.file(key), photo.bytes, { flag: 'wx', mode: 0o600 });
    let previous;
    try {
      previous = await this.withOwner(accountId, async (connection, current) => {
        await connection.execute(`INSERT INTO ${this.table} (account_id, storage_key, media_type) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE storage_key = ?, media_type = ?`, [accountId, key, photo.mediaType, key, photo.mediaType]);
        return current?.storage_key;
      });
    } catch (error) {
      // A lost COMMIT acknowledgement leaves persistence uncertain. Retain the file
      // if the database cannot confirm that it is unreferenced.
      const [rows] = await this.pool.execute(`SELECT storage_key FROM ${this.table} WHERE storage_key = ?`, [key]).catch(() => [[{ storage_key: key }]]);
      if (!rows.length) await this.cleanup(key);
      throw error;
    }
    await this.cleanup(previous);
    return { mediaType: photo.mediaType, base64: photo.bytes.toString('base64') };
  }
  async remove(accountId) {
    await this.ready();
    const previous = await this.withOwner(accountId, async (connection, current) => {
      if (current) await connection.execute(`DELETE FROM ${this.table} WHERE account_id = ?`, [accountId]);
      return current?.storage_key;
    });
    await this.cleanup(previous);
  }
  async withOwner(accountId, operate) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[owner]] = await connection.execute('SELECT id FROM accounts WHERE id = ? FOR UPDATE', [accountId]);
      if (!owner) throw new ApiError(404, 'NOT_FOUND', 'Participant account not found.');
      const [[current]] = await connection.execute(`SELECT storage_key, media_type FROM ${this.table} WHERE account_id = ?`, [accountId]);
      const result = await operate(connection, current);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
module.exports = { ProfilePhotos, validatedPhoto, MAX_ENCODED };
