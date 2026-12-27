import { describe, expect, it } from 'vitest';
import { Desk } from '../microbus/desk';
import { HOUSE_SOUNDS, playIn } from './houseSounds';
import { Hum } from './hum';
import { Radio } from './radio';
import { PEOPLE } from './talk';

/** An audio context that only counts: every node takes anything, and what starts has to stop. */
function fakeAudio(): { audio: AudioContext; started: () => number; stopped: () => number; clock: { now: number } } {
  let started = 0;
  let stopped = 0;
  const clock = { now: 0 };
  const param = (): object => {
    const checked = (value: number): void => expect(Number.isFinite(value)).toBe(true);
    return {
      value: 0,
      setValueAtTime: checked,
      linearRampToValueAtTime: checked,
      exponentialRampToValueAtTime: (value: number): void => expect(value).toBeGreaterThan(0),
      setTargetAtTime: checked,
      cancelScheduledValues: () => undefined,
    };
  };
  const node = (): object => {
    const params = new Map<string, object>();
    return new Proxy({} as Record<string, unknown>, {
      get: (own, key: string) => {
        if (key in own) return own[key];
        if (key === 'connect') return (to: unknown) => to;
        if (key === 'start') return () => void started++;
        if (key === 'stop') return () => void stopped++;
        if (!params.has(key)) params.set(key, param());
        return params.get(key);
      },
    });
  };
  const audio = new Proxy({} as Record<string, unknown>, {
    get: (_, key: string) => {
      if (key === 'currentTime') return clock.now;
      if (key === 'sampleRate') return 8_000;
      if (key === 'createBuffer') return (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length), duration: length / 8_000 });
      return key.startsWith('create') ? node : {};
    },
  });
  return { audio: audio as unknown as AudioContext, started: () => started, stopped: () => stopped, clock };
}

describe('the sounds of the house', () => {
  it.each(HOUSE_SOUNDS)('%s is heard, and ends', (name) => {
    const { audio, started, stopped } = fakeAudio();
    playIn(new Desk(audio), name);
    expect(started()).toBeGreaterThan(0);
    expect(stopped()).toBe(started());
  });

  it('gives everybody a voice', () => {
    for (const who of PEOPLE) {
      const { audio, started } = fakeAudio();
      playIn(new Desk(audio), 'voice', { who });
      expect(started()).toBeGreaterThan(0);
    }
  });

  it('stops everything that hums when the page is left', () => {
    const { audio, started, stopped } = fakeAudio();
    const hum = new Hum(new Desk(audio));
    hum.hear(new Set(['mains', 'washer']));
    hum.stop();
    expect(started()).toBeGreaterThan(0);
    expect(stopped()).toBe(started());
  });

  it('plays the radio only while there is power', () => {
    const { audio, started, clock } = fakeAudio();
    const radio = new Radio(new Desk(audio));
    const listen = (seconds: number, wanted: number): number => {
      const before = started();
      for (let i = 0; i < seconds * 50; i++) {
        clock.now += 0.02;
        radio.play(wanted);
      }
      return started() - before;
    };
    expect(listen(2, 0)).toBe(0);
    expect(listen(3, 1)).toBeGreaterThan(20);
    listen(2, 0);
    expect(listen(3, 0)).toBe(0);
  });
});
