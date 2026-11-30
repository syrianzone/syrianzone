import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The shared player's ownership invariant: audio never plays without an owner
// (`source`). The mini player follows the owner, so ownerless audio is audio
// the visitor can hear and cannot see or stop — which is what happened when
// stop() landed while a surah file was still loading: the pending seek fired
// on `loadedmetadata` and started the recitation again with source null.

vi.mock('@/Domain/quran/mp3quran', () => ({
  fetchSurahs: vi.fn(async () => [{ number: 1, code: '001', ayah_count: 7 }]),
  getSurah: vi.fn(async () => ({ files: {}, timings: ['ayah'] })),
  getAyahTimings: vi.fn(async () => ({ ayahs: [[1, 0, 4000], [2, 4000, 8000]] })),
  getWordTimings: vi.fn(async () => ({ words: [] })),
  getLetterTimings: vi.fn(async () => ({ letters: [] })),
}));

vi.mock('@/Domain/quran/quranAudio', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./quranAudio')>()),
  pickAudioTier: () => 'https://audio.test/001.mp3',
}));

/** Just enough of HTMLAudioElement: src as an attribute, play/pause events. */
class FakeAudio extends EventTarget {
  static last: FakeAudio | null = null;
  preload = '';
  volume = 1;
  currentTime = 0;
  paused = true;
  private source = '';

  constructor() {
    super();
    FakeAudio.last = this;
  }

  get src() {
    return this.source;
  }

  set src(value: string) {
    this.source = value;
  }

  getAttribute(name: string) {
    return name === 'src' && this.source ? this.source : null;
  }

  removeAttribute(name: string) {
    if (name === 'src') this.source = '';
  }

  load() {
    // A load with no source empties the element (it was playing or loading).
    if (!this.source) {
      this.paused = true;
      this.dispatchEvent(new Event('emptied'));
    }
  }

  play() {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    // A 'play' listener may have paused it again (the ownership guard).
    if (!this.paused) this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
}

const handlers = new Map<string, () => void>();

/** Same-origin tabs, in one process: every channel of a name hears the others. */
class FakeChannel {
  static open: FakeChannel[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  received: unknown[] = [];

  constructor(public name: string) {
    FakeChannel.open.push(this);
  }

  postMessage(data: unknown) {
    for (const other of FakeChannel.open) {
      if (other === this || other.name !== this.name) continue;
      other.received.push(data);
      other.onmessage?.({ data });
    }
  }

  close() {
    FakeChannel.open = FakeChannel.open.filter((c) => c !== this);
  }
}

beforeAll(() => {
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  vi.stubGlobal('navigator', {
    mediaSession: {
      metadata: null,
      playbackState: 'none',
      setActionHandler: (action: string, handler: () => void) => handlers.set(action, handler),
    },
  });
  vi.stubGlobal('MediaMetadata', class {
    constructor(public init: unknown) {}
  });
});

/** Let queued promise callbacks (queue, surah, timings) run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function startRadio() {
  const { useQuranPlayer } = await import('./quranPlayer');
  useQuranPlayer.getState().playContinuous();
  await flush();
  await flush();
  return { useQuranPlayer, el: FakeAudio.last! };
}

afterEach(async () => {
  const { useQuranPlayer } = await import('./quranPlayer');
  useQuranPlayer.getState().stop();
});

describe('quranPlayer ownership', () => {
  it('does not start when stopped while the surah file was loading', async () => {
    const { useQuranPlayer, el } = await startRadio();
    expect(el.src).toBe('https://audio.test/001.mp3'); // loading, seek pending

    useQuranPlayer.getState().stop();
    el.dispatchEvent(new Event('loadedmetadata')); // the file arrives after the stop

    expect(el.paused).toBe(true);
    expect(useQuranPlayer.getState()).toMatchObject({ playing: false, source: null, current: null });
  });

  it('drops the source on stop, so the download is abandoned', async () => {
    const { useQuranPlayer, el } = await startRadio();
    useQuranPlayer.getState().stop();
    expect(el.getAttribute('src')).toBeNull();
  });

  it('pauses audio that something else starts without an owner', async () => {
    const { useQuranPlayer, el } = await startRadio();
    useQuranPlayer.getState().stop();

    void el.play(); // e.g. a late promise or the browser resuming

    expect(el.paused).toBe(true);
    expect(useQuranPlayer.getState().playing).toBe(false);
  });

  it('ignores a start that was stopped before its queue was ready', async () => {
    const { useQuranPlayer } = await import('./quranPlayer');
    useQuranPlayer.getState().playReader({ surah: 1, ayah: 1 });
    useQuranPlayer.getState().stop(); // before ensureQueue resolves
    await flush();
    await flush();

    expect(useQuranPlayer.getState()).toMatchObject({ source: null, current: null, loading: false });
  });

  it('shows loading from the first tap, before the queue arrives', async () => {
    const { useQuranPlayer } = await import('./quranPlayer');
    useQuranPlayer.getState().playContinuous();
    expect(useQuranPlayer.getState()).toMatchObject({ source: 'continuous', loading: true });
  });

  it('never lets a lock-screen pause start playback', async () => {
    const { useQuranPlayer, el } = await startRadio();
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(useQuranPlayer.getState().playing).toBe(true);

    handlers.get('pause')!();
    expect(useQuranPlayer.getState().playing).toBe(false);

    handlers.get('pause')!(); // a second pause from the OS while already paused
    expect(useQuranPlayer.getState().playing).toBe(false);
    expect(el.paused).toBe(true);

    handlers.get('play')!();
    expect(el.paused).toBe(false);
  });

  it('clears the lock-screen entry on stop', async () => {
    const { useQuranPlayer } = await startRadio();
    useQuranPlayer.getState().stop();
    const session = (globalThis.navigator as unknown as { mediaSession: { metadata: unknown; playbackState: string } }).mediaSession;
    expect(session.metadata).toBeNull();
    expect(session.playbackState).toBe('none');
  });
});

describe('one recitation at a time', () => {
  it('tells the other tabs when it starts playing', async () => {
    const otherTab = new FakeChannel('sz-quran-player');
    const { el } = await startRadio();
    el.dispatchEvent(new Event('loadedmetadata'));

    expect(el.paused).toBe(false);
    expect(otherTab.received).toContainEqual(expect.objectContaining({ type: 'playing' }));
    otherTab.close();
  });

  it('pauses (not stops) when another tab starts playing', async () => {
    const { useQuranPlayer, el } = await startRadio();
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(el.paused).toBe(false);

    const otherTab = new FakeChannel('sz-quran-player');
    otherTab.postMessage({ type: 'playing', from: 'another-tab' });

    expect(el.paused).toBe(true);
    expect(useQuranPlayer.getState()).toMatchObject({ playing: false, source: 'continuous' });
    otherTab.close();
  });

  // Last: it loads a second copy of the module (what a dev hot reload does).
  it('silences the previous element when another copy of the player starts', async () => {
    const first = await startRadio();
    first.el.dispatchEvent(new Event('loadedmetadata'));
    expect(first.el.paused).toBe(false);

    vi.resetModules();
    const second = await startRadio();
    expect(second.el).not.toBe(first.el);

    // The old element was paused and emptied, and it may never sound again;
    // its copy of the store no longer claims to be playing.
    expect(first.el.paused).toBe(true);
    expect(first.useQuranPlayer.getState().playing).toBe(false);
    expect(first.el.getAttribute('src')).toBeNull();
    void first.el.play();
    expect(first.el.paused).toBe(true);

    second.el.dispatchEvent(new Event('loadedmetadata'));
    expect(second.el.paused).toBe(false);
  });
});
