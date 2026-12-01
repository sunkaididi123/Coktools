const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { platforms, spec, writeMetadata, merge } = require('./customer-artifacts.cjs');
function signedParts(root, version = '1.0.0') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const id = crypto.randomBytes(8);
  const pub = Buffer.concat([Buffer.from('Ed'), id, publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)]);
  const pubkey = Buffer.from(`untrusted comment: test key\n${pub.toString('base64')}\n`).toString('base64');
  const inputs = platforms.map(platform => {
    const dir = path.join(root, 'parts', platform); fs.mkdirSync(dir, { recursive: true });
    const s = spec(platform, version), data = Buffer.from(`test payload ${platform}`);
    const sig = crypto.sign(null, crypto.createHash('blake2b512').update(data).digest(), privateKey);
    const comment = 'test fixture';
    const globalSig = crypto.sign(null, Buffer.concat([sig, Buffer.from(comment)]), privateKey);
    const signature = Buffer.from(`untrusted comment: test signature\n${Buffer.concat([Buffer.from('ED'), id, sig]).toString('base64')}\ntrusted comment: ${comment}\n${globalSig.toString('base64')}\n`).toString('base64');
    fs.writeFileSync(path.join(dir, s.payload), data);
    fs.writeFileSync(path.join(dir, s.payload + '.sig'), signature + '\n');
    if (s.dmg) fs.writeFileSync(path.join(dir, s.dmg), `test DMG ${platform}`);
    writeMetadata(dir, platform, version);
    return dir;
  });
  const cfg = { version, plugins: { updater: { pubkey } } };
  const output = path.join(root, 'customer-release');
  merge(inputs, output, cfg);
  return { inputs, output, cfg, pubkey };
}
module.exports = { signedParts };
