const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { signedParts } = require('./customer-test-fixtures.cjs');
const { platforms, spec, check, merge, readJson, hash } = require('./customer-artifacts.cjs');
const { validateExtension } = require('./customer-publish.cjs');
function fixture(t) {
  const prefix = path.join(os.tmpdir(), 'coktools-artifacts-test-');
  const root = fs.mkdtempSync(prefix);
  t.after(() => {
    assert.ok(path.resolve(root).startsWith(path.resolve(prefix)));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, ...signedParts(root) };
}
test('a complete update routes Windows and both Mac architectures to signed payloads', t => {
  const f = fixture(t), manifest = check(f.output, f.cfg, { complete: true });
  assert.equal(Object.keys(manifest.platforms).length, 6);
  assert.ok(manifest.platforms['darwin-aarch64'].url.endsWith('_aarch64.app.tar.gz'));
  assert.ok(manifest.platforms['darwin-x86_64'].url.endsWith('_x64.app.tar.gz'));
  assert.ok(manifest.platforms['windows-x86_64'].url.endsWith('_x64-setup.exe'));
});
test('a missing Mac platform prevents release publication', t => {
  const f = fixture(t);
  assert.throws(() => merge(f.inputs.slice(0, 2), path.join(f.root, 'incomplete'), f.cfg), /All three platforms/);
});
test('duplicate platform inputs cannot silently replace a signed package', t => {
  const f = fixture(t);
  assert.throws(() => merge([...f.inputs, f.inputs[0]], path.join(f.root, 'duplicate'), f.cfg), /Duplicate platform/);
});
test('a modified Mac update fails even if its SHA256 checksum is recomputed', t => {
  const f = fixture(t), name = spec('darwin-aarch64', '1.0.0').payload;
  const file = path.join(f.output, name); fs.appendFileSync(file, 'tampered');
  const sums = path.join(f.output, 'SHA256SUMS.txt');
  fs.writeFileSync(sums, fs.readFileSync(sums, 'utf8').split('\n').map(line => line.endsWith(name) ? `${hash(fs.readFileSync(file))}  ${name}` : line).join('\n'));
  assert.throws(() => check(f.output, f.cfg, { complete: true }), /Updater signature failed/);
});
test('adding Mac platforms preserves published Windows URLs, signatures and bytes', t => {
  const f = fixture(t), previous = readJson(path.join(f.inputs[0], 'latest.json'));
  const next = readJson(path.join(f.output, 'latest.json'));
  const assets = spec('windows-x86_64', '1.0.0').files.map(name => {
    const data = fs.readFileSync(path.join(f.output, name));
    return { name, digest: `sha256:${hash(data)}`, size: data.length };
  });
  assert.doesNotThrow(() => validateExtension(previous, next, assets, f.output));
  const changed = structuredClone(next); changed.platforms['windows-x86_64'].signature = 'different';
  assert.throws(() => validateExtension(previous, changed, assets, f.output), /Cannot replace the published updater entry/);
  fs.appendFileSync(path.join(f.output, assets[0].name), 'changed');
  assert.throws(() => validateExtension(previous, next, assets, f.output), /Cannot replace published bytes/);
});
test('DMG contents and updater archive cannot be swapped without checksum rejection', t => {
  const f = fixture(t), name = spec('darwin-x86_64', '1.0.0').dmg;
  fs.appendFileSync(path.join(f.output, name), 'changed');
  assert.throws(() => check(f.output, f.cfg), /Checksum mismatch/);
});
