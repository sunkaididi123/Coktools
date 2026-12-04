const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const assert = require('node:assert/strict');
const { git } = require('./customer-sync.cjs');
const { verify } = require('./customer-verify.cjs');
const { platforms, spec, check, hash, readJson } = require('./customer-artifacts.cjs');

function validateExtension(previous, next, assets, directory) {
  assert.equal(previous.version, next.version);
  for (const [key, entry] of Object.entries(previous.platforms)) {
    assert.deepEqual(next.platforms[key], entry, `Cannot replace the published updater entry: ${key}`);
  }
  for (const asset of assets) {
    if (!/^Coktools_.*(?:\.exe|\.sig|\.dmg|\.tar\.gz)$/.test(asset.name)) continue;
    const file = path.join(directory, asset.name);
    assert.ok(fs.existsSync(file), `Existing payload must be retained: ${asset.name}`);
    assert.equal(asset.digest, `sha256:${hash(fs.readFileSync(file))}`, `Cannot replace published bytes: ${asset.name}`);
    assert.equal(asset.size, fs.statSync(file).size);
  }
}

function main(root, { runGh, runGit, env = process.env } = {}) {
  const repoGit = args => runGit ? runGit(args) : git(root, args);
  const policy = JSON.parse(fs.readFileSync(path.join(root, '.github/customer-policy.json'), 'utf8'));
  const { version } = verify(root, { built: false });
  const directory = path.join(root, 'customer-release');
  const manifest = check(directory, readJson(path.join(root, 'src-tauri/tauri.conf.json')), { complete: true });
  const sha = repoGit(['rev-parse', 'HEAD']);
  const tag = `v${version}`;
  function gh(args, optional = false) {
    if (runGh) return runGh(args, optional);
    const r = spawnSync('gh', args, { cwd: root, encoding: 'utf8' });
    if (r.error) throw r.error;
    if (r.status !== 0) {
      if (optional && /release not found|HTTP 404|Not Found/i.test(r.stderr)) return null;
      throw new Error(`GitHub release operation failed: ${r.stderr}`);
    }
    return r.stdout.trim();
  }
  // New versions publish as a complete draft. Adding platforms preserves every existing payload.
  const existingText = gh(['api', `repos/${policy.repository}/releases/tags/${tag}`], true);
  const existing = existingText === null ? null : JSON.parse(existingText);
  const extending = existing && !existing.draft;
  if (extending && env.ALLOW_PLATFORM_EXTENSION !== 'true') throw new Error(`${tag} is already published; increment the version rather than replacing installed updates`);
  if (existing?.draft && existing.target_commitish !== sha) throw new Error('Draft release points to another commit; manual review required');
  if (extending) {
    assert.equal(existing.prerelease, false);
    const previousDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coktools-published-manifest-'));
    gh(['release', 'download', tag, '--repo', policy.repository, '--pattern', 'latest.json', '--dir', previousDir]);
    validateExtension(readJson(path.join(previousDir, 'latest.json')), manifest, existing.assets, directory);
  }
  if (env.EXPECTED_CUSTOMER_HEAD || env.SOURCE_CHANGED === 'true') {
    const expected = env.EXPECTED_CUSTOMER_HEAD;
    if (!/^[a-f0-9]{40}$/.test(expected || '')) throw new Error('Missing expected customer branch head');
    const remote = repoGit(['ls-remote', 'origin', `refs/heads/${policy.branch}`]).split(/\s/)[0];
    if (remote !== expected) throw new Error('Customer branch moved during build; refusing to publish stale source');
    if (env.SOURCE_CHANGED === 'true') repoGit(['push', 'origin', `HEAD:refs/heads/${policy.branch}`]);
  }
  const names = [...platforms.flatMap(p => spec(p, version).files), 'Coktools-Mac-install.txt'];
  fs.copyFileSync(path.join(root, 'scripts/customer-Mac-install.txt'), path.join(directory, 'Coktools-Mac-install.txt'));
  const assets = names.map(n => path.join('customer-release', n));
  for (const file of assets) if (!fs.statSync(path.join(root, file)).isFile()) throw new Error(`Missing release asset: ${file}`);
  if (!existing) {
    const notes = `Coktools ${version} 客户版：同步官方 ${readJson(path.join(root, '.github/customer-upstream.json')).tag}，支持 Windows x64、Mac Apple Silicon 和 Intel，持续移除顶部推广及其开关。移除“中转站”模块及其侧边栏、仪表盘、启动页和布局设置入口。“关于”页面移除主作者、开源仓库、赞助支持和意见反馈四个卡片，保留版本号、检查更新和更新记录。自动检查并提醒，由客户点击安装更新。Mac 版使用临时代码签名，未经 Apple 公证；首次打开说明见 Coktools-Mac-install.txt。`;
    fs.writeFileSync(path.join(root, 'customer-release-notes.txt'), notes, 'utf8');
    gh(['release', 'create', tag, '--draft', '--repo', policy.repository, '--target', sha, '--title', `Coktools ${version}`, '--notes-file', 'customer-release-notes.txt']);
  }
  const pending = extending ? assets.filter(file => !existing.assets.some(a => a.name === path.basename(file))) : assets;
  if (pending.length) gh(['release', 'upload', tag, ...pending, ...(!extending ? ['--clobber'] : []), '--repo', policy.repository]);
  // Upload metadata only after every binary is present; latest.json switches the updater last.
  gh(['release', 'upload', tag, path.join('customer-release', 'SHA256SUMS.txt'), '--clobber', '--repo', policy.repository]);
  gh(['release', 'upload', tag, path.join('customer-release', 'latest.json'), '--clobber', '--repo', policy.repository]);
  if (!extending) gh(['release', 'edit', tag, '--draft=false', '--latest', '--repo', policy.repository]);
  console.log(`Published https://github.com/${policy.repository}/releases/tag/${tag}`);
}
if (require.main === module) {
  try { main(path.resolve(__dirname, '..')); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { main, validateExtension };
