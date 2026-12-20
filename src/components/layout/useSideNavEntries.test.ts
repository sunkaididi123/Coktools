import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHookModule } from '../../../tests/helpers/reactHookHarness';

for (const mode of ['classic', 'compact']) {
  test(`customer ${mode} sidebar ignores old relay preferences and retains available platform entries`, t => {
    const layout = { orderedEntryIds: ['platform:antigravity', 'api-relay', 'platform:codex', 'platform:orca'],
      hiddenEntryIds: [], sidebarEntryIds: ['platform:antigravity'], platformGroups: [],
      apiRelaySidebarVisible: true, apiRelayEntryOrder: 0 };
    const h = loadHookModule(new URL('./useSideNavEntries.ts', import.meta.url), {
      'react-i18next': { useTranslation: () => ({ t: (key: string) => key }) },
      '../../types/platform': { isMenuVisiblePlatform: () => true },
      '../../stores/usePlatformLayoutStore': {
        usePlatformLayoutStore: () => layout,
        parsePlatformEntryId: (id: string) => id.startsWith('platform:') ? id.slice(9) : null,
        parseGroupEntryId: () => null,
      },
      '../../stores/useSideNavLayoutStore': {
        useSideNavLayoutStore: (selector: (state: unknown) => unknown) => selector({ mode, classicPlatformSections: null }),
      },
      '../../stores/useRemoteConfigStore': {
        useRemoteConfigStore: (selector: (state: unknown) => unknown) => selector({ hiddenPlatformIds: ['orca'] }),
      },
      '../../utils/platformMeta': { getPlatformLabel: (id: string) => id },
    });
    t.after(h.unmount);
    const result = h.render(() => h.exports.useSideNavEntries());
    assert.equal(result.sidebarMenuEntries.map((entry: any) => entry.id).join(','), 'platform:antigravity');
    assert.equal(result.moreMenuEntries.map((entry: any) => entry.id).join(','), 'platform:codex');
    assert.equal(result.sidebarMenuEntryIdSet.has('api-relay'), false);
  });
}
