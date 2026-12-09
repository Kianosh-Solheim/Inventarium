#!/usr/bin/env node
// Builds lib/ocr/ for the computer version: Tesseract (text in pictures of receipts) with Norwegian and
// English, wrapped as plain scripts so it also runs when index.html is opened from the disk (file://).
// Usage: node tools/make-ocr.js <web folder>   (fetches the pinned npm packages with `npm pack`)
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const PKGS = ['tesseract.js@7.0.0', 'tesseract.js-core@7.0.0', '@tesseract.js-data/nor@1.0.0', '@tesseract.js-data/eng@1.0.0'];
const web = process.argv[2];
if (!web) { console.error('Usage: node tools/make-ocr.js <web folder>'); process.exit(1); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-'));
for (const p of PKGS) execFileSync('npm', ['pack', p, '--silent'], { cwd: tmp, stdio: ['ignore', 'ignore', 'inherit'] });
const unpack = (prefix) => {
  const tgz = fs.readdirSync(tmp).find(f => f.startsWith(prefix) && f.endsWith('.tgz'));
  const dir = path.join(tmp, prefix);
  fs.mkdirSync(dir);
  execFileSync('tar', ['xzf', path.join(tmp, tgz), '-C', dir]);
  return path.join(dir, 'package');
};
const main = unpack('tesseract.js-7'), core = unpack('tesseract.js-core'), nor = unpack('tesseract.js-data-nor'), eng = unpack('tesseract.js-data-eng');
const out = path.join(web, 'lib', 'ocr');
fs.mkdirSync(out, { recursive: true });
const wrap = (name, value) => fs.writeFileSync(path.join(out, name + '.js'), 'self.__invOcr = self.__invOcr || {};\nself.__invOcr.' + name + ' = ' + JSON.stringify(value) + ';\n');
fs.copyFileSync(path.join(main, 'dist', 'tesseract.min.js'), path.join(out, 'tesseract.min.js'));
// Tesseract.js 7 names a language given as data by its bytes instead of its code when it starts; fix that.
const worker = fs.readFileSync(path.join(main, 'dist', 'worker.min.js'), 'utf8');
const fixed = worker.replace(/return"string"==typeof (\w)\?\1:\1\.data\}\)\)\.join\("\+"\)/, (m, v) => 'return"string"==typeof ' + v + '?' + v + ':' + v + '.code}).join("+")'.replace('}).join', '})).join'));
if (fixed === worker) throw new Error('worker.min.js: could not patch the language names');
wrap('worker', fixed);
wrap('core', fs.readFileSync(path.join(core, 'tesseract-core-simd-lstm.wasm.js'), 'utf8'));
wrap('nor', fs.readFileSync(path.join(nor, '4.0.0_best_int', 'nor.traineddata.gz')).toString('base64'));
wrap('eng', fs.readFileSync(path.join(eng, '4.0.0_best_int', 'eng.traineddata.gz')).toString('base64'));
fs.writeFileSync(path.join(out, 'LICENSE.txt'), 'Tesseract.js, tesseract.js-core and the traineddata files are licensed under Apache-2.0.\n' + PKGS.join('\n') + '\n');
fs.rmSync(tmp, { recursive: true, force: true });
for (const f of fs.readdirSync(out)) console.log(f, Math.round(fs.statSync(path.join(out, f)).size / 1024) + ' KB');
