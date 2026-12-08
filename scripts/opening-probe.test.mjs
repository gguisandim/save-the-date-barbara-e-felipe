import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlaybackProbe } from '../lib/opening-video.ts';
const playing = (currentTime, props = {}) => ({ currentTime, readyState: 3, paused: false, seeking: false, ended: false, ...props });
test('loading, paused or stalled video never releases the loader', () => {
  const probe = createPlaybackProbe();
  for (const t of [0, 0, 0, 1, 2, 3]) assert.equal(probe.sample(playing(t, { paused: true })), false);
  for (let i = 0; i < 10; i++) assert.equal(probe.sample(playing(0)), false);
});
test('actual time progression releases only after threshold', () => {
  const probe = createPlaybackProbe();
  assert.equal(probe.sample(playing(0)), false);
  assert.equal(probe.sample(playing(.06)), false);
  assert.equal(probe.sample(playing(.13)), true);
});
test('buffering, seek and loop reset proof', () => {
  const probe = createPlaybackProbe();
  for (const invalid of [{ readyState: 1 }, { seeking: true }, { paused: true }, { ended: true }]) {
    probe.sample(playing(0));
    assert.equal(probe.sample(playing(.15, invalid)), false);
    assert.equal(probe.sample(playing(.16)), false);
    probe.reset();
  }
  probe.sample(playing(9.99));
  assert.equal(probe.sample(playing(0)), false);
  assert.equal(probe.sample(playing(4)), false);
  assert.equal(probe.sample(playing(4.15)), true);
});
