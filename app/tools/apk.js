/* Builds and signs the Android app: dist/VerseMemorizer.apk
   Needs a JDK and the Android SDK (build-tools and a platform). Works the same
   on Windows, macOS and Linux. Usage: node tools/apk.js [--debug] */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), A = path.join(ROOT, 'android'), OUT = path.join(ROOT, 'dist');
const debug = process.argv.includes('--debug'), { version } = require('../package.json');
const code = version.split('.').reduce((n, x) => n * 100 + +x, 0); // 5.0.0 → 50000, always climbing

const SDK = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, path.join(process.env.LOCALAPPDATA || '', 'Android/Sdk'), path.join(os.homedir(), 'Android/Sdk'), path.join(os.homedir(), 'Library/Android/sdk')].find(d => d && fs.existsSync(path.join(d, 'build-tools')));
if (!SDK) throw new Error('Android SDK not found. Set ANDROID_HOME.');
const newest = dir => fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
const TOOLS = path.join(SDK, 'build-tools', newest(path.join(SDK, 'build-tools')));
const JAR = path.join(SDK, 'platforms', newest(path.join(SDK, 'platforms')), 'android.jar');
const exe = n => path.join(TOOLS, n + (process.platform === 'win32' ? '.exe' : ''));
const run = (cmd, ...args) => execFileSync(cmd, args.flat(), { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 }).toString();
const files = (dir, ext) => fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith(ext)).map(f => path.join(dir, f));

const page = path.join(OUT, 'VerseMemorizer.html');
if (!fs.existsSync(page)) throw new Error('Run "node tools/build.js" first.');
const B = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-apk-')), at = (...p) => path.join(B, ...p);
for (const d of ['assets', 'gen', 'classes', 'dex']) fs.mkdirSync(at(d));
fs.copyFileSync(page, at('assets', 'VerseMemorizer.html'));
fs.writeFileSync(at('gen', 'BuildInfo.java'), `package com.versememorizer.app;\nfinal class BuildInfo { static final String VERSION = "${version}"; }\n`);

run(exe('aapt2'), 'compile', '--dir', path.join(A, 'res'), '-o', at('res.zip'));
run(exe('aapt2'), 'link', '-o', at('base.apk'), '-I', JAR, '--manifest', path.join(A, 'AndroidManifest.xml'), '-A', at('assets'), '--java', at('gen'),
  '--min-sdk-version', '26', '--target-sdk-version', '36', '--version-code', String(code), '--version-name', version, debug ? '--debug-mode' : [], at('res.zip'));
run('javac', '-nowarn', '-Xlint:-options', '-source', '11', '-target', '11', '-encoding', 'UTF-8', '-classpath', JAR, '-d', at('classes'), files(at('gen'), '.java'), files(path.join(A, 'src'), '.java'));
run('java', '-cp', path.join(TOOLS, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', debug ? '--debug' : '--release', '--lib', JAR, '--min-api', '26', '--output', at('dex'), files(at('classes'), '.class'));
run('jar', 'uf', at('base.apk'), '-C', at('dex'), 'classes.dex');
run(exe('zipalign'), '-f', '4', at('base.apk'), at('aligned.apk'));
const apk = path.join(OUT, debug ? 'VerseMemorizer-debug.apk' : 'VerseMemorizer.apk');
// Same key as every earlier version, so this installs over them and keeps their data.
// There's one copy of it, in the old app's folder.
const KEY = path.resolve(ROOT, '..', 'mobile', 'android', 'vm.keystore');
run('java', '-jar', path.join(TOOLS, 'lib', 'apksigner.jar'), 'sign', '--ks', KEY, '--ks-pass', 'pass:versemem', '--key-pass', 'pass:versemem', '--out', apk, at('aligned.apk'));
run('java', '-jar', path.join(TOOLS, 'lib', 'apksigner.jar'), 'verify', apk);
fs.rmSync(B, { recursive: true, force: true });
fs.rmSync(apk + '.idsig', { force: true });
console.log(`Built ${path.basename(apk)} v${version} (${code}), ${(fs.statSync(apk).size / 1e6).toFixed(2)} MB`);
