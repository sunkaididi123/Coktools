const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { git } = require('./customer-sync.cjs');
const { verify } = require('./customer-verify.cjs');

function main(root, { runGh, runGit, env = process.env } = {}) {
  const repoGit = args => runGit ? runGit(args) : git(root, args);
  const policy = JSON.parse(fs.readFileSync(path.join(root, '.github/customer-policy.json'), 'utf8'));
  const { version } = verify(root);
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
  // Publish a complete draft atomically. Never replace an already-published version.
  const existingText = gh(['release', 'view', tag, '--repo', policy.repository, '--json', 'isDraft,targetCommitish'], true);
  const existing = existingText === null ? null : JSON.parse(existingText);
  if (existing && !existing.isDraft) throw new Error(`${tag} is already published; increment the version rather than replacing installed updates`);
  if (existing && existing.targetCommitish !== sha) throw new Error('Draft release points to another commit; manual review required');
  if (env.SOURCE_CHANGED === 'true') {
    const expected = env.EXPECTED_CUSTOMER_HEAD;
    if (!/^[a-f0-9]{40}$/.test(expected || '')) throw new Error('Missing expected customer branch head');
    const remote = repoGit(['ls-remote', 'origin', `refs/heads/${policy.branch}`]).split(/\s/)[0];
    if (remote !== expected) throw new Error('Customer branch moved during build; refusing to publish stale source');
    repoGit(['push', 'origin', `HEAD:refs/heads/${policy.branch}`]);
  }
  const names = [`Coktools_${version}_x64-setup.exe`, `Coktools_${version}_x64-setup.exe.sig`, 'latest.json', 'SHA256SUMS.txt'];
  const assets = names.map(n => path.join('customer-release', n));
  for (const file of assets) if (!fs.statSync(path.join(root, file)).isFile()) throw new Error(`Missing release asset: ${file}`);
  if (!existing) {
    const notes = `Coktools ${version} 客户版：同步官方正式版，持续移除顶部推广及其开关，使用独立签名更新。客户自动检查更新后可点击安装。基于 Cockpit Tools，保留原作者 jlcodes 署名和原项目许可证。`;
    fs.writeFileSync(path.join(root, 'customer-release-notes.txt'), notes, 'utf8');
    gh(['release', 'create', tag, '--draft', '--repo', policy.repository, '--target', sha, '--title', `Coktools ${version}`, '--notes-file', 'customer-release-notes.txt']);
  }
  gh(['release', 'upload', tag, ...assets, '--clobber', '--repo', policy.repository]);
  gh(['release', 'edit', tag, '--draft=false', '--latest', '--repo', policy.repository]);
  console.log(`Published https://github.com/${policy.repository}/releases/tag/${tag}`);
}
if (require.main === module) {
  try { main(path.resolve(__dirname, '..')); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { main };
