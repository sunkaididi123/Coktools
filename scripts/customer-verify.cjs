const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
function verify(root, { built = true } = {}) {
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const policy = JSON.parse(read('.github/customer-policy.json'));
assert.equal(policy.repository, 'sunkaididi123/Coktools');
assert.equal(policy.upstream, 'jlcodes99/cockpit-tools');
const app = read('src/App.tsx');
assert.doesNotMatch(app, /TopCenterPromoBanner|useTopRightAdStore|topRightAdVisible/);
assert.doesNotMatch(app, /ApiKeyFunPage|apiKeyFunVault|['"]api-relay['"]/, 'Removed relay page must not return');
assert.equal(fs.existsSync(path.join(root, 'src/pages/ApiKeyFunPage.tsx')), false);
for (const file of ['src/components/layout/SideNav.tsx', 'src/pages/DashboardPage.tsx', 'src/components/PlatformLayoutModal.tsx', 'src/pages/settings/StartupPageSetting.tsx', 'src/types/navigation.ts']) {
  assert.doesNotMatch(read(file), /['"]api-relay['"]|nav\.apiRelay|API_RELAY_LAYOUT_ENTRY_ID|setApiRelaySidebarVisible|setApiRelayDashboardVisible/, `Removed relay entry remains in ${file}`);
}
assert.equal(fs.existsSync(path.join(root, 'src/components/TopCenterPromoBanner.tsx')), false);
assert.doesNotMatch(read('src/pages/SettingsGeneralPanel.tsx'), /topRightAdVisible|显示顶部推广/);
assert.doesNotMatch(read('src/pages/SettingsPage.tsx'), /setTopRightAdVisible|topRightAdVisible/);
assert.doesNotMatch(read('src/pages/SettingsPageView.tsx'), /credits-list|credit-item|settings\.about\.(?:author|github|sponsor|feedback)/, 'Removed About cards must not return');
const backend = read('src-tauri/src/modules/announcement.rs');
assert.match(backend, /pub async fn get_top_right_ad_state\(\)\s*->\s*Result<TopRightAdState, String>\s*\{\s*Ok\(TopRightAdState\s*\{\s*ad:\s*None,\s*ads:\s*Vec::new\(\)\s*\}\)\s*\}/);
assert.match(backend, /pub async fn force_refresh_top_right_ad\(\)\s*->\s*Result<TopRightAdState, String>\s*\{\s*get_top_right_ad_state\(\)\.await\s*\}/);
assert.match(read('src-tauri/src/modules/config.rs'), /fn default_top_right_ad_visible\(\)\s*->\s*bool\s*\{\s*false\s*\}/);
for (const file of fs.readdirSync(path.join(root, 'src/locales'))) {
  if (file.endsWith('.json')) assert.doesNotMatch(read('src/locales/' + file), /"topRightAdVisible(?:Desc)?"\s*:/);
}
const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
const version = JSON.parse(read('package.json')).version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(cfg.version, version);
assert.equal(cfg.identifier, policy.identifier);
assert.equal(cfg.productName, policy.productName);
assert.deepEqual(cfg.plugins.updater.endpoints, [policy.endpoint]);
assert.equal(cfg.plugins.updater.pubkey, policy.pubkey);
assert.equal(cfg.bundle.createUpdaterArtifacts, true);
assert.ok(read('src/utils/updaterReleaseNotes.ts').includes(`https://github.com/${policy.repository}/releases/tag/v`));
assert.doesNotMatch(read('src/utils/updaterReleaseNotes.ts'), /github\.com\/jlcodes99\/cockpit-tools\/releases/);
let checked = 0;
if (built) {
for (const file of fs.readdirSync(path.join(root, 'dist/assets'))) {
  if (!file.endsWith('.js')) continue;
  const source = read('dist/assets/' + file);
  assert.ok(!/topRightAdVisible|显示顶部推广|全局右上角广告位|top-center-promo-banner/.test(source), `Promotion content remains in ${file}`);
  assert.ok(!/["'](?:credits-list|credit-item)["']|settings\.about\.(?:author|github|sponsor|feedback)/.test(source), `Removed About cards remain in ${file}`);
  assert.ok(!/ApiKeyFunPage|apikey-fun-page|nav\.apiRelay|dashboard\.apiRelay|platformLayout\.apiRelayTrayDisabled|api-relay-campaign-badge/.test(source), `Removed relay module remains in ${file}`);
  checked++;
}
assert.ok(checked > 0, 'Production frontend must be built before verification');
}
return { version, checked };
}
if (require.main === module) {
  const result = verify(path.resolve(__dirname, '..'), { built: !process.argv.includes('--source-only') });
  console.log(`PASS: no top promotion, toggle, About cards or relay module; customer identity, signing key and updater preserved; ${result.checked} production JS assets checked.`);
}
module.exports = { verify };
