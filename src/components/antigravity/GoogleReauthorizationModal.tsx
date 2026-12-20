import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, KeyRound, RefreshCw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Account } from '../../types/account';
import { useEscCloseTopmost } from '../../hooks/useEscClose';
import { browserErrorKey } from '../../services/authorizationBrowserService';
import * as service from '../../services/googleReauthorizationService';
import { ExternalAuthorizationAction } from '../authorization/ExternalAuthorizationAction';
import { ModalErrorMessage } from '../ModalErrorMessage';

interface Props {
  account: Account;
  accountLabel: string;
  onClose: () => void;
  onSaved: (account: Account) => void;
}

export function GoogleReauthorizationModal({ account, accountLabel, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);
  const pending = useRef(false);
  const requestId = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const cancelRequest = () => {
    const id = requestId.current;
    requestId.current = null;
    if (id) void service.cancelGoogleReauthorization(id).catch(() => {});
  };
  const close = () => {
    mounted.current = false;
    cancelRequest();
    onClose();
  };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelRequest(); };
  }, []);
  useEscCloseTopmost(true, close, dialogRef);

  const start = async (browserId: string | null) => {
    if (pending.current || saved || !mounted.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      id = await service.prepareGoogleReauthorization(account.id);
      if (!mounted.current) {
        await service.cancelGoogleReauthorization(id);
        return;
      }
      requestId.current = id;
      const result = await service.startGoogleReauthorization(id, browserId);
      // Refresh the account list even if the dialog closed as the save completed.
      onSaved(result);
      if (mounted.current) setSaved(result);
    } catch (reason) {
      if (!mounted.current) return;
      const code = String(reason).replace(/^Error:\s*/, '');
      setError(code.startsWith('GOOGLE_REAUTH_')
        ? t(`googleReauth.errors.${code}`, { defaultValue: t('googleReauth.failed') })
        : code.startsWith('AUTHORIZATION_BROWSER_') ? t(browserErrorKey(code))
        : t('googleReauth.failed'));
    } finally {
      if (id) void service.cancelGoogleReauthorization(id).catch(() => {});
      if (requestId.current === id) requestId.current = null;
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const copy = async () => {
    if (!saved) return;
    try {
      await navigator.clipboard.writeText(saved.token.refresh_token);
      if (mounted.current) { setCopied(true); setError(null); }
    } catch {
      if (mounted.current) setError(t('googleReauth.copyFailed'));
    }
  };

  return createPortal(
    <div className="modal-overlay account-add-modal-overlay">
      <div ref={dialogRef} className="modal-content ghcp-add-modal platform-account-add-modal"
        role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-header">
          <h2 id={titleId}>{t('googleReauth.title')}</h2>
          <button type="button" className="modal-close" onClick={close} aria-label={t('common.close')}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="oauth-reauthorization-target">
            <KeyRound size={16} /><strong>{accountLabel}</strong>
          </div>
          <p className="section-desc">{t('googleReauth.description')}</p>
          <ModalErrorMessage message={error} />
          {saved ? <>
            <div className="add-status success" role="status">
              <Check size={16} /><span>{t('googleReauth.success')}</span>
            </div>
            <button type="button" className="btn btn-primary btn-full" onClick={() => void copy()}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {t(copied ? 'common.copied' : 'googleReauth.copy')}
            </button>
            <p className="oauth-hint">{t('googleReauth.applyHint')}</p>
          </> : <>
            <ExternalAuthorizationAction platform="antigravity" accountId={account.id}
              label={t('googleReauth.start')} disabled={busy} onOpen={start} />
            {busy && <div className="add-status loading" role="status">
              <RefreshCw size={16} className="loading-spinner" /><span>{t('googleReauth.waiting')}</span>
            </div>}
          </>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={close}>
            {t(saved ? 'common.close' : 'common.cancel')}
          </button>
        </div>
      </div>
    </div>, document.body,
  );
}
