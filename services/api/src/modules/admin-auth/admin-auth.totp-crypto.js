const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');

const algorithm = 'aes-256-gcm';
const nonceBytes = 12;
const tagBytes = 16;

function assertVersion(version) {
  if (typeof version !== 'string' || !version.length || [...version].length > 64) {
    throw new TypeError('Invalid TOTP key version');
  }
}

function associatedData({ adminId, factorId }, version) {
  if (typeof adminId !== 'string' || !adminId || typeof factorId !== 'string' || !/^[a-f0-9]{32}$/.test(factorId)) {
    throw new TypeError('Invalid TOTP factor context');
  }
  assertVersion(version);
  return Buffer.from(JSON.stringify(['vault-ventures-admin-totp-v1', adminId, factorId, version]));
}

function assertKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('TOTP encryption key is unavailable');
}

function createAdminTotpCipher({ keyProvider }) {
  if (typeof keyProvider?.getCurrentKey !== 'function' || typeof keyProvider?.getKey !== 'function') {
    throw new TypeError('A versioned TOTP key provider is required');
  }
  async function encrypt(secret, context) {
    if (!Buffer.isBuffer(secret) || !secret.length || secret.length > 512) throw new TypeError('Invalid TOTP secret');
    const { version, key } = await keyProvider.getCurrentKey();
    assertKey(key);
    const nonce = randomBytes(nonceBytes);
    const cipher = createCipheriv(algorithm, key, nonce, { authTagLength: tagBytes });
    cipher.setAAD(associatedData(context, version));
    const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
    return {
      factorId: context.factorId,
      keyVersion: version,
      nonce,
      tag: cipher.getAuthTag(),
      ciphertext,
    };
  }

  async function decrypt(envelope, { adminId }) {
    const { factorId, keyVersion, nonce, tag, ciphertext } = envelope;
    const aad = associatedData({ adminId, factorId }, keyVersion);
    if (!Buffer.isBuffer(nonce) || nonce.length !== nonceBytes ||
        !Buffer.isBuffer(tag) || tag.length !== tagBytes ||
        !Buffer.isBuffer(ciphertext) || !ciphertext.length || ciphertext.length > 512) {
      throw new TypeError('Invalid encrypted TOTP factor');
    }
    const key = await keyProvider.getKey(keyVersion);
    assertKey(key);
    const decipher = createDecipheriv(algorithm, key, nonce, { authTagLength: tagBytes });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const staged = decipher.update(ciphertext);
    try {
      return Buffer.concat([staged, decipher.final()]);
    } finally {
      staged.fill(0);
    }
  }

  return {
    encrypt,
    decrypt,
    async rotate(envelope, { adminId }) {
      const secret = await decrypt(envelope, { adminId });
      try {
        return await encrypt(secret, { adminId, factorId: envelope.factorId });
      } finally {
        secret.fill(0);
      }
    },
  };
}

module.exports = { createAdminTotpCipher };
