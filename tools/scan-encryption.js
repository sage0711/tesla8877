#!/usr/bin/env node
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
import { promises as fs } from 'fs';
import path from 'path';
import glob from 'glob';
import chalk from 'chalk';

const WORKSPACE = process.cwd();

const DEFAULT_GLOBS = [
  '**/*.js',
  '**/*.mjs',
  '**/*.jsx',
  '**/*.ts',
  '**/*.tsx'
];

const IGNORE = [
  'node_modules/**',
  '.git/**'
];

async function readFileSafe(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    return null;
  }
}

function makeRegexps() {
  const patterns = [
    /CryptoJS/i,
    /AES\./i,
    /AES\.encrypt|AES\.decrypt/i,
    /Base64/i,
    /btoa\(/i,
    /atob\(/i,
    /window\.crypto\.(subtle|getRandomValues)/i,
    /SubtleCrypto/i,
    /import\s+.*crypto-js/i,
    /require\(['"]crypto-js['"]\)/i,
    /PBKDF2|HmacSHA256|HmacSHA1|HmacSHA512/i,
    /iv\s*[:=]/i,
    /key\s*[:=]/i,
    /salt\s*[:=]/i,
    /encodeURIComponent\(/i,
    /decodeURIComponent\(/i
  ];
  return patterns;
}

async function scan() {
  const globs = DEFAULT_GLOBS;
  const files = [...new Set(globs.flatMap((g) => glob.sync(g, { cwd: WORKSPACE, ignore: IGNORE })))]
    .map((f) => path.resolve(WORKSPACE, f));

  const regexps = makeRegexps();
  const hits = [];

  for (const file of files) {
    const content = await readFileSafe(file);
    if (!content) continue;
    for (const re of regexps) {
      const match = content.match(re);
      if (match) {
        hits.push({ file, pattern: re.toString() });
        break;
      }
    }
  }

  if (hits.length === 0) {
    console.log(chalk.yellow('No obvious encryption references found. Place your JS bundle under the workspace and re-run: npm run scan'));
    process.exit(0);
  }

  console.log(chalk.cyan(`Found ${hits.length} file(s) with potential encryption references:`));
  for (const h of hits) {
    console.log(chalk.green(' - ' + path.relative(WORKSPACE, h.file) + ' :: ' + h.pattern));
  }
}

scan().catch((err) => {
  console.error(err);
  process.exit(1);
});

