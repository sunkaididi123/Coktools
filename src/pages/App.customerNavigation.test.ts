import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { isMainWindowNavigablePage, isPageAvailable } from '../types/navigation';

test('legacy relay startup preferences and saved pages fall back safely after upgrade', () => {
  const source = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set(['RENDERABLE_PAGE_VALUES', 'RENDERABLE_PAGE_SET', 'normalizeStoredActivePage', 'normalizeStartupPagePreference']);
  const selected = source.statements.filter(node => {
    if (ts.isFunctionDeclaration(node)) return !!node.name && names.has(node.name.text);
    return ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => ts.isIdentifier(decl.name) && names.has(decl.name.text));
  });
  const script = ts.transpileModule(selected.map(node => node.getText(source)).join('\n') + '\n({ normalizeStoredActivePage, normalizeStartupPagePreference });', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const functions = vm.runInNewContext(script, { isPageAvailable, resolveAntigravityStartupTarget: () => null });
  assert.equal(functions.normalizeStoredActivePage('api-relay'), null);
  assert.equal(functions.normalizeStartupPagePreference(' API-RELAY '), 'last');
  assert.equal(isMainWindowNavigablePage('api-relay'), false);
  for (const page of ['dashboard', 'codex', 'claude', 'settings']) {
    assert.equal(functions.normalizeStoredActivePage(page), page);
    assert.equal(functions.normalizeStartupPagePreference(page), page);
    assert.equal(isMainWindowNavigablePage(page), true);
  }
});
