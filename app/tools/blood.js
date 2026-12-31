/* Builds the engine: blood/*.blood → blood/engine.wasm
   Needs Blood 0.0.28 (blood-lang.org) and Clang 16 or newer. The built engine is kept
   in the repository, so only changes to the .blood files need this. Usage: node tools/blood.js */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const DIR = path.resolve(__dirname, '../blood'), ENGINE = path.join(DIR, 'engine.wasm'), STAMP = path.join(DIR, 'engine.txt');
/** A fingerprint of the source, so a stale engine can't be shipped by mistake. */
const print = () => crypto.createHash('sha256').update(fs.readdirSync(DIR).filter(f => f.endsWith('.blood')).sort().map(f => f + '\n' + fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n')).join('\n')).digest('hex');
/** The built engine, once it's known to match the source. */
function engine() {
  if (!fs.existsSync(ENGINE) || fs.readFileSync(STAMP, 'utf8').trim() !== print()) throw new Error('blood/engine.wasm is out of date. Run "node tools/blood.js".');
  return fs.readFileSync(ENGINE);
}
module.exports = { engine };
if (require.main === module) {
  const win = process.platform === 'win32', extra = win ? [path.join(process.env.LOCALAPPDATA || '', 'Programs/Blood/bin'), 'C:/Program Files/LLVM/bin'] : [];
  const env = { ...process.env, BLOOD_CPU: '-mno-simd128' }, key = Object.keys(env).find(k => k.toLowerCase() === 'path'); // no SIMD: older phones can't run it
  env[key] = [env[key], ...extra].join(path.delimiter);
  const tool = win && fs.existsSync(extra[0] + '/blood.exe') ? extra[0] + '/blood.exe' : 'blood';
  const run = (...args) => execFileSync(tool, args, { cwd: DIR, env, stdio: ['ignore', 'inherit', 'inherit'] });
  run('test', '--engine', 'vm'); // the page's link settings don't suit a desktop build
  run('build', 'vm', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--opt', 'z', '-o', ENGINE);
  new WebAssembly.Module(fs.readFileSync(ENGINE));
  fs.writeFileSync(STAMP, print() + '\n');
  console.log(`Built the engine: ${(fs.statSync(ENGINE).size / 1024).toFixed(0)} KB`);
}
