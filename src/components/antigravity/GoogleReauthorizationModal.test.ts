import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHookModule, settlePromises } from '../../../tests/helpers/reactHookHarness';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture() {
  const prepared = deferred<string>();
  const authorized = deferred<any>();
  const calls: unknown[][] = [];
  const saved: any[] = [];
  const clipboard: string[] = [];
  const External = () => null;
  const ErrorMessage = () => null;
  const account = { id: 'target', email: 'target@example.test', token: { refresh_token: 'old' } };
  const h = loadHookModule(new URL('./GoogleReauthorizationModal.tsx', import.meta.url), {
    'react-dom': { createPortal: (children: unknown) => children },
    'react-i18next': { useTranslation: () => ({ t: (key: string) => key }) },
    '../../hooks/useEscClose': { useEscCloseTopmost() {} },
    '../../services/authorizationBrowserService': { browserErrorKey: () => 'browser-error' },
    '../../services/googleReauthorizationService': {
      prepareGoogleReauthorization(id: string) { calls.push(['prepare', id]); return prepared.promise; },
      startGoogleReauthorization(id: string, browser: string | null) {
        calls.push(['start', id, browser]); return authorized.promise;
      },
      async cancelGoogleReauthorization(id: string) { calls.push(['cancel', id]); },
    },
    '../authorization/ExternalAuthorizationAction': { ExternalAuthorizationAction: External },
    '../ModalErrorMessage': { ModalErrorMessage: ErrorMessage },
  }, { document: { body: {} }, navigator: { clipboard: { async writeText(value: string) { clipboard.push(value); } } } });
  h.render(() => h.exports.GoogleReauthorizationModal({ account, accountLabel: account.email,
    onClose: () => calls.push(['close']), onSaved: (value: any) => saved.push(value) }));
  function elements(node: any): any[] {
    if (node == null || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(elements);
    return [node, ...elements(node.props?.children)];
  }
  const find = (predicate: (node: any) => boolean) => elements(h.flush()).find(predicate);
  return { h, calls, saved, clipboard, prepared, authorized, account, find,
    start: () => find(node => node.type === External).props.onOpen('chosen-browser'),
    close: () => find(node => node.props?.['aria-label'] === 'common.close').props.onClick(),
    error: () => find(node => node.type === ErrorMessage).props.message,
  };
}

test('fresh authorization is explicit, bound to the selected account, and copies only the new token', async t => {
  const f = fixture(); t.after(f.h.unmount);
  assert.deepEqual(f.calls, []);
  const pending = f.start();
  f.prepared.resolve('fresh-request'); await settlePromises();
  assert.deepEqual(f.calls, [['prepare', 'target'], ['start', 'fresh-request', 'chosen-browser']]);
  const newAccount = { ...f.account, token: { refresh_token: 'new-from-google' } };
  f.authorized.resolve(newAccount); await pending;
  assert.equal(f.saved[0].token.refresh_token, 'new-from-google');
  assert.deepEqual(f.clipboard, []);
  const copy = f.find(node => node.type === 'button' && Array.isArray(node.props.children)
    && node.props.children.includes('googleReauth.copy'));
  copy.props.onClick(); await settlePromises();
  assert.deepEqual(f.clipboard, ['new-from-google']);
  assert.equal(f.account.token.refresh_token, 'old');
});

test('missing or unchanged Google token errors never produce a success or expose the old token', async t => {
  for (const code of ['GOOGLE_REAUTH_MISSING_REFRESH_TOKEN', 'GOOGLE_REAUTH_UNCHANGED_REFRESH_TOKEN', 'GOOGLE_REAUTH_ACCOUNT_MISMATCH']) {
    const f = fixture(); t.after(f.h.unmount);
    const pending = f.start(); f.prepared.resolve('fresh'); await settlePromises();
    f.authorized.reject(code); await pending;
    assert.equal(f.error(), 'googleReauth.errors.' + code);
    assert.deepEqual(f.saved, []); assert.deepEqual(f.clipboard, []);
    assert.equal(f.find(node => node.props?.className === 'add-status success'), undefined);
  }
});

test('closing during preparation cancels the late session before a browser can open', async t => {
  const f = fixture(); t.after(f.h.unmount);
  const pending = f.start(); f.close(); f.prepared.resolve('late-session'); await pending;
  assert.equal(f.calls.some(call => call[0] === 'start'), false);
  assert.equal(f.calls.some(call => call[0] === 'cancel' && call[1] === 'late-session'), true);
  assert.deepEqual(f.saved, []);
});

test('closing an active authorization cancels only that request and ignores a late failure', async t => {
  const f = fixture(); t.after(f.h.unmount);
  const pending = f.start(); f.prepared.resolve('active-session'); await settlePromises();
  f.close(); f.authorized.reject('GOOGLE_REAUTH_CANCELLED'); await pending;
  assert.equal(f.calls.some(call => call[0] === 'cancel' && call[1] === 'active-session'), true);
  assert.deepEqual(f.saved, []);
});

test('rapid duplicate clicks do not create a second authorization', async t => {
  const f = fixture(); t.after(f.h.unmount);
  const pending = f.start(); await f.start();
  assert.equal(f.calls.filter(call => call[0] === 'prepare').length, 1);
  f.prepared.resolve('one-session'); await settlePromises();
  f.authorized.reject('GOOGLE_REAUTH_TIMEOUT'); await pending;
  assert.equal(f.calls.filter(call => call[0] === 'start').length, 1);
});
