const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { git, compare, version, customerVersion, setApplicationVersion, applyRelease } = require('./customer-sync.cjs');
const { verify } = require('./customer-verify.cjs');
const { main: publish } = require('./customer-publish.cjs');
const { signedParts } = require('./customer-test-fixtures.cjs');
const boundaryRules = require('./customer-merge-rules.json');
const { resolveBoundary } = require('./customer-merge.cjs');

const policy = {
  repository: 'sunkaididi123/Coktools', upstream: 'jlcodes99/cockpit-tools', branch: 'customer',
  productName: 'Coktools', identifier: 'com.sunkaididi123.coktools', pubkey: 'CUSTOMER_PUBLIC_KEY',
  endpoint: 'https://github.com/sunkaididi123/Coktools/releases/latest/download/latest.json',
};
function write(root, file, value) {
  const full = path.join(root, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}
function scratch(t) {
  const prefix = path.join(os.tmpdir(), 'coktools-sync-test-');
  const root = fs.mkdtempSync(prefix);
  t.after(() => {
    const resolved = path.resolve(root);
    assert.ok(resolved.startsWith(path.resolve(prefix)) && resolved !== path.resolve(os.tmpdir()));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return root;
}
function config(v) {
  return { version: v, productName: policy.productName, identifier: policy.identifier,
    app: { windows: [{ label: 'main', title: 'Coktools' }] },
    bundle: { createUpdaterArtifacts: true }, plugins: { updater: { pubkey: policy.pubkey, endpoints: [policy.endpoint] } } };
}
function fixture(t, withBoundaryRules = false) {
  const root = scratch(t);
  git(root, ['init', '-b', 'upstream']);
  git(root, ['config', 'user.name', 'Customer automation test']);
  git(root, ['config', 'user.email', 'test@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  write(root, '.github/customer-policy.json', policy);
  write(root, '.github/workflows/customer-release.yml', 'trusted workflow\n');
  write(root, 'package.json', { version: '1.0.0' });
  write(root, 'package-lock.json', { version: '0.9.0', packages: { '': { version: '0.9.0' }, dependency: { version: '7.0.0' } } });
  write(root, 'src-tauri/Cargo.toml', '[package]\nname = "cockpit-tools"\nversion = "1.0.0"\n');
  write(root, 'Cargo.lock', '[[package]]\nname = "cockpit-tools"\nversion = "1.0.0"\n\n[[package]]\nname = "dependency"\nversion = "7.0.0"\n');
  write(root, 'src-tauri/tauri.conf.json', config('1.0.0'));
  write(root, 'src/App.tsx', 'export const App = () => null;\n');
  write(root, 'src/pages/SettingsGeneralPanel.tsx', 'export const Settings = () => null;\n');
  write(root, 'src/pages/SettingsPage.tsx', 'export const controller = {};\n');
  write(root, 'src/pages/SettingsPageView.tsx', 'export const About = () => null;\n');
  for (const file of ['src/components/layout/SideNav.tsx', 'src/pages/DashboardPage.tsx', 'src/components/PlatformLayoutModal.tsx', 'src/pages/settings/StartupPageSetting.tsx', 'src/types/navigation.ts']) {
    write(root, file, 'export const customerNavigation = {};\n');
  }
  write(root, 'src/locales/en.json', {});
  write(root, 'src-tauri/src/modules/config.rs', 'fn default_top_right_ad_visible() -> bool { false }\n');
  write(root, 'src-tauri/src/modules/announcement.rs', 'pub async fn get_top_right_ad_state() -> Result<TopRightAdState, String> { Ok(TopRightAdState { ad: None, ads: Vec::new() }) }\npub async fn force_refresh_top_right_ad() -> Result<TopRightAdState, String> { get_top_right_ad_state().await }\n');
  write(root, 'src/utils/updaterReleaseNotes.ts', `const url = 'https://github.com/${policy.repository}/releases/tag/v';\n`);
  write(root, 'src/components/PlatformLayoutModal.test.ts', 'customer layout regression\n');
  write(root, 'tests/helpers/reactHookHarness.ts', 'customer test harness\n');
  write(root, 'feature.txt', 'original feature\n');
  write(root, 'src/components/TopCenterPromoBanner.tsx', 'official banner v1\n');
  if (withBoundaryRules) for (const rule of boundaryRules) write(root, rule.file, '// before\n' + rule.base + '// after\n');
  git(root, ['add', '.']); git(root, ['commit', '-m', 'Upstream base']);
  const previous = git(root, ['rev-parse', 'HEAD']);
  git(root, ['checkout', '-b', 'customer']);
  git(root, ['rm', 'src/components/TopCenterPromoBanner.tsx']);
  if (withBoundaryRules) for (const rule of boundaryRules) write(root, rule.file, '// before\n' + rule.customer + '// after\n');
  write(root, '.github/customer-upstream.json', { tag: 'v1.0.0', commit: previous });
  git(root, ['add', '.']); git(root, ['commit', '-m', 'Customer policy']);
  return { root, previous, policy };
}
function upstreamRelease(root, v, mutate = () => {}) {
  git(root, ['checkout', 'upstream']);
  write(root, 'package.json', { version: v });
  const upstream = config(v);
  upstream.productName = 'Official'; upstream.identifier = 'official.app';
  upstream.plugins.updater.pubkey = 'OFFICIAL_KEY'; upstream.plugins.updater.endpoints = ['https://official.invalid'];
  upstream.bundle.newUpstreamOption = 'retained';
  write(root, 'src-tauri/tauri.conf.json', upstream);
  setApplicationVersion(root, v);
  write(root, 'feature.txt', `official feature ${v}\n`);
  write(root, 'src/components/TopCenterPromoBanner.tsx', `changed official banner ${v}\n`);
  write(root, '.github/workflows/upstream-publish.yml', 'upstream publisher must stay excluded\n');
  mutate(root);
  git(root, ['add', '.']); git(root, ['commit', '-m', `Upstream ${v}`]);
  const incoming = git(root, ['rev-parse', 'HEAD']);
  git(root, ['checkout', 'customer']);
  return incoming;
}

test('stable version comparison rejects prereleases and command-like tags', () => {
  assert.equal(compare('v1.10.0', '1.9.9'), 1);
  assert.equal(compare('1.0.0', '1.0.0'), 0);
  assert.equal(compare('1.0.0', '1.0.1'), -1);
  for (const tag of ['v1.2.3-rc.1', '--upload-pack=bad', 'v1.2.3\nready=true']) assert.throws(() => version(tag));
});
test('two consecutive upstream releases merge features while preserving identity and removing ads', t => {
  const f = fixture(t);
  let previous = f.previous;
  for (const v of ['1.0.1', '1.0.2']) {
    const incoming = upstreamRelease(f.root, v);
    applyRelease(f.root, { ...f, previous, incoming, tag: `v${v}` });
    assert.equal(fs.readFileSync(path.join(f.root, 'feature.txt'), 'utf8'), `official feature ${v}\n`);
    const cfg = JSON.parse(fs.readFileSync(path.join(f.root, 'src-tauri/tauri.conf.json')));
    assert.equal(cfg.plugins.updater.pubkey, policy.pubkey);
    assert.equal(cfg.bundle.newUpstreamOption, 'retained');
    assert.equal(fs.existsSync(path.join(f.root, 'src/components/TopCenterPromoBanner.tsx')), false);
    assert.equal(fs.existsSync(path.join(f.root, '.github/workflows/upstream-publish.yml')), false);
    assert.equal(git(f.root, ['status', '--porcelain']), '');
    previous = incoming;
  }
});
test('upstream test cleanup preserves the customer regression suite and harness', t => {
  const f = fixture(t);
  const incoming = upstreamRelease(f.root, '1.0.1', root => {
    fs.unlinkSync(path.join(root, 'src/components/PlatformLayoutModal.test.ts'));
    fs.unlinkSync(path.join(root, 'tests/helpers/reactHookHarness.ts'));
  });
  applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' });
  assert.equal(fs.readFileSync(path.join(f.root, 'src/components/PlatformLayoutModal.test.ts'), 'utf8'), 'customer layout regression\n');
  assert.equal(fs.readFileSync(path.join(f.root, 'tests/helpers/reactHookHarness.ts'), 'utf8'), 'customer test harness\n');
  assert.equal(verify(f.root, { built: false }).version, '1.0.1');
});

test('merge conflicts stop before committing a candidate', t => {
  const f = fixture(t);
  write(f.root, 'feature.txt', 'customer edit\n');
  git(f.root, ['add', '.']); git(f.root, ['commit', '-m', 'Independent customer change']);
  const before = git(f.root, ['rev-parse', 'HEAD']);
  const incoming = upstreamRelease(f.root, '1.0.1');
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }), /git apply failed/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']), before);
});
test('customer-only releases continue accepting consecutive official releases with increasing versions', t => {
  const f = fixture(t);
  setApplicationVersion(f.root, '1.0.3');
  git(f.root, ['add', '.']); git(f.root, ['commit', '-m', 'Customer-only revisions']);
  assert.equal(customerVersion('1.0.3', 'v1.0.0', 'v1.0.0'), '1.0.3');
  assert.throws(() => customerVersion('1.0.3', 'v1.0.1', 'v1.0.0'), /rollback/);
  let previous = f.previous;
  for (const [upstream, expected] of [['1.0.1', '1.0.4'], ['1.0.2', '1.0.5'], ['1.1.0', '1.1.0']]) {
    const incoming = upstreamRelease(f.root, upstream);
    applyRelease(f.root, { ...f, previous, incoming, tag: `v${upstream}` });
    assert.equal(verify(f.root, { built: false }).version, expected);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.root, '.github/customer-upstream.json'))).tag, `v${upstream}`);
    const lock = JSON.parse(fs.readFileSync(path.join(f.root, 'package-lock.json')));
    assert.equal(lock.version, expected);
    assert.equal(lock.packages[''].version, expected);
    assert.equal(lock.packages.dependency.version, '7.0.0');
    assert.ok(fs.readFileSync(path.join(f.root, 'Cargo.lock'), 'utf8').includes(`name = "cockpit-tools"\nversion = "${expected}"`));
    assert.ok(fs.readFileSync(path.join(f.root, 'Cargo.lock'), 'utf8').includes('name = "dependency"\nversion = "7.0.0"'));
    previous = incoming;
  }
});
test('an upstream change restoring About cards stops before committing a candidate', t => {
  const f = fixture(t);
  const incoming = upstreamRelease(f.root, '1.0.1', root => write(root, 'src/pages/SettingsPageView.tsx', '<div className="credits-list">restored cards</div>\n'));
  const before = git(f.root, ['rev-parse', 'HEAD']);
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }), /Removed About cards/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']), before);
});
test('a returning relay navigation entry stops before committing or publishing', t => {
  const f = fixture(t);
  const incoming = upstreamRelease(f.root, '1.0.1', root => write(root, 'src/components/layout/SideNav.tsx', 'const entry = "nav.apiRelay";\n'));
  const before = git(f.root, ['rev-parse', 'HEAD']);
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }), /Removed relay entry/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']), before);
});
test('a returning advertising setting stops before committing or publishing', t => {
  const f = fixture(t);
  const incoming = upstreamRelease(f.root, '1.0.1', root => write(root, 'src/pages/SettingsGeneralPanel.tsx', 'const setting = "settings.general.topRightAdVisible";\n'));
  const before = git(f.root, ['rev-parse', 'HEAD']);
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }));
  assert.equal(git(f.root, ['rev-parse', 'HEAD']), before);
});
test('changed upstream configuration shape is rejected without modifying customer source', t => {
  const f = fixture(t);
  const incoming = upstreamRelease(f.root, '1.0.1', root => write(root, 'src-tauri/tauri.conf.json', { version: '1.0.1' }));
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }), /configuration changed/);
  assert.equal(git(f.root, ['status', '--porcelain']), '');
});
test('source and compiled guards reject a replaced key and embedded advertisement', t => {
  const f = fixture(t);
  write(f.root, 'dist/assets/main.js', 'console.log("clean customer UI")');
  assert.equal(verify(f.root).checked, 1);
  write(f.root, 'dist/assets/main.js', 'const css = "top-center-promo-banner";');
  assert.throws(() => verify(f.root), /Promotion content remains/);
  write(f.root, 'dist/assets/main.js', 'clean');
  const cfg = config('1.0.0'); cfg.plugins.updater.pubkey = 'REPLACED';
  write(f.root, 'src-tauri/tauri.conf.json', cfg);
  assert.throws(() => verify(f.root));
});
function publicationFixture(t) {
  const f = fixture(t);
  write(f.root, 'dist/assets/main.js', 'clean');
  const signed = signedParts(f.root);
  const cfg = config('1.0.0'); cfg.plugins.updater.pubkey = signed.pubkey;
  write(f.root, 'src-tauri/tauri.conf.json', cfg);
  write(f.root, '.github/customer-policy.json', { ...policy, pubkey: signed.pubkey });
  write(f.root, 'scripts/customer-Mac-install.txt', 'Mac installation instructions');
  return f;
}
test('published versions are never overwritten', t => {
  const f = publicationFixture(t); const calls = [];
  assert.throws(() => publish(f.root, { runGh: args => { calls.push(args); return JSON.stringify({ isDraft: false }); } }), /already published/);
  assert.equal(calls.length, 1);
});
test('branch movement prevents publishing a stale candidate', t => {
  const f = publicationFixture(t); const calls = [];
  assert.throws(() => publish(f.root, {
    env: { SOURCE_CHANGED: 'true', EXPECTED_CUSTOMER_HEAD: 'a'.repeat(40) },
    runGh: args => { calls.push(args); return null; },
    runGit: args => args[0] === 'ls-remote' ? 'b'.repeat(40) + '\trefs/heads/customer' : 'c'.repeat(40),
  }), /branch moved/);
  assert.equal(calls.length, 1);
});
test('a draft becomes public only after all assets upload successfully', t => {
  const f = publicationFixture(t); const calls = [];
  assert.throws(() => publish(f.root, { runGh: args => {
    calls.push(args);
    if (args[0] === 'api') return null;
    if (args[1] === 'upload') throw new Error('Upload interrupted');
    return '';
  } }), /Upload interrupted/);
  assert.ok(calls.some(c => c[1] === 'create' && c.includes('--draft')));
  assert.equal(calls.some(c => c[1] === 'edit'), false);
});
test('a matching unpublished draft can resume upload and publication', t => {
  const f = publicationFixture(t); const calls = [];
  const sha = git(f.root, ['rev-parse', 'HEAD']);
  publish(f.root, { runGh: args => {
    calls.push(args);
    return args[0] === 'api' ? JSON.stringify({ draft: true, target_commitish: sha }) : '';
  } });
  assert.deepEqual(calls.slice(1).map(c => c[1]), ['upload', 'upload', 'upload', 'edit']);
});


test('reviewed boundary rules reject changed, duplicated and unrecognized content', () => {
  for (const rule of boundaryRules) {
    assert.equal(resolveBoundary(rule.file, rule.customer, rule.base, 'new feature\n' + rule.base), 'new feature\n' + rule.customer);
    assert.equal(resolveBoundary(rule.file, rule.customer, rule.base, rule.base + 'new feature\n'), rule.customer + 'new feature\n');
    assert.equal(resolveBoundary(rule.file, rule.customer + 'other edit', rule.base, rule.base + 'new\n'), null);
    assert.equal(resolveBoundary(rule.file, rule.customer, rule.base, rule.base.replace('const', 'let').replace('credits-list', 'new-cards') + 'new\n'), null);
    assert.equal(resolveBoundary(rule.file, rule.customer, rule.base, rule.base + rule.base), null);
    assert.equal(resolveBoundary('unreviewed.tsx', rule.customer, rule.base, rule.base + 'new\n'), null);
  }
});

test('real reviewed removals merge adjacent upstream features without restoring relay or About cards', t => {
  const f = fixture(t, true);
  const incoming = upstreamRelease(f.root, '1.0.1', root => {
    for (const [index, rule] of boundaryRules.entries()) {
      const source = index === 0 ? rule.base + 'const newLaunchFeature = true;\n' : '<NewDesktopCliSection />\n' + rule.base;
      write(root, rule.file, '// before\n' + source + '// after\n');
    }
  });
  applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' });
  assert.match(fs.readFileSync(path.join(f.root, boundaryRules[0].file), 'utf8'), /newLaunchFeature/);
  assert.match(fs.readFileSync(path.join(f.root, boundaryRules[1].file), 'utf8'), /NewDesktopCliSection/);
  assert.equal(verify(f.root, { built: false }).version, '1.0.1');
  assert.equal(git(f.root, ['status', '--porcelain']), '');
});

test('an unrelated conflict blocks even a reviewed boundary resolution', t => {
  const f = fixture(t, true);
  write(f.root, 'feature.txt', 'customer choice\n');
  git(f.root, ['add', '.']); git(f.root, ['commit', '-m', 'Independent feature change']);
  const before = git(f.root, ['rev-parse', 'HEAD']);
  const incoming = upstreamRelease(f.root, '1.0.1', root => {
    const rule = boundaryRules[0];
    write(root, rule.file, '// before\n' + rule.base + 'const anotherFeature = true;\n// after\n');
  });
  assert.throws(() => applyRelease(f.root, { ...f, incoming, tag: 'v1.0.1' }), /git apply failed/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']), before);
  assert.ok(git(f.root, ['diff', '--name-only', '--diff-filter=U']).includes('feature.txt'));
});
