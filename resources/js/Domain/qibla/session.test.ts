import { afterEach, describe, expect, it, vi } from 'vitest';
import { startQibla, type QiblaState } from './session';

vi.mock('./declination', () => ({ magneticDeclination: () => 5 }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mockDevice(android = false) {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  const position = { coords: { latitude: 33.5138, longitude: 36.2765, accuracy: 20 } };
  const sensor = vi.fn<() => Promise<'granted' | 'denied'>>().mockResolvedValue('granted');
  const locate = vi.fn((resolve: (value: typeof position) => void) => resolve(position));
  const vibrate = vi.fn();
  const windowEvents = Object.assign(new EventTarget(), {
    isSecureContext: true,
    DeviceOrientationEvent: android ? {} : { requestPermission: sensor },
    screen: {},
    setTimeout,
    clearTimeout,
  });
  const documentEvents = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', windowEvents);
  vi.stubGlobal('document', documentEvents);
  vi.stubGlobal('navigator', {
    userAgent: android ? 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0.0.0 Mobile Safari/537.36' : '',
    vibrate,
    geolocation: { getCurrentPosition: locate },
  });

  const emit = (accuracy = 2) => windowEvents.dispatchEvent(Object.assign(new Event('deviceorientation'), {
    webkitCompassHeading: 160, webkitCompassAccuracy: accuracy, beta: 0, gamma: 0,
  }));
  const emitAbsolute = (alpha: number) => windowEvents.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), {
    absolute: true, alpha, beta: 0, gamma: 0,
  }));
  const visibility = (hidden: boolean) => {
    documentEvents.hidden = hidden;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
  };
  return { sensor, locate, vibrate, emit, emitAbsolute, visibility };
}

describe('Qibla session', () => {
  it('requests Safari access directly from start and keeps the bearing after denial', async () => {
    const { sensor, locate } = mockDevice();
    sensor.mockResolvedValue('denied');
    const update = vi.fn<(state: QiblaState) => void>();
    const stop = startQibla(update);
    expect(sensor).toHaveBeenCalledOnce();
    expect(locate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'ready', compass: { kind: 'denied' },
    })));
    stop();
  });

  it('vibrates once on stable alignment and clears the state on bad readings or hide', async () => {
    const { vibrate, emit, visibility } = mockDevice();
    const update = vi.fn<(state: QiblaState) => void>();
    const stop = startQibla(update);
    await vi.waitFor(() => {
      emit();
      expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
        compass: expect.objectContaining({ kind: 'live', aligned: false }),
      }));
    });
    await vi.advanceTimersByTimeAsync(500);
    emit();
    emit();
    expect(vibrate).toHaveBeenCalledOnce();
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', aligned: true }),
    }));
    emit(25);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', approximate: true, aligned: false }),
    }));
    await vi.advanceTimersByTimeAsync(600);
    emit(25);
    expect(vibrate).toHaveBeenCalledOnce();

    emit(-1);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ compass: { kind: 'calibration' } }));

    visibility(true);
    emit();
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ compass: { kind: 'paused' } }));
    visibility(false);
    emit();
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', aligned: false }),
    }));
    stop();
    update.mockClear();
    emit();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(update).not.toHaveBeenCalled();
  });

  it('drops location callbacks from a cancelled attempt', async () => {
    const { locate } = mockDevice();
    let finish = () => {};
    locate.mockImplementation((resolve) => {
      finish = () => resolve({ coords: { latitude: 33, longitude: 36, accuracy: 30 } });
    });
    const update = vi.fn();
    const stop = startQibla(update);
    await vi.waitFor(() => expect(locate).toHaveBeenCalledOnce());
    stop();
    update.mockClear();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(update).not.toHaveBeenCalled();
  });

  it('aligns and vibrates on Android absolute orientation without accuracy and pulses when approaching', async () => {
    const { vibrate, emitAbsolute } = mockDevice(true);

    const update = vi.fn<(state: QiblaState) => void>();
    const stop = startQibla(update);
    await vi.waitFor(() => {
      emitAbsolute(225);
      expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
        compass: expect.objectContaining({ kind: 'live', aligned: false }),
      }));
    });
    expect(vibrate).not.toHaveBeenCalled();

    emitAbsolute(210);
    emitAbsolute(210);
    emitAbsolute(210);
    emitAbsolute(210);
    expect(vibrate).toHaveBeenCalledWith(12);

    emitAbsolute(200);
    emitAbsolute(200);
    emitAbsolute(200);
    await vi.advanceTimersByTimeAsync(500);
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(12);
    emitAbsolute(200);
    expect(vibrate).toHaveBeenLastCalledWith([35, 50, 45]);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', aligned: true }),
    }));
    stop();
  });

  it.each([
    { platform: 'Safari', android: false },
    { platform: 'Android', android: true },
  ])('expires a stalled $platform compass without confirming alignment', async ({ android }) => {
    const { vibrate, emit, emitAbsolute } = mockDevice(android);
    const emitHeading = () => (android ? emitAbsolute(200) : emit());
    const update = vi.fn<(state: QiblaState) => void>();
    const stop = startQibla(update);
    await vi.waitFor(() => {
      emitHeading();
      expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
        compass: expect.objectContaining({ kind: 'live', aligned: false }),
      }));
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', aligned: false }),
    }));
    expect(vibrate).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ compass: { kind: 'interrupted' } }));

    emitHeading();
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      compass: expect.objectContaining({ kind: 'live', aligned: false }),
    }));
    await vi.advanceTimersByTimeAsync(500);
    emitHeading();
    expect(vibrate).toHaveBeenCalledExactlyOnceWith([35, 50, 45]);
    stop();
  });

  it.each([
    { hadHeading: false, kind: 'unavailable' },
    { hadHeading: true, kind: 'interrupted' },
  ])('reports $kind after a startup timeout', async ({ hadHeading, kind }) => {
    mockDevice();
    const update = vi.fn<(state: QiblaState) => void>();
    const stop = startQibla(update, hadHeading);
    await vi.waitFor(() => {
      expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
        compass: { kind: 'waiting' },
      }));
      expect(vi.getTimerCount()).toBeGreaterThan(0);
    });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ compass: { kind } }));
    stop();
  });
});
