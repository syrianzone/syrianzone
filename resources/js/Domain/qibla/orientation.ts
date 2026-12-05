import { normalizeDegrees, signedTurn } from './bearing';

type CompassEvent = Pick<DeviceOrientationEvent, 'absolute' | 'alpha' | 'beta' | 'gamma'> & {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};

export type CompassReading =
  | { kind: 'posture' | 'calibration' | 'unverified' | 'unavailable' }
  | { kind: 'heading'; degrees: number; accuracy: number | null };

type OrientationConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

const MAX_GUIDANCE_HEADING_ERROR = 45;

function finite(value?: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function readOrientation(
  event: CompassEvent,
  absoluteEvent: boolean,
  portrait: boolean,
  androidChromium: boolean,
): CompassReading | null {
  const { alpha, beta, gamma, webkitCompassHeading: heading, webkitCompassAccuracy: accuracy } = event;
  const flat = portrait && finite(beta) && finite(gamma) && Math.hypot(beta, gamma) <= 25;
  if (absoluteEvent) {
    if (!event.absolute) return null;
    if (!finite(alpha)) return { kind: 'unavailable' };
    if (!flat) return { kind: 'posture' };
    if (!androidChromium) return { kind: 'unverified' };
    return { kind: 'heading', degrees: normalizeDegrees(-alpha), accuracy: null };
  }

  if (heading === undefined) return null;
  if (!flat) return { kind: 'posture' };
  if (!finite(heading) || heading < 0 || heading > 360
    || !finite(accuracy) || accuracy < 0 || accuracy > MAX_GUIDANCE_HEADING_ERROR) {
    return { kind: 'calibration' };
  }
  return { kind: 'heading', degrees: normalizeDegrees(heading), accuracy };
}

export type OrientationAccess = 'granted' | 'denied' | 'unavailable';

export function requestOrientation(): Promise<OrientationAccess> {
  const orientation = window.DeviceOrientationEvent as OrientationConstructor | undefined;
  if (!orientation) return Promise.resolve('unavailable');
  if (!orientation.requestPermission) return Promise.resolve('granted');
  try {
    return orientation.requestPermission().catch(() => 'denied');
  } catch {
    return Promise.resolve('denied');
  }
}

export function subscribeOrientation(onReading: (reading: CompassReading) => void): () => void {
  const androidChromium = /\bAndroid\b/.test(navigator.userAgent) && /\bChrome\//.test(navigator.userAgent);
  const controller = new AbortController();
  let hasAppleCompass = false;
  const listen = (event: DeviceOrientationEvent, absoluteEvent: boolean) => {
    if (!absoluteEvent && 'webkitCompassHeading' in event) hasAppleCompass = true;
    if (absoluteEvent && hasAppleCompass) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    const portrait = normalizeDegrees(angle) === 0;
    const reading = readOrientation(event, absoluteEvent, portrait, androidChromium);
    if (reading) onReading(reading);
  };

  window.addEventListener('deviceorientation', (event) => listen(event, false), { signal: controller.signal });
  window.addEventListener('deviceorientationabsolute', (event) => listen(event, true), { signal: controller.signal });
  const postureChanged = () => onReading({ kind: 'posture' });
  window.addEventListener('orientationchange', postureChanged, { signal: controller.signal });
  window.screen.orientation?.addEventListener('change', postureChanged, { signal: controller.signal });
  return () => controller.abort();
}

export function smoothHeading(previous: number | null, next: number): number {
  if (previous === null) return next;
  const delta = signedTurn(previous, next);
  return Math.abs(delta) > 30 ? next : normalizeDegrees(previous + delta * 0.35);
}
