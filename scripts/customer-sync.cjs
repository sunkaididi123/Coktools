// Apply each upstream release delta to customer source, never to a shipped binary.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { verify } = require('./customer-verify.cjs');
const { platforms, spec } = require('./customer-artifacts.cjs');
const { resolveCustomerBoundaryConflicts } = require('./customer-merge.cjs');

function git(root, args, options = {}) {
  const { trim = true, ...processOptions } = options;
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...processOptions });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const detail = r.stderr || r.stdout;
    const conflicts = args[0] === 'apply' ? detail.split('\n').filter(line => /with conflicts|^error:|^U /.test(line)) : [];
    throw new Error(`git ${args[0]} failed: ${conflicts.length ? conflicts.join('\n') : detail}`);
  }
  return trim ? r.stdout.trim() : r.stdout;
}
function version(tag) {
  if (!/^v?\d+\.\d+\.\d+$/.test(tag)) throw new Error(`Only stable numeric release versions are accepted: ${tag}`);
  return tag.replace(/^v/, '');
}
function compare(a, b) {
  const aa = version(a).split('.').map(Number), bb = version(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return Math.sign(aa[i] - bb[i]);
  return 0;
}
function customerVersion(current, consumedTag, latestTag) {
  if (compare(latestTag, consumedTag) < 0) throw new Error('Refusing an upstream version rollback');
  if (compare(latestTag, consumedTag) === 0) return version(current);
  if (compare(latestTag, current) > 0) return version(latestTag);
  const parts = version(current).split('.').map(Number);
  parts[2]++;
  return parts.join('.');
}
const versionFiles = ['package.json', 'package-lock.json', 'src-tauri/Cargo.toml', 'Cargo.lock'];
// Change only application version fields; dependency versions and formatting stay intact.
function rewriteVersion(file, source, reference) {
  const patterns = file.endsWith('.json')
    ? [/^(\s*"version"\s*:\s*")[^"]+(".*)$/m, ...(file === 'package-lock.json' ? [/(""\s*:\s*\{[^}]*?"version"\s*:\s*")[^"]+(")/] : [])]
    : [file === 'Cargo.lock' ? /(\[\[package\]\]\s+name = "cockpit-tools"\s+version = ")[^"]+(")/ : /(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (!match) throw new Error(`Missing application version in ${file}`);
    let wanted = reference;
    if (!/^\d+\.\d+\.\d+$/.test(reference)) {
      const base = reference.match(pattern);
      if (!base) throw new Error(`Missing upstream application version in ${file}`);
      wanted = base[0].slice(base[1].length, base[0].length - base[2].length);
    }
    source = source.replace(pattern, (_, prefix, suffix) => prefix + wanted + suffix);
  }
  return source;
}
function setApplicationVersion(root, releaseVersion) {
  for (const file of versionFiles) {
    const full = path.join(root, file);
    if (fs.existsSync(full)) fs.writeFileSync(full, rewriteVersion(file, fs.readFileSync(full, 'utf8'), version(releaseVersion)));
  }
  const full = path.join(root, 'src-tauri/tauri.conf.json');
  const cfg = JSON.parse(fs.readFileSync(full, 'utf8'));
  cfg.version = version(releaseVersion);
  fs.writeFileSync(full, JSON.stringify(cfg, null, 2) + '\n');
}
function retainedConfig(upstream, policy, expectedVersion) {
  if (upstream.version !== expectedVersion || !Array.isArray(upstream.app?.windows) ||
      !upstream.app.windows.some(w => w.label === 'main') || !upstream.bundle || !upstream.plugins?.updater) {
    throw new Error('Upstream Tauri configuration changed shape or version; manual review required');
  }
  upstream.productName = policy.productName;
  upstream.identifier = policy.identifier;
  upstream.app.windows.find(w => w.label === 'main').title = policy.productName;
  upstream.bundle.createUpdaterArtifacts = true;
  upstream.plugins.updater = { ...upstream.plugins.updater, pubkey: policy.pubkey, endpoints: [policy.endpoint] };
  return upstream;
}
function applyRelease(root, { previous, incoming, tag, policy }) {
  const wantedVersion = version(tag);
  const currentVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const previousVersion = JSON.parse(git(root, ['show', `${previous}:package.json`])).version;
  const releaseVersion = customerVersion(currentVersion, previousVersion, wantedVersion);
  if (git(root, ['status', '--porcelain'])) throw new Error('Synchronization requires a clean worktree');
  git(root, ['merge-base', '--is-ancestor', previous, incoming]);
  if (JSON.parse(git(root, ['show', `${incoming}:package.json`])).version !== wantedVersion) {
    throw new Error('Upstream release tag does not match package.json');
  }
  const config = retainedConfig(JSON.parse(git(root, ['show', `${incoming}:src-tauri/tauri.conf.json`])), policy, wantedVersion);
  // A customer-only release may already be ahead of the official version. Normalize
  // those fields to the consumed upstream baseline before the ordinary three-way merge.
  for (const file of versionFiles) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    fs.writeFileSync(full, rewriteVersion(file, fs.readFileSync(full, 'utf8'), git(root, ['show', `${previous}:${file}`], { trim: false })));
    git(root, ['add', '--', file]);
  }
  // Keep reviewed workflows and policy; do not import upstream release jobs or the deleted banner.
  const exclusions = ['.github/workflows/**', '.github/customer-*', 'scripts/customer-*',
    'CUSTOMER_RELEASE.md', 'src-tauri/tauri.conf.json', 'src/components/TopCenterPromoBanner.tsx',
    'src/pages/ApiKeyFunPage.*', 'src/components/apiKeyFun/**', 'src/components/layout/SideNavCampaign.css',
    // These customer checks must survive upstream test-suite cleanup.
    'src/components/PlatformLayoutModal.test.ts', 'src/hooks/useMainWindowNavigation.test.ts',
    'src/stores/usePlatformLayoutStore.test.ts', 'src/pages/App.qoderNavigation.test.ts',
    'src/pages/App.customerNavigation.test.ts', 'tests/helpers/reactHookHarness.ts'];
  const patch = git(root, ['diff', '--binary', '--full-index', previous, incoming, '--', '.',
    ...exclusions.map(p => `:(exclude)${p}`)], { trim: false });
  if (patch) {
    try {
      git(root, ['apply', '--3way', '--index', '--whitespace=nowarn', '-'], { input: patch });
    } catch (error) {
      // A failed patch (rather than a staged textual conflict) is never bypassed.
      if (/\berror:/m.test(error.message) || !resolveCustomerBoundaryConflicts(root, git)) throw error;
    }
  }
  fs.writeFileSync(path.join(root, 'src-tauri/tauri.conf.json'), JSON.stringify(config, null, 2) + '\n');
  setApplicationVersion(root, releaseVersion);
  fs.writeFileSync(path.join(root, '.github/customer-upstream.json'), JSON.stringify({ tag, commit: incoming }, null, 2) + '\n');
  // Failure dirties only the disposable runner worktree. Nothing is pushed or published.
  verify(root, { built: false });
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit', '-m', `Sync upstream ${tag} while preserving the customer distribution`]);
  return git(root, ['rev-parse', 'HEAD']);
}
async function api(url, { optional = false } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
  if (optional && r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub returned HTTP ${r.status}: ${url}`);
  return r.json();
}
function output(values) {
  const lines = Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join('');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, lines);
  console.log(JSON.stringify(values));
}
async function main(root) {
  const policy = JSON.parse(fs.readFileSync(path.join(root, '.github/customer-policy.json'), 'utf8'));
  const state = JSON.parse(fs.readFileSync(path.join(root, '.github/customer-upstream.json'), 'utf8'));
  const base = git(root, ['rev-parse', 'HEAD']);
  const current = verify(root, { built: false }).version;
  if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== `v${current}`) throw new Error('Release tag must match the package version');
  if (process.argv.includes('--manual')) return output({ ready: true, changed: false, expected_head: base, source_sha: base, version: current });
  if (process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY !== policy.repository) throw new Error('Wrong customer repository');
  const latest = await api(`https://api.github.com/repos/${policy.upstream}/releases/latest`);
  if (latest.draft || latest.prerelease) throw new Error('Upstream latest is not a stable release');
  const wanted = version(latest.tag_name);
  const releaseVersion = customerVersion(current, state.tag, wanted);
  git(root, ['fetch', '--no-tags', `https://github.com/${policy.upstream}.git`, `refs/tags/${latest.tag_name}`]);
  const incoming = git(root, ['rev-parse', 'FETCH_HEAD^{commit}']);
  if (compare(wanted, state.tag) === 0 && incoming !== state.commit) throw new Error('Previously consumed upstream tag was rewritten');
  const published = await api(`https://api.github.com/repos/${policy.repository}/releases/tags/v${releaseVersion}`, { optional: true });
  const required = [...platforms.flatMap(p => spec(p, releaseVersion).files), 'latest.json', 'SHA256SUMS.txt'];
  if (published && !published.draft && !published.prerelease && required.every(name => published.assets.some(a => a.name === name && a.state === 'uploaded'))) {
    if (incoming !== state.commit) throw new Error('Release exists but tracked upstream differs; manual review required');
    const manifestResponse = await fetch(`https://github.com/${policy.repository}/releases/download/v${releaseVersion}/latest.json`, { signal: AbortSignal.timeout(60000) });
    if (!manifestResponse.ok) throw new Error('Published update manifest could not be read');
    const manifest = await manifestResponse.json();
    if (manifest.version === releaseVersion && platforms.every(p => manifest.platforms?.[p]?.signature &&
      manifest.platforms[p].url === `https://github.com/${policy.repository}/releases/download/v${releaseVersion}/${spec(p, releaseVersion).payload}`)) {
      return output({ ready: false, changed: false, expected_head: base, source_sha: base, version: releaseVersion });
    }
  }
  if (published && !published.draft && incoming !== state.commit) throw new Error('Published version has a different upstream baseline');
  if (incoming === state.commit) return output({ ready: true, changed: false, expected_head: base, source_sha: base, version: releaseVersion });
  git(root, ['fetch', '--no-tags', `https://github.com/${policy.upstream}.git`, state.commit]);
  const sha = applyRelease(root, { previous: state.commit, incoming, tag: latest.tag_name, policy });
  output({ ready: true, changed: true, expected_head: base, version: releaseVersion, source_sha: sha });
}
if (require.main === module) main(path.resolve(__dirname, '..')).catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { git, version, compare, customerVersion, rewriteVersion, setApplicationVersion, retainedConfig, applyRelease };
