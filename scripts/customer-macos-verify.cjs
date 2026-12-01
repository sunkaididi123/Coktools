// Inspect and run the exact app contained in the updater archive on its native Mac runner.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { spec, check, readJson } = require('./customer-artifacts.cjs');
const [platform, directory] = process.argv.slice(2);
assert.equal(process.platform, 'darwin');
const cfg = readJson(path.resolve(__dirname, '../src-tauri/tauri.conf.json'));
const s = spec(platform, cfg.version);
check(directory, cfg);
function run(command, args, timeout = 120000) {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`${command} failed: ${r.error?.message || r.stderr || r.stdout}`);
  return r.stdout;
}
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'coktools-mac-check-')));
run('tar', ['-xzf', path.resolve(directory, s.payload), '-C', temp]);
const app = path.join(temp, 'Coktools.app');
const plist = path.join(app, 'Contents/Info.plist');
for (const [key, value] of Object.entries({ CFBundleIdentifier: cfg.identifier, CFBundleShortVersionString: cfg.version, CFBundleDisplayName: 'Coktools' })) {
  assert.equal(run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plist]).trim(), value);
}
const executable = run('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleExecutable', plist]).trim();
assert.equal(path.basename(executable), executable);
const binary = path.join(app, 'Contents/MacOS', executable);
assert.equal(run('lipo', ['-archs', binary]).trim(), platform === 'darwin-aarch64' ? 'arm64' : 'x86_64');
run('codesign', ['--verify', '--deep', '--strict', app]);
run('hdiutil', ['verify', path.resolve(directory, s.dmg)]);
const smoke = path.join(temp, 'smoke'); fs.mkdirSync(smoke);
fs.writeFileSync(path.join(smoke, 'frontend-smoke.allowed'), 'cockpit-frontend-smoke-v1\n');
try {
  run(binary, ['--frontend-smoke-test', smoke], 90000);
} finally {
  const evidenceFile = path.join(smoke, 'webview-evidence.json');
  if (fs.existsSync(evidenceFile)) {
    fs.copyFileSync(evidenceFile, path.resolve(`customer-${platform}-smoke.json`));
    console.log(fs.readFileSync(evidenceFile, 'utf8'));
  }
}
const evidence = readJson(path.join(smoke, 'webview-evidence.json'));
assert.equal(evidence.status, 'Passed');
assert.equal(evidence.frontendReady, true);
console.log(`PASS: ${platform} app identity, native architecture, code signature, DMG, updater signature and embedded WebView.`);
