#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import CryptoJS from 'crypto-js';
import chalk from 'chalk';

const WORKSPACE = process.cwd();

const INPUTS = {
  payload: path.resolve(WORKSPACE, 'payload-1.json'),
  session: path.resolve(WORKSPACE, 'session-localstorage-cookies-localsession.json')
};

function readJsonSafe(filePath) {
  try {
    const txt = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(txt);
  } catch (e) {
    return null;
  }
}

function base64ToWordArray(b64) {
  return CryptoJS.enc.Base64.parse(b64);
}

function wordArrayToUtf8(wordArray) {
  return CryptoJS.enc.Utf8.stringify(wordArray);
}

function deriveKeyFromSession(sessionObj) {
  if (!sessionObj) return null;
  const candidates = [];
  if (sessionObj.localStorage) {
    for (const [k, v] of Object.entries(sessionObj.localStorage)) {
      candidates.push(`${k}:${v}`);
    }
  }
  if (sessionObj.sessionStorage) {
    for (const [k, v] of Object.entries(sessionObj.sessionStorage)) {
      candidates.push(`${k}:${v}`);
    }
  }
  if (sessionObj.cookies) {
    for (const [k, v] of Object.entries(sessionObj.cookies)) {
      candidates.push(`${k}:${v}`);
    }
  }

  const text = candidates.sort().join('|');
  if (!text) return null;
  const sha256 = CryptoJS.SHA256(text).toString();
  return CryptoJS.enc.Hex.parse(sha256);
}

function tryDecryptAES_CBC_PKCS7(b64Cipher, keyWordArray, ivWordArray) {
  try {
    const decrypted = CryptoJS.AES.decrypt({ ciphertext: base64ToWordArray(b64Cipher) }, keyWordArray, {
      iv: ivWordArray,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7
    });
    const text = wordArrayToUtf8(decrypted);
    return text && text.length ? text : null;
  } catch (e) {
    return null;
  }
}

function tryDecryptAES_ECB_PKCS7(b64Cipher, keyWordArray) {
  try {
    const decrypted = CryptoJS.AES.decrypt({ ciphertext: base64ToWordArray(b64Cipher) }, keyWordArray, {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7
    });
    const text = wordArrayToUtf8(decrypted);
    return text && text.length ? text : null;
  } catch (e) {
    return null;
  }
}

function discoverIvFromPrefix(b64Cipher) {
  try {
    const raw = Buffer.from(b64Cipher, 'base64');
    if (raw.length >= 16) {
      return CryptoJS.lib.WordArray.create(raw.subarray(0, 16));
    }
  } catch (e) {}
  return null;
}

function smartParseMaybeJson(text) {
  try { return JSON.parse(text); } catch (_) { return text; }
}

function main() {
  const payload = readJsonSafe(INPUTS.payload);
  const session = readJsonSafe(INPUTS.session);

  if (!payload) {
    console.error(chalk.red('Missing payload-1.json in workspace. Place the captured request body as JSON.'));
    process.exit(1);
  }

  if (!session) {
    console.warn(chalk.yellow('Missing session-localstorage-cookies-localsession.json, proceeding with heuristic key derivation failure likely.'));
  }

  const key = deriveKeyFromSession(session || {});
  if (!key) {
    console.warn(chalk.yellow('Could not derive key from session store candidates. You may need to specify the exact key/iv used by the app.'));
  }

  const output = {};
  const fields = Object.keys(payload);
  for (const field of fields) {
    const val = payload[field];
    if (typeof val !== 'string') { output[field] = val; continue; }

    const candidates = [];

    if (key) {
      const ivFromPrefix = discoverIvFromPrefix(val);
      if (ivFromPrefix) {
        const cbc = tryDecryptAES_CBC_PKCS7(val, key, ivFromPrefix);
        if (cbc) candidates.push({ mode: 'AES-CBC(iv=cipherprefix)', value: smartParseMaybeJson(cbc) });
      }

      // Try zero IV, sometimes used (not recommended)
      const zeroIv = CryptoJS.lib.WordArray.create(new Uint8Array(16));
      const cbcZero = tryDecryptAES_CBC_PKCS7(val, key, zeroIv);
      if (cbcZero) candidates.push({ mode: 'AES-CBC(iv=zero)', value: smartParseMaybeJson(cbcZero) });

      // Try ECB as fallback
      const ecb = tryDecryptAES_ECB_PKCS7(val, key);
      if (ecb) candidates.push({ mode: 'AES-ECB', value: smartParseMaybeJson(ecb) });
    }

    // Raw Base64 -> UTF-8 attempt
    try {
      const raw = Buffer.from(val, 'base64').toString('utf8');
      if (/^[\x20-\x7E\n\r\t]+$/.test(raw)) {
        candidates.push({ mode: 'Base64-plain', value: smartParseMaybeJson(raw) });
      }
    } catch (_) {}

    output[field] = candidates.length ? candidates : null;
  }

  console.log(chalk.cyan('Decryption attempts per field:'));
  console.log(JSON.stringify(output, null, 2));
}

main();

