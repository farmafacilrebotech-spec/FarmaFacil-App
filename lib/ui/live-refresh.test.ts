/**
 * npm run test:live-refresh
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LIVE_REFRESH_FOCUS_DEBOUNCE_MS,
  LIVE_REFRESH_IDLE_AFTER_MS,
  LIVE_REFRESH_IDLE_INTERVAL_MS,
  resolveLiveRefreshIntervalMs,
  shouldAcceptLiveRefreshTick,
  shouldRunLiveRefresh,
} from './live-refresh.ts';

describe('live-refresh policy', () => {
  it('solo refresca con pestaña visible y enabled', () => {
    assert.equal(
      shouldRunLiveRefresh({ visibilityState: 'visible', enabled: true }),
      true
    );
    assert.equal(
      shouldRunLiveRefresh({ visibilityState: 'hidden', enabled: true }),
      false
    );
    assert.equal(
      shouldRunLiveRefresh({ visibilityState: 'visible', enabled: false }),
      false
    );
  });

  it('debounce evita doble tick focus+visibility', () => {
    const t0 = 1_000_000;
    assert.equal(
      shouldAcceptLiveRefreshTick({
        nowMs: t0,
        lastAcceptedMs: 0,
      }),
      true
    );
    assert.equal(
      shouldAcceptLiveRefreshTick({
        nowMs: t0 + LIVE_REFRESH_FOCUS_DEBOUNCE_MS - 1,
        lastAcceptedMs: t0,
      }),
      false
    );
    assert.equal(
      shouldAcceptLiveRefreshTick({
        nowMs: t0 + LIVE_REFRESH_FOCUS_DEBOUNCE_MS,
        lastAcceptedMs: t0,
      }),
      true
    );
  });

  it('intervalo adaptativo alarga en idle y respeta base con actividad', () => {
    const now = 2_000_000;
    assert.equal(
      resolveLiveRefreshIntervalMs({
        baseIntervalMs: 12_000,
        adaptive: true,
        lastActivityMs: now - 1_000,
        nowMs: now,
      }),
      12_000
    );
    assert.equal(
      resolveLiveRefreshIntervalMs({
        baseIntervalMs: 12_000,
        adaptive: true,
        lastActivityMs: now - LIVE_REFRESH_IDLE_AFTER_MS - 1,
        nowMs: now,
      }),
      LIVE_REFRESH_IDLE_INTERVAL_MS
    );
    assert.equal(
      resolveLiveRefreshIntervalMs({
        baseIntervalMs: null,
        lastActivityMs: now,
        nowMs: now,
      }),
      null
    );
  });
});
