const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('src/App.tsx');
assert.doesNotMatch(app, /TopCenterPromoBanner|useTopRightAdStore|topRightAdVisible/);
assert.doesNotMatch(read('src/pages/SettingsGeneralPanel.tsx'), /topRightAdVisible|显示顶部推广/);
const backend = read('src-tauri/src/modules/announcement.rs');
const handler = backend.slice(backend.indexOf('pub async fn get_top_right_ad_state()'), backend.indexOf('pub async fn get_sponsor_module_state()'));
assert.match(handler, /ad: None, ads: Vec::new\(\)/);
assert.doesNotMatch(handler, /load_announcements_raw|config::get_user_config/);
const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
assert.equal(cfg.identifier, 'com.sunkaididi123.coktools');
assert.deepEqual(cfg.plugins.updater.endpoints, ['https://github.com/sunkaididi123/Coktools/releases/latest/download/latest.json']);
assert.ok(cfg.plugins.updater.pubkey);
assert.equal(cfg.bundle.createUpdaterArtifacts, true);
let checked = 0;
for (const file of fs.readdirSync(path.join(root, 'dist/assets'))) {
  if (!file.endsWith('.js')) continue;
  const source = read('dist/assets/' + file);
  assert.ok(!/topRightAdVisible|显示顶部推广|全局右上角广告位|top-center-promo-banner/.test(source), `Promotion content remains in ${file}`);
  checked++;
}
assert.ok(checked > 0, 'Production frontend must be built before verification');
console.log(`PASS: ${checked} production JS assets contain no top promotion UI or toggle; customer updater configured.`);
