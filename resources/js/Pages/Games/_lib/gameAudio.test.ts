import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Whether the browser takes the event being heard for a gesture. */
let gesture = false;
/** Whether the phone needs a moment after the gesture, until `wake`. */
let slow = false;
let made: FakeContext[] = [];

/** As a browser has it: it runs only if it was made or resumed in a gesture. */
class FakeContext {
  state = gesture && !slow ? 'running' : 'suspended';
  wake = (): void => undefined;
  constructor() {
    made.push(this);
  }
  resume(): Promise<void> {
    if (!gesture) return new Promise(() => undefined);
    return new Promise((done) => {
      this.wake = () => {
        this.state = 'running';
        done();
      };
      if (!slow) this.wake();
    });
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
  slow = false;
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

  it('takes a finger lifted from a tile that a swipe took away: its touchend never reaches the page', async () => {
    const { liveAudio, wakeOnGesture } = await open();
    wakeOnGesture();
    press('pointerdown', false);
    press('pointerup', true);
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

describe('a sound asked for before the phone is awake', () => {
  /** A phone that has just been touched and is still waking. */
  async function waking(): Promise<typeof import('./gameAudio')> {
    slow = true;
    const audio = await open();
    audio.wakeOnGesture();
    press('touchend', true);
    return audio;
  }

  it('is heard as soon as it is', async () => {
    const { whenAwake } = await waking();
    const sound = vi.fn();
    whenAwake(sound);
    expect(sound).not.toHaveBeenCalled();
    made[0].wake();
    await Promise.resolve();
    expect(sound).toHaveBeenCalledExactlyOnceWith(made[0]);
    press('touchend', true);
    await Promise.resolve();
    expect(sound).toHaveBeenCalledOnce();
  });

  it('is heard when a swipe asked for it, before the finger lifts', async () => {
    const { wakeOnGesture, whenAwake } = await open();
    wakeOnGesture();
    const sound = vi.fn();
    whenAwake(sound);
    press('touchend', true);
    await Promise.resolve();
    expect(sound).toHaveBeenCalledExactlyOnceWith(made[0]);
  });

  it('is forgotten when nobody would know any more what it was for', async () => {
    vi.useFakeTimers();
    const { whenAwake } = await waking();
    const sound = vi.fn();
    whenAwake(sound);
    vi.advanceTimersByTime(1_100);
    made[0].wake();
    await Promise.resolve();
    expect(sound).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('is forgotten when the player has left the page that asked for it', async () => {
    slow = true;
    const { wakeOnGesture, whenAwake } = await open();
    const leave = wakeOnGesture();
    press('touchend', true);
    const [horn, next] = [vi.fn(), vi.fn()];
    whenAwake(horn);
    leave();
    whenAwake(next);
    made[0].wake();
    await Promise.resolve();
    expect(horn).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it('is not heard if the player has muted the game', async () => {
    const { setMute, whenAwake } = await waking();
    const sound = vi.fn();
    whenAwake(sound);
    setMute(true);
    whenAwake(sound);
    made[0].wake();
    await Promise.resolve();
    expect(sound).not.toHaveBeenCalled();
  });

  it('is played at once when the phone is awake already', async () => {
    const { wakeOnGesture, whenAwake } = await open();
    wakeOnGesture();
    press('click', true);
    const sound = vi.fn();
    whenAwake(sound);
    expect(sound).toHaveBeenCalledExactlyOnceWith(made[0]);
  });
});
