import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveConsoleGateState } from './console-state';
import type { NurAccountProfile } from '@/shared/nurdb-core';

const activeAccount: NurAccountProfile = {
  ownerSub: 'u_active',
  status: 'active',
  nurdbUuid: 'cg45giha',
  activatedAt: '2026-12-12T00:00:00.000Z',
  suspendedAt: null,
  deletedCount: 0,
};

const notActivatedAccount: NurAccountProfile = {
  ownerSub: 'u_new',
  status: 'not_activated',
  nurdbUuid: null,
  activatedAt: null,
  suspendedAt: null,
  deletedCount: 0,
};

test('resolveConsoleGateState stays in booting during session check and before workspace resolves for authenticated user', () => {
  // 1. Session still loading
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: true,
      userSub: null,
      loadedForUserSub: null,
      loadingConsole: false,
      account: null,
      projectCount: 0,
      errorMsg: null,
    }),
    'booting'
  );

  // 2. Frame-0 immediately after login: user exists, effect has not finished yet (loadingConsole is still false)
  // MUST remain 'booting' — NEVER flash 'activation' for an already-activated user!
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_active',
      loadedForUserSub: null,
      loadingConsole: false,
      account: null,
      projectCount: 0,
      errorMsg: null,
    }),
    'booting'
  );

  // 3. Switched user while previous user's loadedForUserSub is still in state
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_other',
      loadedForUserSub: 'u_active',
      loadingConsole: true,
      account: null,
      projectCount: 0,
      errorMsg: null,
    }),
    'booting'
  );
});

test('resolveConsoleGateState routes cleanly to sign_in, load_error, activation, and dashboard', () => {
  // Unauthenticated
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: null,
      loadedForUserSub: null,
      loadingConsole: false,
      account: null,
      projectCount: 0,
      errorMsg: null,
    }),
    'sign_in'
  );

  // Transient load error with no account must NOT falsely show Activation card
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_active',
      loadedForUserSub: 'u_active',
      loadingConsole: false,
      account: null,
      projectCount: 0,
      errorMsg: 'Koneksi ke layanan konsol terganggu.',
    }),
    'load_error'
  );

  // Truly unactivated user with 0 shared projects -> activation gate
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_new',
      loadedForUserSub: 'u_new',
      loadingConsole: false,
      account: notActivatedAccount,
      projectCount: 0,
      errorMsg: null,
    }),
    'activation'
  );

  // Unactivated collaborator who has shared projects -> dashboard
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_new',
      loadedForUserSub: 'u_new',
      loadingConsole: false,
      account: notActivatedAccount,
      projectCount: 1,
      errorMsg: null,
    }),
    'dashboard'
  );

  // Activated user with UUID -> dashboard
  assert.equal(
    resolveConsoleGateState({
      sessionLoading: false,
      userSub: 'u_active',
      loadedForUserSub: 'u_active',
      loadingConsole: false,
      account: activeAccount,
      projectCount: 0,
      errorMsg: null,
    }),
    'dashboard'
  );
});
