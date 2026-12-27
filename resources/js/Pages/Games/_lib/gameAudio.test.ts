import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Whether the browser takes the event being heard for a gesture. */
let gesture = false;
let made: FakeContext[] = [];

/** As a browser has it: it runs only if it was made or resumed in a gesture. */
class FakeContext {
  state = gesture ? 'running' : 'suspended';
  constructor() {
    made.push(this);
  }
  resume(): Promise<void> {
    if (gesture) this.state = 'running';
    return Promise.resolve();
  }
}

let page: EventTarget;

function press(type: string, counts: boolean): void {
  gesture = counts;
  page.dispatchEvent(new Event(type));
  gesture = false;
}

/** The module as a page finds it, with no sound made yet. */
async function open(choice: string | null = null): Promise<typeof import('./gameAudio')> {
  vi.resetModules();
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', { AudioContext: FakeContext, localStorage: { getItem: () => choice, setItem: () => undefined } });
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('navigator', { userActivation: { get isActive() { return gesture; } } });
  const audio = await import('./gameAudio');
  audio.loadMute();
  return audio;
}

beforeEach(() => {
  made = [];
  page = new EventTarget();
  return () => vi.unstubAllGlobals();
});

describe('waking the sound', () => {
  it('takes one tap of a finger, which counts when it lifts and not when it lands', async () => {
    const { liveAudio, wakeOnGesture } = await open();
    wakeOnGesture();
    press('pointerdown', false);
    expect(made).toHaveLength(0);
    press('touchend', true);
    expect(liveAudio()).toBe(made[0]);
  });

  it.each(['pointerdown', 'click', 'keydown'])('takes a %s of a mouse, a screen reader or a keyboard', async (type) => {
    const { liveAudio, wakeOnGesture } = await open();
    wakeOnGesture();
    press(type, true);
    expect(liveAudio()).not.toBeNull();
  });

  it('happens again after the phone has put it to sleep', async () => {
    const { liveAudio, wakeOnGesture } = await open();
    wakeOnGesture();
    press('touchend', true);
    made[0].state = 'interrupted';
    expect(liveAudio()).toBeNull();
    press('touchend', true);
    expect(liveAudio()).toBe(made[0]);
    expect(made).toHaveLength(1);
  });

  it('leaves a muted game asleep, and a page that is gone', async () => {
    const muted = await open('1');
    muted.wakeOnGesture();
    press('touchend', true);
    const { wakeOnGesture } = await open();
    wakeOnGesture()();
    press('touchend', true);
    expect(made).toHaveLength(0);
  });
});
