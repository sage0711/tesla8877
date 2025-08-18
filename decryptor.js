#!/usr/bin/env node
/**
 * Frontend Payload Decryptor (Single File)
 *
 * Features:
 * - scan: recursively scan JS files for encryption hints (CryptoJS, AES, SubtleCrypto, Base64)
 * - decrypt: attempt to decrypt Base64/AES payload fields using heuristics and/or provided key/iv
 *
 * No external dependencies required (uses Node.js built-ins only).
 *
 * Usage examples:
 *   node decryptor.js scan --dir ./js-payload-1
 *   node decryptor.js decrypt --payload ./payload-1.json --session ./session-localstorage-cookies-localsession.json
 *   node decryptor.js decrypt --payload ./payload-1.json --key-hex 001122... --iv-hex aabbcc... --mode cbc --key-bytes 32
 *   node decryptor.js decrypt --payload ./payload-1.json --pbkdf2-pass ENV:APP_SECRET --salt-b64 AbCd== --iter 10000 --mode cbc --key-bytes 32
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ------------------------ CLI Helpers ------------------------

function printHelp() {
  const help = `
Frontend Payload Decryptor (single-file)

Commands:
  scan     Scan a directory of JS for encryption-related symbols
  decrypt  Attempt to decrypt fields in a payload JSON

Scan options:
  --dir <path>            Directory to scan (default: ./js-payload-1)
  --include <glob>        Include files matching substring (repeatable)
  --exclude <glob>        Exclude files containing substring (repeatable)

Decrypt options:
  --payload <file>        JSON file with encrypted fields (default: ./payload-1.json)
  --session <file>        JSON with cookies/localStorage/sessionStorage (default: ./session-localstorage-cookies-localsession.json)
  --fields <csv>          Only attempt these fields (comma-separated)

  --mode <cbc|ecb|gcm>    AES mode to force (default: try multiple)
  --key-bytes <16|24|32>  Key length in bytes (default: try 32,24,16)
  --key-hex <hex>         Provide key in hex
  --key-b64 <b64>         Provide key in base64
  --key-utf8 <text>       Provide key in utf8 (hashed or truncated as needed)
  --iv-hex <hex>          Provide IV in hex (CBC/GCM)
  --iv-b64 <b64>          Provide IV in base64
  --iv-utf8 <text>        Provide IV in utf8
  --iv-from <zero|prefix> Use zero IV or take first 16 bytes of ciphertext as IV (CBC only)

  --pbkdf2-pass <str>     Password for PBKDF2 (or ENV:NAME to read from environment)
  --salt-hex <hex>        PBKDF2 salt in hex
  --salt-b64 <b64>        PBKDF2 salt in base64
  --iter <n>              PBKDF2 iterations (default: 10000)

  --assume-json           Only accept plaintext that parses as JSON
  --out <file>            Write results JSON to file instead of stdout

Examples:
  node decryptor.js decrypt --payload payload-1.json --session session-localstorage-cookies-localsession.json
  node decryptor.js decrypt --payload payload-1.json --key-utf8 mysecret --mode cbc --iv-from prefix
  node decryptor.js decrypt --payload payload-1.json --pbkdf2-pass ENV:API_PW --salt-b64 AbCd== --iter 200000 --key-bytes 32
`;
  console.log(help);
}

function parseArgs(argv) {
  const args = {};
  const rest = argv.slice(2);
  args._ = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const key = token.replace(/^--/, '');
    const next = rest[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

// ------------------------ File Utilities ------------------------

function isTextLikelyPrintable(text) {
  if (typeof text !== 'string') return false;
  // Allow common whitespace and visible ASCII
  return /^[\x09\x0A\x0D\x20-\x7E]+$/.test(text);
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function walkDir(root, includeSubs, excludeSubs) {
  const results = [];
  function recurse(dir) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const it of items) {
      const full = path.join(dir, it.name);
      const rel = path.relative(root, full);
      if (it.isDirectory()) {
        if (it.name === 'node_modules' || it.name === '.git') continue;
        recurse(full);
      } else if (it.isFile()) {
        const includeOk = includeSubs.length === 0 || includeSubs.some((s) => rel.includes(s));
        const excludeOk = excludeSubs.length === 0 || !excludeSubs.some((s) => rel.includes(s));
        if (includeOk && excludeOk) results.push(full);
      }
    }
  }
  recurse(root);
  return results;
}

// ------------------------ Scanning ------------------------

function cmdScan(args) {
  const dir = path.resolve(process.cwd(), args.dir || './js-payload-1');
  const includeSubs = ([]).concat(args.include || []).filter(Boolean);
  const excludeSubs = ([]).concat(args.exclude || []).filter(Boolean);
  if (!fs.existsSync(dir)) {
    console.error(`Scan directory not found: ${dir}`);
    process.exit(1);
  }
  const files = walkDir(dir, includeSubs, excludeSubs).filter((f) => f.endsWith('.js'));
  const patterns = [
    /CryptoJS/i,
    /AES\.(encrypt|decrypt)/i,
    /Base64/i,
    /btoa\(/i,
    /atob\(/i,
    /PBKDF2/i,
    /HmacSHA(1|256|512)/i,
    /window\.crypto\.(subtle|getRandomValues)/i,
    /SubtleCrypto/i,
    /import\s+[^;]*['\"]crypto-js['\"]/i,
    /require\(['\"]crypto-js['\"]\)/i,
    /iv\s*[:=]/i,
    /key\s*[:=]/i,
    /salt\s*[:=]/i,
  ];
  let hits = 0;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);
    let fileShown = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const re of patterns) {
        if (re.test(line)) {
          if (!fileShown) {
            console.log(`\n${path.relative(dir, file)}`);
            fileShown = true;
          }
          hits++;
          console.log(`  ${String(i + 1).padStart(5, ' ')}: ${line.trim()}`);
          break;
        }
      }
    }
  }
  if (hits === 0) console.log('No obvious encryption references found.');
}

// ------------------------ Decryption Core ------------------------

function decodeInputString(value, which) {
  if (!value) return null;
  try {
    if (which.endsWith('-hex')) return Buffer.from(value, 'hex');
    if (which.endsWith('-b64')) return Buffer.from(value, 'base64');
    if (which.endsWith('-utf8')) return Buffer.from(value, 'utf8');
  } catch (e) {}
  return null;
}

function sha256Buffer(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest();
}

function pbkdf2Derive(pass, saltBuf, iterations, keyLen) {
  return crypto.pbkdf2Sync(pass, saltBuf, iterations, keyLen, 'sha256');
}

function splitGcmData(cipherB64) {
  // Heuristic: assume IV || CIPHERTEXT || TAG in one base64 string
  // Try IV=12, TAG=16
  const raw = Buffer.from(cipherB64, 'base64');
  if (raw.length > 12 + 16) {
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(raw.length - 16);
    const data = raw.subarray(12, raw.length - 16);
    return { iv, data, tag };
  }
  return null;
}

function tryAesDecrypt({ cipherB64, mode, key, iv, keyBytes, gcmTag }) {
  try {
    const ciphertext = Buffer.from(cipherB64, 'base64');
    let algo = null;
    if (mode === 'cbc') algo = `aes-${key.length * 8}-cbc`;
    if (mode === 'ecb') algo = `aes-${key.length * 8}-ecb`;
    if (mode === 'gcm') algo = `aes-${key.length * 8}-gcm`;
    if (!algo) return null;

    const decipher = crypto.createDecipheriv(algo, key, mode === 'ecb' ? null : iv);
    if (mode === 'gcm') {
      if (gcmTag) decipher.setAuthTag(gcmTag);
    }
    decipher.setAutoPadding(true);
    let out = decipher.update(ciphertext);
    out = Buffer.concat([out, decipher.final()]);
    const text = out.toString('utf8');
    if (!text) return null;
    return text;
  } catch (e) {
    return null;
  }
}

function discoverIvFromPrefix(cipherB64) {
  try {
    const raw = Buffer.from(cipherB64, 'base64');
    if (raw.length >= 16) return raw.subarray(0, 16);
  } catch (e) {}
  return null;
}

function buildKeyCandidates({ providedKey, pbkdf2, sessionObj }) {
  const candidates = [];
  if (providedKey) candidates.push(providedKey);

  if (pbkdf2) {
    const { pass, saltBuf, iter, keyBytesList } = pbkdf2;
    for (const keyLen of keyBytesList) {
      try {
        const k = pbkdf2Derive(pass, saltBuf, iter, keyLen);
        candidates.push(k);
      } catch (e) {}
    }
  }

  // Session-based heuristic: hash concatenated k:v pairs
  if (sessionObj) {
    const tuples = [];
    if (sessionObj.localStorage) {
      for (const [k, v] of Object.entries(sessionObj.localStorage)) tuples.push(`ls:${k}=${v}`);
    }
    if (sessionObj.sessionStorage) {
      for (const [k, v] of Object.entries(sessionObj.sessionStorage)) tuples.push(`ss:${k}=${v}`);
    }
    if (sessionObj.cookies) {
      for (const [k, v] of Object.entries(sessionObj.cookies)) tuples.push(`ck:${k}=${v}`);
    }
    if (tuples.length) {
      const keyMaterial = tuples.sort().join('|');
      const k32 = sha256Buffer(keyMaterial);
      candidates.push(k32);
      candidates.push(k32.subarray(0, 24));
      candidates.push(k32.subarray(0, 16));
    }

    // Look for obvious encKey-like items
    const maybeKeys = [];
    const pushIfBuf = (val) => {
      if (!val || typeof val !== 'string') return;
      if (/^[A-Fa-f0-9]{32,64}$/.test(val)) maybeKeys.push(Buffer.from(val, 'hex'));
      else {
        try { maybeKeys.push(Buffer.from(val, 'base64')); } catch (e) {}
      }
    };
    for (const src of ['localStorage', 'sessionStorage']) {
      if (!sessionObj[src]) continue;
      for (const [k, v] of Object.entries(sessionObj[src])) {
        if (/key|secret|token|enc/i.test(k)) pushIfBuf(v);
      }
    }
    if (sessionObj.cookies) {
      for (const [k, v] of Object.entries(sessionObj.cookies)) {
        if (/key|secret|token|enc/i.test(k)) pushIfBuf(v);
      }
    }
    for (const k of maybeKeys) {
      if (k.length >= 32) {
        candidates.push(k.subarray(0, 32));
        candidates.push(k.subarray(0, 24));
        candidates.push(k.subarray(0, 16));
      } else if (k.length >= 24) {
        candidates.push(k.subarray(0, 24));
        candidates.push(k.subarray(0, 16));
      } else if (k.length >= 16) {
        candidates.push(k.subarray(0, 16));
      }
    }
  }

  // Deduplicate by hex
  const seen = new Set();
  const uniq = [];
  for (const k of candidates) {
    const hex = Buffer.from(k).toString('hex');
    if (seen.has(hex)) continue;
    seen.add(hex);
    uniq.push(k);
  }
  return uniq;
}

function buildIvCandidates({ providedIv, cipherB64, ivFrom }) {
  const candidates = [];
  if (providedIv) candidates.push(providedIv);
  if (ivFrom === 'zero' || !ivFrom) candidates.push(Buffer.alloc(16, 0));
  if (ivFrom === 'prefix' || !ivFrom) {
    const iv = discoverIvFromPrefix(cipherB64);
    if (iv) candidates.push(iv);
  }
  // Dedup
  const seen = new Set();
  const uniq = [];
  for (const iv of candidates) {
    const hex = Buffer.from(iv).toString('hex');
    if (seen.has(hex)) continue; seen.add(hex); uniq.push(iv);
  }
  return uniq;
}

function tryDecryptField(cipherB64, opts) {
  const results = [];
  const modes = opts.mode ? [opts.mode] : ['cbc', 'ecb', 'gcm'];
  const keyCandidates = buildKeyCandidates({ providedKey: opts.providedKey, pbkdf2: opts.pbkdf2, sessionObj: opts.sessionObj });

  for (const mode of modes) {
    if (mode === 'gcm') {
      // Try GCM heuristic first
      const split = splitGcmData(cipherB64);
      if (split) {
        const ivs = [split.iv];
        for (const key of keyCandidates) {
          const text = tryAesDecrypt({ cipherB64: Buffer.concat([split.data, split.tag]).toString('base64'), mode: 'gcm', key, iv: split.iv, gcmTag: split.tag });
          if (text && (!opts.assumeJson || safeParseJson(text))) {
            results.push({ mode: 'aes-gcm', keyLen: key.length, iv: split.iv.toString('hex'), value: maybeJson(text) });
          }
        }
      }
    } else {
      const ivs = buildIvCandidates({ providedIv: opts.providedIv, cipherB64, ivFrom: opts.ivFrom });
      for (const key of keyCandidates) {
        for (const iv of ivs) {
          const text = tryAesDecrypt({ cipherB64, mode, key, iv });
          if (text && (!opts.assumeJson || safeParseJson(text))) {
            results.push({ mode: `aes-${mode}`, keyLen: key.length, iv: iv ? iv.toString('hex') : null, value: maybeJson(text) });
          }
        }
      }
    }
  }

  // Base64 plain fallback
  try {
    const raw = Buffer.from(cipherB64, 'base64');
    const plain = raw.toString('utf8');
    if (plain && isTextLikelyPrintable(plain)) {
      if (!opts.assumeJson || safeParseJson(plain)) {
        results.push({ mode: 'base64-plain', value: maybeJson(plain) });
      }
    }
  } catch (e) {}

  return results;
}

function safeParseJson(text) {
  try { JSON.parse(text); return true; } catch (e) { return false; }
}

function maybeJson(text) {
  try { return JSON.parse(text); } catch { return text; }
}

function resolveEnv(value) {
  if (!value || typeof value !== 'string') return value;
  if (value.startsWith('ENV:')) {
    const name = value.slice(4);
    return process.env[name] || '';
  }
  return value;
}

function cmdDecrypt(args) {
  const payloadFile = path.resolve(process.cwd(), args.payload || './payload-1.json');
  const sessionFile = path.resolve(process.cwd(), args.session || './session-localstorage-cookies-localsession.json');
  if (!fs.existsSync(payloadFile)) {
    console.error(`Missing payload file: ${payloadFile}`);
    process.exit(1);
  }
  const payload = readJsonSafe(payloadFile);
  if (!payload || typeof payload !== 'object') {
    console.error('payload file must be a JSON object');
    process.exit(1);
  }

  const session = fs.existsSync(sessionFile) ? readJsonSafe(sessionFile) : null;

  // Build provided key/iv if any
  let providedKey = null;
  providedKey = providedKey || decodeInputString(args['key-hex'], 'key-hex');
  providedKey = providedKey || decodeInputString(args['key-b64'], 'key-b64');
  const keyUtf8 = resolveEnv(args['key-utf8']);
  if (!providedKey && keyUtf8) {
    // If user specified key-utf8, use SHA-256 and also try raw/truncated forms later in candidate builder
    providedKey = sha256Buffer(keyUtf8);
  }

  let providedIv = null;
  providedIv = providedIv || decodeInputString(args['iv-hex'], 'iv-hex');
  providedIv = providedIv || decodeInputString(args['iv-b64'], 'iv-b64');
  const ivUtf8 = args['iv-utf8'];
  if (!providedIv && ivUtf8) providedIv = Buffer.from(ivUtf8, 'utf8');

  // PBKDF2 options
  let pbkdf2 = null;
  const passRaw = resolveEnv(args['pbkdf2-pass']);
  const salt = decodeInputString(args['salt-hex'], 'salt-hex') || decodeInputString(args['salt-b64'], 'salt-b64');
  const iter = args['iter'] ? parseInt(args['iter'], 10) : 10000;
  const keyBytesList = args['key-bytes'] ? [parseInt(args['key-bytes'], 10)] : [32, 24, 16];
  if (passRaw && salt) {
    pbkdf2 = { pass: Buffer.from(passRaw, 'utf8'), saltBuf: salt, iter, keyBytesList };
  }

  // If key-utf8 provided but not in providedKey, also try raw/truncations in candidate builder via session-like path
  const pseudoSession = Object.assign({}, session);
  if (keyUtf8) {
    if (!pseudoSession) pseudoSession = {};
    pseudoSession.localStorage = Object.assign({}, pseudoSession && pseudoSession.localStorage, { _manual_key_utf8: keyUtf8 });
  }

  const ivFrom = args['iv-from'] || null;
  const assumeJson = !!args['assume-json'];
  const onlyFields = (args.fields ? String(args.fields).split(',').map((s) => s.trim()).filter(Boolean) : null);

  const result = {};
  const fields = onlyFields || Object.keys(payload);
  for (const field of fields) {
    const val = payload[field];
    if (typeof val !== 'string') { result[field] = null; continue; }
    const tries = tryDecryptField(val, { providedKey, providedIv, pbkdf2, sessionObj: pseudoSession || session, ivFrom, assumeJson, mode: args.mode });
    result[field] = tries && tries.length ? tries : null;
  }

  const outPath = args.out ? path.resolve(process.cwd(), args.out) : null;
  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
    console.log(`Wrote results to ${outPath}`);
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}

// ------------------------ Main ------------------------

(function main() {
  const args = parseArgs(process.argv);
  const cmd = (args._[0] || '').toLowerCase();
  if (!cmd || cmd === 'help' || args.help || args.h) {
    printHelp();
    return;
  }
  if (cmd === 'scan') return cmdScan(args);
  if (cmd === 'decrypt') return cmdDecrypt(args);
  console.error(`Unknown command: ${cmd}`);
  printHelp();
})();

