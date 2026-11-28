const { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } = require('node:crypto');

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(bytes) {
  let accumulator = 0;
  let bits = 0;
  let output = '';
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(accumulator >>> bits) & 31];
    }
  }
  if (bits) output += alphabet[(accumulator << (5 - bits)) & 31];
  return output;
}

function codeAtStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const offset = digest.at(-1) & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

function createDevelopmentTotp() {
  const key = randomBytes(32);
  const secretCipher = {
    encrypt(secret) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
    },
    decrypt(encrypted) {
      const payload = Buffer.from(encrypted, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
      decipher.setAuthTag(payload.subarray(12, 28));
      return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
    },
  };
  return {
    secretCipher,
    totpVerifier: {
      verify({ secret, code, at }) {
        if (!/^\d{6}$/.test(code)) return null;
        const matchedStep = Math.floor(at.getTime() / 30000);
        return timingSafeEqual(Buffer.from(codeAtStep(secret, matchedStep)), Buffer.from(code))
          ? { matchedStep } : null;
      },
    },
    generate() {
      const secret = randomBytes(20);
      return { setupKey: encodeBase32(secret), encrypted: secretCipher.encrypt(secret) };
    },
  };
}

module.exports = { createDevelopmentTotp, codeAtStep };
