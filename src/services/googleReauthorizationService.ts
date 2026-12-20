import { invoke } from '@tauri-apps/api/core';
import type { Account } from '../types/account';

export function prepareGoogleReauthorization(accountId: string): Promise<string> {
  return invoke('prepare_google_reauthorization', { accountId });
}

export function startGoogleReauthorization(requestId: string, browserId: string | null): Promise<Account> {
  return invoke('start_google_reauthorization', { requestId, browserId });
}

export function cancelGoogleReauthorization(requestId: string): Promise<void> {
  return invoke('cancel_google_reauthorization', { requestId });
}
