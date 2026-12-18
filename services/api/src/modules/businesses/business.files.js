const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { ApiError } = require('../../middleware/api-error');
const evidence = require('./business.evidence');
const storage = require('./business.file-storage');

const MiB = 1024 * 1024;
const slots = { logo: 'business_logo', cover: 'business_cover', 'pitch-deck': 'business_pdf', 'business-plan': 'business_pdf' };
const stages = new Set(['public', 'stage_2', 'stage_3', 'stage_4']);
const inFlight = new Set();
const attempts = new Map();
let activeIntakes = 0;
const rateLimit = () => {
  const limit = Number(process.env.BUSINESS_FILE_RATE_PER_MINUTE);
  return Number.isInteger(limit) && limit > 0 && limit <= 60 ? limit : 10;
};
const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const fail = (status, code, message) => new ApiError(status, code, message);
const local = (req) => process.env.NODE_ENV !== 'production' && process.env.BUSINESS_FILES_LOCAL_ENABLED === 'true'
  && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const pdfAllowed = (req) => local(req) && process.env.BUSINESS_PDF_SYNTHETIC_QA_ENABLED === 'true'
  && /@example\.invalid$/i.test(req.auth.participant.email ?? '');
const lookup = `SELECT d.slot, d.disclosure_stage AS stage, f.public_id AS id,
  f.display_filename AS filename, f.mime_type AS mimeType, f.byte_size AS byteSize,
  f.sha256, f.created_at AS uploadedAt`;
const joined = ' FROM business_documents d JOIN protected_files f ON f.id = d.protected_file_id';

async function directory(req, pdf = false) {
  if (!local(req) || (pdf && !pdfAllowed(req))) throw fail(404, 'NOT_FOUND', 'Business file service is unavailable.');
  const configured = process.env.BUSINESS_FILES_DIRECTORY;
  if (!configured || !path.isAbsolute(configured)) throw fail(503, 'FILE_STORAGE_UNAVAILABLE', 'File storage is unavailable.');
  const root = await fs.realpath(configured).catch(() => null);
  if (!root || path.dirname(root) === root || /(?:^|[\\/])(?:public|dist|web-build|phase[^\\/]*-export)(?:[\\/]|$)/i.test(root)) {
    throw fail(503, 'FILE_STORAGE_UNAVAILABLE', 'File storage is unavailable.');
  }
  const info = await fs.stat(root);
  if (!info.isDirectory() || (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) {
    throw fail(503, 'FILE_STORAGE_UNAVAILABLE', 'File storage permissions are unavailable.');
  }
  return root;
}

function parseUpload(req, limit) {
  return new Promise((resolve, reject) => {
    const invalid = () => fail(400, 'INVALID_FILE', 'Send one file and the applicable stage.');
    const tooLarge = () => fail(413, 'FILE_TOO_LARGE', 'The file exceeds the allowed size.');
    let parser;
    if (Number(req.get('content-length')) > limit + 16384) return reject(tooLarge());
    try {
      parser = require('busboy')({ headers: req.headers,
        limits: { fileSize: limit + 1, files: 1, fields: 1, parts: 3, fieldSize: 32, headerPairs: 12 } });
    } catch { return reject(invalid()); }
    const chunks = [];
    let file, stage, bytes = 0, problem;
    const timer = setTimeout(() => abort(invalid()), 30000);
    function cleanup() {
      clearTimeout(timer);
      req.off('data', count);
      req.off('aborted', interrupted);
    }
    function abort(error) {
      cleanup();
      if (!req.res.headersSent) req.res.set('Connection', 'close');
      req.unpipe(parser);
      parser.destroy();
      req.resume();
      reject(error);
    }
    function count(chunk) {
      bytes += chunk.length;
      if (bytes > limit + 16384) abort(tooLarge());
    }
    function interrupted() { abort(invalid()); }
    req.on('data', count);
    req.once('aborted', interrupted);
    parser.on('file', (name, stream, info) => {
      if (name !== 'file') problem = invalid();
      file = info;
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('limit', () => { problem = tooLarge(); });
      stream.on('error', () => { problem = invalid(); });
    });
    parser.on('field', (name, value, info) => {
      if (name !== 'stage' || info.valueTruncated) problem = invalid();
      else stage = value;
    });
    for (const event of ['partsLimit', 'fieldsLimit', 'filesLimit']) parser.on(event, () => { problem = invalid(); });
    parser.on('error', () => { cleanup(); reject(invalid()); });
    parser.on('close', () => {
      cleanup();
      const body = Buffer.concat(chunks);
      if (problem || !file || !body.length || body.length > limit) return reject(problem ?? (body.length > limit ? tooLarge() : invalid()));
      resolve({ ...file, body, stage });
    });
    req.pipe(parser);
  });
}

async function validate(upload, pdf) {
  const filename = upload.filename?.normalize('NFKC').replace(/[^a-zA-Z0-9 ._-]/g, '_').replace(/^\.+/, '').slice(-160);
  const extension = path.extname(filename ?? '').toLowerCase();
  if (pdf) {
    if (extension !== '.pdf' || upload.mimeType !== 'application/pdf') throw fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Choose a PDF file.');
    if (!stages.has(upload.stage)) throw fail(400, 'INVALID_FILE', 'Choose a disclosure tag.');
    const text = upload.body.toString('latin1');
    const tail = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
    const offset = tail ? Number(tail[1]) : -1;
    if (!/^%PDF-\d\.\d[\r\n]/.test(text) || !tail || offset < 0 || offset >= upload.body.length
        || !/^xref\b/.test(text.slice(offset, offset + 8)) || !/\/Root\s+\d+\s+\d+\s+R/.test(text)
        || /\/Encrypt\b/.test(text)) throw fail(400, 'INVALID_FILE', 'Use a valid, unencrypted PDF with a standard cross-reference table.');
    return { filename, mimeType: 'application/pdf', bytes: upload.body };
  }
  const formats = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };
  const format = formats[extension];
  if (!format || upload.mimeType !== 'image/' + format) throw fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Choose JPEG, PNG or WebP.');
  if (upload.stage !== undefined) throw fail(400, 'INVALID_FILE', 'Images do not have a disclosure tag.');
  try {
    const image = sharp(upload.body, { limitInputPixels: 12000000, failOn: 'warning' });
    const info = await image.metadata();
    if (info.format !== format || info.width > 4096 || info.height > 4096 || (info.pages ?? 1) > 1) throw Error('Invalid image');
    const bytes = await image.rotate().toFormat(format).toBuffer();
    if (bytes.length > 5 * MiB) throw fail(413, 'FILE_TOO_LARGE', 'The saved image exceeds 5 MiB.');
    return { filename, mimeType: 'image/' + format, bytes };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw fail(400, 'INVALID_FILE', 'Choose a valid static image within the size and pixel limits.');
  }
}

async function addLogos(db, req, rows) {
  if (!local(req) || !rows.length) return rows;
  const [files] = await db.query(lookup + ', b.public_id AS businessId' + joined
    + " JOIN businesses b ON b.id = d.business_id WHERE d.slot = 'logo' AND b.public_id IN (?)", [rows.map(({ id }) => id)]);
  return rows.map((row) => {
    const file = files.find(({ businessId }) => businessId === row.id);
    return { ...row, logoFileId: file?.id ?? null };
  });
}

async function prepareUpload(req,pdf){
  await directory(req,pdf);activeIntakes++;
  try{const input=await parseUpload(req,(pdf?10:5)*MiB);try{return {input,file:await validate(input,pdf)};}catch(error){return {input,error};}}
  finally{activeIntakes--;}
}

async function metadata(db, req, business, revision = business.revision) {
  const [files] = await db.execute(lookup + joined
    + " WHERE d.business_id = ? AND (? OR d.slot IN ('logo','cover')) ORDER BY d.slot",
  [business.internalId, pdfAllowed(req)]);
  return { revision, files, canEdit: business.status === 'draft', syntheticPdfEnabled: pdfAllowed(req) };
}

function mount(router, operation, findBusiness) {
  const base = '/:businessId/files';
  const scoped = (handler, options) => operation(async (req, db, owner, lifecycle) => {
    if (!local(req)) throw fail(404, 'NOT_FOUND', 'Business file service is unavailable.');
    const business = await findBusiness(db, owner, req.params.businessId, req.method!=='GET');
    req.fileOwnerRole = owner;
    if (req.method!=='GET' && business.status !== 'draft') throw fail(409, 'LIFECYCLE_LOCKED', 'Return the Business to draft before changing media.');
    return handler(req, db, business, lifecycle);
  }, options);
  router.get(base, scoped(async (req, db, business) => ({ data: await metadata(db, req, business) })));
  router.get(base + '/access-history', scoped(async (req, db, business) => ({ data: await evidence.history(db, business.internalId, req.query.cursor) })));
  router.get(base + '/versions', scoped(async (req, db, business) => ({ data: await evidence.versions(db, business.internalId, req.query.cursor, pdfAllowed(req)) })));
  router.get(base + '/:slot/:fileId/content', scoped(async (req, db, business) => {
    const { slot, fileId } = req.params;
    const purpose = Object.hasOwn(slots, slot) && slots[slot];
    if (!purpose) throw fail(404, 'NOT_FOUND', 'File not found.');
    const root = await directory(req, purpose === 'business_pdf');
    const [[file]] = await db.execute(lookup + ', f.id AS internalId, f.storage_key' + joined
      + ' WHERE d.business_id = ? AND d.slot = ? AND f.public_id = ? AND f.purpose = ?',
    [business.internalId, slot, fileId, purpose]);
    if (!file || !/^[a-f0-9]{64}$/.test(file.storage_key)) throw fail(404, 'NOT_FOUND', 'File not found.');
    const target = path.join(root, file.storage_key);
    const info = await fs.lstat(target).catch(() => null);
    if (!info?.isFile() || info.size !== file.byteSize) throw fail(503, 'FILE_STORAGE_UNAVAILABLE', 'File is unavailable.');
    const content = await fs.readFile(target);
    if (digest(content) !== file.sha256) throw fail(503, 'FILE_STORAGE_UNAVAILABLE', 'File is unavailable.');
    await evidence.recordAccess(db, business.internalId, file.internalId, req.auth.participant.account_db_id, slot);
    return { content, headers: { 'Content-Type': file.mimeType, 'X-Content-Type-Options': 'nosniff',
      ...(purpose === 'business_pdf' && { 'Content-Disposition': `attachment; filename="${file.filename}"` }) } };
  }));
  const mutate = (uploading) => scoped(async (req, db, business, lifecycle) => {
    const slot = req.params.slot;
    const purpose = Object.hasOwn(slots, slot) && slots[slot];
    if (!purpose) throw fail(404, 'NOT_FOUND', 'File slot not found.');
    const key = req.get('Idempotency-Key');
    const version = req.get('If-Match');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key ?? '') || !/^"[1-9][0-9]*"$/.test(version ?? '')) {
      throw fail(400, 'VALIDATION_FAILED', 'Supply the operation key and quoted Business revision.');
    }
    const pdf = purpose === 'business_pdf';
    const root = await directory(req, pdf);
    const [[rate]] = await db.execute(`SELECT COUNT(*) AS count FROM business_file_operations o JOIN businesses b ON b.id = o.business_id
      WHERE b.owner_account_role_id = ? AND o.created_at >= CURRENT_TIMESTAMP - INTERVAL 1 MINUTE`, [req.fileOwnerRole]);
    const [[prior]] = await db.execute('SELECT fingerprint FROM business_file_operations WHERE business_id = ? AND operation_key = ?',
      [business.internalId, key]);
    if (Number(rate.count) >= rateLimit() && !prior) throw fail(429, 'FILE_RATE_LIMITED', 'Wait before changing more files.');
    if (!prior && version !== `"${business.revision}"`) throw fail(409, 'STALE_VERSION', 'This Business changed. Reload it before retrying.');
    const input = uploading ? lifecycle.prepared.input : null;
    if (input && pdf) {
      const requiredStage = slot === 'pitch-deck' ? 'stage_3' : slot === 'business-plan' ? 'stage_4' : null;
      if (!requiredStage || input.stage !== requiredStage) throw fail(400, 'INVALID_FILE', 'Document category and protected disclosure stage must match.');
    }
    const fingerprint = digest(JSON.stringify([slot, version, input && digest(input.body), input?.filename, input?.mimeType, input?.stage]));
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fail(409, 'IDEMPOTENCY_CONFLICT', 'The key already belongs to a different file mutation.');
      return { data: await metadata(db, req, business) };
    }
    let fileId = null;
    if (input) {
      if (lifecycle.prepared.error) throw lifecycle.prepared.error;
      const file = lifecycle.prepared.file;
      if(pdf){const [[existing]]=await db.execute('SELECT protected_file_id FROM business_documents WHERE business_id=? AND slot=?',[business.internalId,slot]);if(!existing)await storage.capacity(db,business.internalId);}
      const record=await storage.store(db,root,file,req.auth.participant.account_db_id,purpose,lifecycle);
      fileId=record.id;
      await db.execute(`INSERT INTO business_documents (business_id,slot,protected_file_id,disclosure_stage) VALUES (?,?,?,?)
        ON DUPLICATE KEY UPDATE protected_file_id = VALUES(protected_file_id), disclosure_stage = VALUES(disclosure_stage)`,
      [business.internalId, slot, record.internalId, input.stage ?? null]);
    } else {
      const [[removed]] = await db.execute(`SELECT f.public_id AS id FROM business_documents d JOIN protected_files f ON f.id=d.protected_file_id WHERE d.business_id=? AND d.slot=?`, [business.internalId, slot]);
      fileId = removed?.id ?? null;
      await db.execute('DELETE FROM business_documents WHERE business_id = ? AND slot = ?', [business.internalId, slot]);
    }
    await db.execute('UPDATE businesses SET revision = revision + 1, content_revision = content_revision + 1 WHERE id = ?', [business.internalId]);
    const revision = business.revision + 1;
    await db.execute(`INSERT INTO business_file_operations
      (business_id,operation_key,fingerprint,action,file_public_id,resulting_revision,slot) VALUES (?,?,?,?,?,?,?)`,
    [business.internalId, key, fingerprint, uploading ? 'upload' : 'detach', fileId, revision, slot]);
    if (req.aborted || req.res.destroyed) throw fail(400, 'INVALID_FILE', 'The file request was interrupted.');
    return { data: await metadata(db, req, business, revision) };
  }, uploading ? {
    preflight: async (req, db, owner) => {
      if (!local(req)) throw fail(404, 'NOT_FOUND', 'Business file service is unavailable.');
      const business = await findBusiness(db, owner, req.params.businessId);
      if (business.status !== 'draft') throw fail(409, 'LIFECYCLE_LOCKED', 'Return the Business to draft before changing media.');
      const purpose = Object.hasOwn(slots, req.params.slot) && slots[req.params.slot];
      if (!purpose || (purpose === 'business_pdf' && !pdfAllowed(req))) throw fail(404, 'NOT_FOUND', 'File slot not found.');
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(req.get('Idempotency-Key') ?? '') || !/^"[1-9][0-9]*"$/.test(req.get('If-Match') ?? '')) {
        throw fail(400, 'VALIDATION_FAILED', 'Supply the operation key and quoted Business revision.');
      }
      const [[prior]] = await db.execute('SELECT operation_key FROM business_file_operations WHERE business_id = ? AND operation_key = ?', [business.internalId, req.get('Idempotency-Key')]);
      if (!prior && req.get('If-Match') !== `"${business.revision}"`) throw fail(409, 'STALE_VERSION', 'This Business changed. Reload it before retrying.');
    },
    prepare: async (req) => {
      const pdf = slots[req.params.slot] === 'business_pdf';
      return prepareUpload(req,pdf);
    },
  } : undefined);
  const limited = (req, res, next) => {
    const identity = req.auth.participant.account_db_id;
    if (inFlight.has(identity) || inFlight.size >= 4) return next(fail(429, 'FILE_RATE_LIMITED', 'File changes are busy. Try again shortly.'));
    const now = Date.now();
    for (const [id, entries] of attempts) {
      if (entries.at(-1) <= now - 60000) attempts.delete(id);
    }
    const recent = (attempts.get(identity) ?? []).filter((time) => time > now - 60000);
    if (recent.length >= rateLimit()) return next(fail(429, 'FILE_RATE_LIMITED', 'Wait before changing more files.'));
    attempts.set(identity, [...recent, now]);
    inFlight.add(identity);
    const release = () => inFlight.delete(identity);
    res.once('finish', release);
    res.once('close', release);
    next();
  };
  router.put(base + '/:slot', limited, mutate(true));
  router.delete(base + '/:slot', limited, mutate(false));
  require('./documents/routes').mount(router,operation,findBusiness,{local,pdfAllowed,directory,prepareUpload,limited,rateLimit});
}

module.exports = { mount, addLogos, metrics: () => ({ activeIntakes }), directory, pdfAllowed };
