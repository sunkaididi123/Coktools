// Reuse immutable published installers instead of rebuilding the same version.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { repo, spec, hash, readJson, writeMetadata, check } = require('./customer-artifacts.cjs');
const [platform, directory] = process.argv.slice(2);
const cfg = readJson(path.resolve(__dirname, '../src-tauri/tauri.conf.json'));
const s = spec(platform, cfg.version);
function gh(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`GitHub asset read failed: ${r.error?.message || r.stderr}`);
  return r.stdout;
}
async function main() {
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/tags/v${cfg.version}`, {
    headers: process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}, signal: AbortSignal.timeout(60000) });
  if (r.status !== 404 && !r.ok) throw new Error(`Release lookup failed: HTTP ${r.status}`);
  const release = r.status === 404 ? null : await r.json();
  const reusable = release && !release.draft && s.files.every(n => release.assets.some(a => a.name === n && a.state === 'uploaded'));
  if (reusable) {
    fs.mkdirSync(directory, { recursive: true });
    gh(['release', 'download', `v${cfg.version}`, '--repo', repo, '--dir', directory, ...s.files.flatMap(n => ['--pattern', n])]);
    for (const name of s.files) {
      const asset = release.assets.find(a => a.name === name);
      if (asset.digest !== `sha256:${hash(fs.readFileSync(path.join(directory, name)))}`) throw new Error(`Published asset digest mismatch: ${name}`);
    }
    writeMetadata(directory, platform, cfg.version); check(directory, cfg);
  }
  const output = `reused=${Boolean(reusable)}\n`;
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, output);
  console.log(output.trim());
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
