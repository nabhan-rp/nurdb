import type { NurAccountProfile } from '@/shared/nurdb-core';

export type ConsoleGateState =
  | 'booting'
  | 'sign_in'
  | 'load_error'
  | 'activation'
  | 'dashboard';

export interface ConsoleGateInput {
  sessionLoading: boolean;
  userSub: string | null;
  loadedForUserSub: string | null;
  loadingConsole: boolean;
  account: NurAccountProfile | null;
  projectCount: number;
  errorMsg: string | null;
}

/**
 * Pure state machine deciding which top-level console view to render.
 *
 * Guarantees that an authenticated user whose `/api/vaults` account status has
 * not finished loading ALWAYS stays in `'booting'` — eliminating any 1-frame or
 * 1-second flash of the Activation card before D1 returns their `nurdb_uuid`.
 */
export function resolveConsoleGateState(input: ConsoleGateInput): ConsoleGateState {
  if (input.sessionLoading) {
    return 'booting';
  }
  if (!input.userSub) {
    return 'sign_in';
  }
  if (input.loadingConsole && !input.account) {
    return 'booting';
  }
  if (input.loadedForUserSub !== input.userSub) {
    return 'booting';
  }
  if (!input.account && input.errorMsg) {
    return 'load_error';
  }
  if (
    (!input.account ||
      input.account.status === 'not_activated' ||
      !input.account.nurdbUuid) &&
    input.projectCount === 0
  ) {
    return 'activation';
  }
  return 'dashboard';
}
