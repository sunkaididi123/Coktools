// Stage only this distribution's signed Windows installer and update manifest.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const repo = 'sunkaididi123/Coktools';
const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;

function stage(input, output) {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
  if (config.identifier !== 'com.sunkaididi123.coktools' ||
      config.plugins.updater.endpoints.length !== 1 ||
      config.plugins.updater.endpoints[0] !== `https://github.com/${repo}/releases/latest/download/latest.json`) {
    throw new Error('Customer updater configuration does not match this distribution');
  }
  const files = fs.readdirSync(input).filter(name => name.endsWith('-setup.exe'));
  if (files.length !== 1) throw new Error('Expected exactly one NSIS installer');
  const source = path.join(input, files[0]);
  const signature = fs.readFileSync(source + '.sig', 'utf8').trim();
  if (!signature) throw new Error('Updater signature is missing');
  const name = `Coktools_${version}_x64-setup.exe`;
  fs.mkdirSync(output, { recursive: true });
  fs.copyFileSync(source, path.join(output, name));
  fs.writeFileSync(path.join(output, name + '.sig'), signature + '\n');
  const entry = {
    signature,
    url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
  };
  fs.writeFileSync(path.join(output, 'latest.json'), JSON.stringify({
    version,
    notes: 'Coktools 客户版：移除顶部推广条及显示开关，使用独立的签名更新通道。',
    pub_date: new Date().toISOString(),
    platforms: { 'windows-x86_64': entry, 'windows-x86_64-nsis': entry },
  }, null, 2) + '\n');
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  fs.writeFileSync(path.join(output, 'SHA256SUMS.txt'), `${sha256}  ${name}\n`);
  console.log(`Staged ${name} and signed update metadata for ${repo}`);
}
if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error('Usage: node scripts/customer-release.cjs <nsis-dir> <release-dir>');
  stage(path.resolve(input), path.resolve(output));
}
module.exports = { stage };
