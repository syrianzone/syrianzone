import { checkAlignment, UNALIGNED } from './alignment';
import { MAX_BEARING_UNCERTAINTY, normalizeDegrees, qiblaBearing, signedTurn, type QiblaPosition } from './bearing';
import { requestOrientation, smoothHeading, subscribeOrientation, type CompassReading } from './orientation';

type LocationError = 'insecure' | 'unavailable' | 'denied' | 'timeout';
type Bearing = NonNullable<ReturnType<typeof qiblaBearing>>;

export type CompassState =
  | { kind: 'waiting' | 'unavailable' | 'denied' | 'posture' | 'calibration' | 'unverified' | 'paused' }
  | { kind: 'live'; turn: number; approximate: boolean; aligned: boolean };

export type QiblaState =
  | { kind: 'idle' | 'locating' | 'ambiguous' }
  | { kind: 'error'; reason: LocationError }
  | { kind: 'ready'; position: QiblaPosition; bearing: Bearing; compass: CompassState };

const STARTUP_TIMEOUT = 4_000;
const APPLE_SAMPLE_TIMEOUT = 1_500;
const MAX_ALIGNMENT_HEADING_ERROR = 20;

function locate(): Promise<QiblaPosition | LocationError> {
  if (!navigator.geolocation) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (error) => {
        if (error.code === 1) resolve('denied');
        else if (error.code === 3) resolve('timeout');
        else resolve('unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  });
}

function watchCompass(
  bearing: Bearing,
  declination: number,
  onState: (state: CompassState) => void,
): () => void {
  let unsubscribe: (() => void) | undefined;
  let timer: number | undefined;
  let alignTimer: number | undefined;
  let heading: number | null = null;
  let alignment = UNALIGNED;
  let lastReadingAt: number | null = null;
  let nearNotified = false;

  const reset = (state: CompassState) => {
    window.clearTimeout(timer);
    window.clearTimeout(alignTimer);
    heading = null;
    alignment = UNALIGNED;
    lastReadingAt = null;
    nearNotified = false;
    onState(state);
  };

  const onReading = (reading: CompassReading) => {
    window.clearTimeout(timer);
    window.clearTimeout(alignTimer);
    if (reading.kind !== 'heading') {
      reset({ kind: reading.kind });
      return;
    }

    const time = performance.now();
    const magnetic = reading.degrees;
    if (lastReadingAt !== null && time - lastReadingAt > APPLE_SAMPLE_TIMEOUT) {
      heading = null;
      alignment = UNALIGNED;
      nearNotified = false;
    }
    lastReadingAt = time;
    heading = smoothHeading(heading, magnetic);
    const turn = signedTurn(normalizeDegrees(heading + declination), bearing.degrees);
    const accuracyLow = reading.accuracy !== null && reading.accuracy > MAX_ALIGNMENT_HEADING_ERROR;
    const approximate = reading.accuracy === null || accuracyLow
      || bearing.uncertainty > MAX_BEARING_UNCERTAINTY;
    const reliable = !accuracyLow && bearing.uncertainty <= MAX_BEARING_UNCERTAINTY
      && Math.abs(signedTurn(heading, magnetic)) <= 6;
    const wasAligned = alignment.aligned;
    alignment = checkAlignment(alignment, turn, reliable, time);
    onState({ kind: 'live', turn, approximate, aligned: alignment.aligned });

    const absTurn = Math.abs(turn);
    if (alignment.aligned && !wasAligned) {
      nearNotified = true;
      navigator.vibrate?.([35, 50, 45]);
    } else if (reliable && !alignment.aligned) {
      if (alignment.nearSince !== null) {
        const remaining = Math.max(0, 500 - (time - alignment.nearSince));
        alignTimer = window.setTimeout(() => {
          if (alignment.aligned || alignment.nearSince === null) return;
          alignment = { nearSince: alignment.nearSince, aligned: true };
          nearNotified = true;
          onState({ kind: 'live', turn, approximate, aligned: true });
          navigator.vibrate?.([35, 50, 45]);
        }, remaining);
      } else if (absTurn <= 15 && absTurn > 5 && !nearNotified) {
        nearNotified = true;
        navigator.vibrate?.(12);
      } else if (absTurn > 22) {
        nearNotified = false;
      }
    }

    if (reading.accuracy !== null) {
      timer = window.setTimeout(() => reset({ kind: 'unavailable' }), APPLE_SAMPLE_TIMEOUT);
    }
  };

  const pause = () => {
    unsubscribe?.();
    unsubscribe = undefined;
    reset({ kind: 'paused' });
  };

  const onVisibility = () => {
    if (document.hidden) {
      pause();
      return;
    }
    if (unsubscribe) return;
    reset({ kind: 'waiting' });
    unsubscribe = subscribeOrientation(onReading);
    timer = window.setTimeout(() => reset({ kind: 'unavailable' }), STARTUP_TIMEOUT);
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', onVisibility);
  onVisibility();
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', pause);
    window.removeEventListener('pageshow', onVisibility);
    unsubscribe?.();
    window.clearTimeout(timer);
    window.clearTimeout(alignTimer);
  };
}

export function startQibla(onState: (state: QiblaState) => void): () => void {
  if (!window.isSecureContext) {
    onState({ kind: 'error', reason: 'insecure' });
    return () => {};
  }

  let cancelled = false;
  let stopCompass: (() => void) | undefined;
  onState({ kind: 'locating' });
  const permission = requestOrientation();

  void (async () => {
    const access = await permission;
    if (cancelled) return;
    const position = await locate().catch(() => 'unavailable' as const);
    if (cancelled) return;
    if (typeof position === 'string') {
      onState({ kind: 'error', reason: position });
      return;
    }
    const bearing = qiblaBearing(position);
    if (!bearing) {
      onState({ kind: 'ambiguous' });
      return;
    }

    const updateCompass = (compass: CompassState) => onState({ kind: 'ready', position, bearing, compass });
    if (access !== 'granted') {
      updateCompass({ kind: access });
      return;
    }
    updateCompass({ kind: 'waiting' });
    const declination = await import('./declination')
      .then((module) => module.magneticDeclination(position), () => null);
    if (cancelled) return;
    if (declination === null) {
      updateCompass({ kind: 'unverified' });
      return;
    }
    stopCompass = watchCompass(bearing, declination, updateCompass);
  })();

  return () => {
    cancelled = true;
    stopCompass?.();
  };
}
