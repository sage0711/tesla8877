#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { JSDOM } from 'jsdom';
import CryptoJS from 'crypto-js';
import glob from 'glob';
import nodeCrypto from 'crypto';

const WORKSPACE = process.cwd();
const BUNDLE_DIR = path.resolve(WORKSPACE, 'js-payload-1');
const SESSION_FILE = path.resolve(WORKSPACE, 'session-localstorage-cookies-localsession.json');

function wordArrayToHex(wa) {
  try { return wa && typeof wa.clamp === 'function' ? wa.toString(CryptoJS.enc.Hex) : String(wa); } catch { return String(wa); }
}

function setupWindow(session) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body></body></html>`, {
    url: 'https://app.local/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
    resources: 'usable'
  });
  const { window } = dom;

  // Minimal crypto polyfills for common usage
  window.crypto = window.crypto || {};
  if (!window.crypto.getRandomValues) {
    window.crypto.getRandomValues = (arr) => {
      nodeCrypto.randomFillSync(arr);
      return arr;
    };
  }

  // Inject session storage
  if (session) {
    if (session.localStorage) {
      for (const [k, v] of Object.entries(session.localStorage)) {
        window.localStorage.setItem(k, v);
      }
    }
    if (session.sessionStorage) {
      for (const [k, v] of Object.entries(session.sessionStorage)) {
        window.sessionStorage.setItem(k, v);
      }
    }
    if (session.cookies) {
      for (const [k, v] of Object.entries(session.cookies)) {
        window.document.cookie = `${k}=${v}`;
      }
    }
  }

  // Expose CryptoJS and wrap AES encrypt/decrypt
  window.CryptoJS = CryptoJS;
  const originalEncrypt = CryptoJS.AES.encrypt;
  const originalDecrypt = CryptoJS.AES.decrypt;
  const calls = [];
  CryptoJS.AES.encrypt = function (message, key, options = {}) {
    const result = originalEncrypt.apply(this, arguments);
    calls.push({
      type: 'encrypt',
      key: wordArrayToHex(key),
      iv: wordArrayToHex(options.iv),
      mode: options.mode && options.mode.toString ? options.mode.toString() : String(options.mode || ''),
      padding: options.padding && options.padding.toString ? options.padding.toString() : String(options.padding || ''),
      messagePreview: typeof message === 'string' ? message.slice(0, 64) : '[WordArray]'
    });
    return result;
  };
  CryptoJS.AES.decrypt = function (cipherParams, key, options = {}) {
    const result = originalDecrypt.apply(this, arguments);
    calls.push({
      type: 'decrypt',
      key: wordArrayToHex(key),
      iv: wordArrayToHex(options.iv),
      mode: options.mode && options.mode.toString ? options.mode.toString() : String(options.mode || ''),
      padding: options.padding && options.padding.toString ? options.padding.toString() : String(options.padding || ''),
      ciphertextLen: (cipherParams && cipherParams.ciphertext && cipherParams.ciphertext.sigBytes) || 0
    });
    return result;
  };

  return { window, dom, calls };
}

function loadScriptsIntoWindow(window, dir) {
  const files = glob.sync('**/*.js', { cwd: dir, nodir: true }).map((f) => path.resolve(dir, f)).sort();
  const context = vm.createContext(window);
  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8');
    const script = new vm.Script(code, { filename: file });
    script.runInContext(context);
  }
}

function main() {
  if (!fs.existsSync(BUNDLE_DIR)) {
    console.error('Missing js-payload-1/ directory. Place your frontend JS files there.');
    process.exit(1);
  }
  const session = fs.existsSync(SESSION_FILE) ? JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) : null;
  const { window, calls } = setupWindow(session);
  loadScriptsIntoWindow(window, BUNDLE_DIR);

  console.log(JSON.stringify({ aesCalls: calls }, null, 2));
}

main();

