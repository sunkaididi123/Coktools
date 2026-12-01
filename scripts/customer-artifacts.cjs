const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const repo = 'sunkaididi123/Coktools';
const platforms = ['windows-x86_64', 'darwin-aarch64', 'darwin-x86_64'];
function spec(platform, version) {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.ok(platforms.includes(platform), `Unsupported platform: ${platform}`);
  const mac = platform.startsWith('darwin-');
  const arch = platform === 'darwin-aarch64' ? 'aarch64' : 'x64';
  const payload = mac ? `Coktools_${version}_${arch}.app.tar.gz` : `Coktools_${version}_x64-setup.exe`;
  const dmg = mac ? `Coktools_${version}_${arch}.dmg` : null;
  return { platform, mac, arch, payload, dmg, alias: `${platform}-${mac ? 'app' : 'nsis'}`,
    files: [payload, payload + '.sig', ...(dmg ? [dmg] : [])] };
}
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function writeMetadata(output, platform, version) {
  const s = spec(platform, version);
  const signature = fs.readFileSync(path.join(output, s.payload + '.sig'), 'utf8').trim();
  const entry = { signature, url: `https://github.com/${repo}/releases/download/v${version}/${s.payload}` };
  const manifest = { version, notes: 'Coktools 客户版：持续移除顶部推广及其开关，自动检查更新后由客户点击安装。',
    pub_date: new Date().toISOString(), platforms: { [platform]: entry, [s.alias]: entry } };
  fs.writeFileSync(path.join(output, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'SHA256SUMS.txt'), [s.payload, ...(s.dmg ? [s.dmg] : [])]
    .map(n => `${hash(fs.readFileSync(path.join(output, n)))}  ${n}\n`).join(''));
  return manifest;
}
function exactlyOne(directory, suffix) {
  const matches = fs.readdirSync(directory).filter(n => n.endsWith(suffix));
  assert.equal(matches.length, 1, `Expected one ${suffix} in ${directory}`);
  return path.join(directory, matches[0]);
}
function stage(input, output, platform, version) {
  const s = spec(platform, version);
  fs.mkdirSync(output, { recursive: true });
  const payload = exactlyOne(s.mac ? path.join(input, 'macos') : input, s.mac ? '.app.tar.gz' : '-setup.exe');
  fs.copyFileSync(payload, path.join(output, s.payload));
  fs.copyFileSync(payload + '.sig', path.join(output, s.payload + '.sig'));
  if (s.dmg) fs.copyFileSync(exactlyOne(path.join(input, 'dmg'), '.dmg'), path.join(output, s.dmg));
  return writeMetadata(output, platform, version);
}
function verifySignature(data, signature, pubkey) {
  const pubLines = Buffer.from(pubkey, 'base64').toString('utf8').trim().split(/\r?\n/);
  const sigLines = Buffer.from(signature, 'base64').toString('utf8').trim().split(/\r?\n/);
  assert.ok(sigLines[2]?.startsWith('trusted comment: '));
  const pub = Buffer.from(pubLines[1], 'base64'), sig = Buffer.from(sigLines[1], 'base64');
  assert.equal(pub.length, 42); assert.equal(sig.length, 74);
  assert.deepEqual(pub.subarray(2, 10), sig.subarray(2, 10));
  assert.equal(sig.subarray(0, 2).toString(), 'ED');
  const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pub.subarray(10)]), format: 'der', type: 'spki' });
  const digest = crypto.createHash('blake2b512').update(data).digest();
  assert.ok(crypto.verify(null, digest, key, sig.subarray(10)), 'Updater signature failed');
  assert.ok(crypto.verify(null, Buffer.concat([sig.subarray(10), Buffer.from(sigLines[2].slice(17))]), key, Buffer.from(sigLines[3], 'base64')), 'Trusted comment signature failed');
  const tampered = Buffer.from(digest); tampered[0] ^= 1;
  assert.equal(crypto.verify(null, tampered, key, sig.subarray(10)), false);
}
function check(directory, cfg, { complete = false } = {}) {
  const manifest = readJson(path.join(directory, 'latest.json'));
  assert.equal(manifest.version, cfg.version);
  const active = platforms.filter(p => manifest.platforms[p]);
  assert.ok(active.length > 0, 'No known updater platforms');
  if (complete) assert.deepEqual(active, platforms, 'All three platforms must be ready before publication');
  const knownKeys = active.flatMap(p => [p, spec(p, cfg.version).alias]);
  assert.deepEqual(Object.keys(manifest.platforms).sort(), knownKeys.sort());
  const sums = new Map();
  for (const line of fs.readFileSync(path.join(directory, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})  (Coktools_[\w.\-]+)$/.exec(line);
    assert.ok(match, 'Invalid checksum entry'); assert.ok(!sums.has(match[2]), 'Duplicate checksum');
    sums.set(match[2], match[1]);
  }
  const expectedSums = [];
  for (const platform of active) {
    const s = spec(platform, cfg.version), entry = manifest.platforms[platform];
    assert.deepEqual(entry, manifest.platforms[s.alias]);
    assert.equal(entry.url, `https://github.com/${repo}/releases/download/v${cfg.version}/${s.payload}`);
    assert.equal(fs.readFileSync(path.join(directory, s.payload + '.sig'), 'utf8').trim(), entry.signature);
    verifySignature(fs.readFileSync(path.join(directory, s.payload)), entry.signature, cfg.plugins.updater.pubkey);
    for (const name of [s.payload, ...(s.dmg ? [s.dmg] : [])]) {
      assert.equal(hash(fs.readFileSync(path.join(directory, name))), sums.get(name), `Checksum mismatch: ${name}`);
      expectedSums.push(name);
    }
  }
  assert.deepEqual([...sums.keys()].sort(), expectedSums.sort());
  return manifest;
}
function merge(inputs, output, cfg) {
  const manifests = inputs.map(dir => check(dir, cfg));
  fs.mkdirSync(output, { recursive: true });
  const combined = { ...manifests[0], platforms: {} }, checksums = [];
  for (let i = 0; i < inputs.length; i++) {
    for (const [key, value] of Object.entries(manifests[i].platforms)) {
      assert.ok(!combined.platforms[key], `Duplicate platform: ${key}`); combined.platforms[key] = value;
    }
    for (const platform of platforms.filter(p => manifests[i].platforms[p])) {
      for (const name of spec(platform, cfg.version).files) fs.copyFileSync(path.join(inputs[i], name), path.join(output, name));
    }
    checksums.push(fs.readFileSync(path.join(inputs[i], 'SHA256SUMS.txt'), 'utf8').trim());
  }
  fs.writeFileSync(path.join(output, 'latest.json'), JSON.stringify(combined, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
  check(output, cfg, { complete: true });
  return combined;
}
if (require.main === module) {
  const [command, a, b, c] = process.argv.slice(2);
  const cfg = readJson(path.resolve(__dirname, '../src-tauri/tauri.conf.json'));
  if (command === 'stage') stage(path.resolve(b), path.resolve(c), a, cfg.version);
  else if (command === 'merge') merge(fs.readdirSync(a).map(n => path.join(a, n)), b, cfg);
  else throw new Error('Usage: customer-artifacts.cjs stage <platform> <bundle-dir> <output> | merge <parts-dir> <output>');
}
module.exports = { repo, platforms, spec, hash, readJson, writeMetadata, stage, check, merge, verifySignature };
