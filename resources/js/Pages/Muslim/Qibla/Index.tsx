import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2, Map } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { MAX_BEARING_UNCERTAINTY } from '@/Domain/qibla/bearing';
import { startQibla, type CompassState, type QiblaState } from '@/Domain/qibla/session';
import MainLayout from '@/Layouts/MainLayout';
import { notify } from '@/Lib/notify';
import MuslimShell from '../_components/MuslimShell';
import QiblaDial from './_components/QiblaDial';

const QiblaMap = lazy(() => import('./_components/QiblaMap'));
const formatDegrees = new Intl.NumberFormat('ar-SY-u-nu-latn', { maximumFractionDigits: 1 });

const locationErrors = {
  insecure: 'يتطلّب تحديد الموقع اتصالاً آمناً (HTTPS).',
  denied: 'اسمح بالوصول إلى موقعك من إعدادات المتصفح ثم أعد المحاولة.',
  timeout: 'انتهت مهلة تحديد الموقع. جرّب مجدداً في مكان مفتوح.',
  unavailable: 'تعذّر تحديد موقعك. تحقّق من تشغيل خدمات الموقع.',
};

const compassInstructions = {
  waiting: 'جارٍ انتظار قراءة البوصلة…',
  unavailable: 'البوصلة غير متاحة على هذا الجهاز أو المتصفح.',
  interrupted: 'توقّفت قراءات البوصلة. أعد المحاولة أو اعرض الاتجاه على الخريطة.',
  denied: 'اسمح بالوصول إلى مستشعرات الاتجاه لاستخدام البوصلة.',
  posture: 'ضع الهاتف أفقياً وأبقِ الشاشة بالوضع الطولي.',
  calibration: 'دقّة مستشعر البوصلة غير كافية. جرّب بعيداً عن المعادن والأغطية المغناطيسية.',
  unverified: 'تعذّر التحقّق من اتجاه البوصلة.',
  paused: 'بانتظار قراءة جديدة للبوصلة.',
};

function instruction(compass: CompassState): string {
  if (compass.kind !== 'live') return compassInstructions[compass.kind];
  if (compass.aligned) return 'أنت بمحاذاة اتجاه القبلة';
  const absTurn = Math.abs(compass.turn);
  if (absTurn <= 5) {
    return compass.approximate ? 'اتجاه القبلة أمامك تقريباً' : 'ثبّت الهاتف لحظة';
  }
  if (absTurn <= 15) {
    return compass.turn > 0 ? 'استدر يميناً قليلاً' : 'استدر يساراً قليلاً';
  }
  return compass.turn > 0 ? 'استدر يميناً' : 'استدر يساراً';
}

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? <p role="status" className="text-center text-sm text-muted-foreground">تعذّر عرض الخريطة.</p>
      : this.props.children;
  }
}

export default function Index() {
  const [state, setState] = useState<QiblaState>({ kind: 'idle' });
  const [mapOpen, setMapOpen] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const mapOpenRef = useRef(false);
  const latestStateRef = useRef<QiblaState>({ kind: 'idle' });
  const rafRef = useRef<number | null>(null);

  useEffect(() => () => {
    stop.current?.();
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  const setMapVisibility = (nextOpen: boolean) => {
    mapOpenRef.current = nextOpen;
    setMapOpen(nextOpen);
    if (!nextOpen) {
      setState(latestStateRef.current);
    }
  };

  const start = (openMapAfter = false) => {
    stop.current?.();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    mapOpenRef.current = openMapAfter;
    setMapOpen(openMapAfter);
    const current = latestStateRef.current;
    const hadHeading = current.kind === 'ready' && (current.compass.kind === 'live' || current.compass.kind === 'interrupted');
    stop.current = startQibla((next) => {
      latestStateRef.current = next;
      if (next.kind === 'error') {
        mapOpenRef.current = false;
        setMapOpen(false);
        notify.error(locationErrors[next.reason]);
      }
      const isLiveCompass = next.kind === 'ready' && next.compass.kind === 'live';
      if (isLiveCompass) {
        if (mapOpenRef.current) return;
        if (rafRef.current === null) {
          rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            if (!mapOpenRef.current) setState(latestStateRef.current);
          });
        }
        return;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setState(next);
    }, hadHeading, { locationOnly: openMapAfter });
  };

  const ready = state.kind === 'ready' ? state : null;
  const compass = ready?.compass;
  const live = compass?.kind === 'live' ? compass : null;
  const loading = state.kind === 'locating';
  const compassUnavailable = compass?.kind === 'unavailable';
  const staticDial = Boolean(ready && (
    compassUnavailable || compass?.kind === 'interrupted' || compass?.kind === 'denied' || compass?.kind === 'unverified'
  ));
  const showingMap = Boolean(ready && mapOpen);
  const showDial = !showingMap;
  const status = showingMap
    ? 'خط الاتجاه على الخريطة يشير مباشرة نحو الكعبة المشرفة.'
    : compass
      ? instruction(compass)
      : {
          idle: 'وجّه أعلى الهاتف نحو رمز الكعبة بعد تحديد موقعك.',
          locating: 'اسمح بالوصول إلى الموقع والمستشعرات إذا طُلب منك.',
          ambiguous: 'تعذّر تحديد زاوية موثوقة من هذا الموقع.',
          error: state.kind === 'error' ? locationErrors[state.reason] : '',
          ready: '',
        }[state.kind];

  return (
    <MainLayout>
      <MuslimShell title="بوصلة القبلة">
        <div className="mx-auto max-w-xl space-y-4 pb-6">
          <section aria-label="اتجاه القبلة" className="rounded-xl border border-border bg-card px-4 py-5 text-center text-card-foreground sm:px-6">
            {showDial && (
              <QiblaDial
                turn={live ? live.turn : staticDial ? ready?.bearing.degrees : undefined}
                aligned={live?.aligned === true}
                mode={staticDial ? 'static' : 'live'}
              />
            )}
            {ready && (
              <div className="mt-2 space-y-0.5">
                <p className="text-sm text-muted-foreground">اتجاه القبلة من الشمال الحقيقي</p>
                <p dir="ltr" className="text-3xl font-bold tabular-nums">{formatDegrees.format(Math.round(ready.bearing.degrees * 10) % 3600 / 10)}°</p>
              </div>
            )}
            <div role="status" className="mt-3 space-y-1">
              <p className={!showingMap && live?.aligned
                ? 'inline-block rounded-full border border-success/30 bg-success/10 px-3 py-1 font-semibold text-success transition-colors duration-300'
                : 'font-medium'}>
                {status}
              </p>
              {!showingMap && live?.approximate && <p className="text-sm text-muted-foreground">قراءة البوصلة تقريبية.</p>}
              {ready && ready.bearing.uncertainty > MAX_BEARING_UNCERTAINTY && (
                <p className="text-sm text-muted-foreground">الموقع التقريبي قد يؤثّر على الزاوية.</p>
              )}
            </div>
            <div className="mx-auto mt-5 flex max-w-sm flex-col justify-center gap-2 sm:flex-row">
              <Button type="button" size="lg" disabled={loading} onClick={() => start(false)}>
                {loading && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
                {state.kind === 'idle' ? 'ابدأ تحديد اتجاه القبلة' : loading ? 'جارٍ تحديد موقعك…' : 'أعد تحديد اتجاه القبلة'}
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={loading}
                onClick={() => (ready ? setMapVisibility(!mapOpen) : start(true))}
                aria-expanded={Boolean(ready && mapOpen)}
              >
                <Map aria-hidden="true" />{ready && mapOpen ? 'إخفاء الخريطة' : 'عرض على الخريطة'}
              </Button>
            </div>
            {mapOpen && ready && (
              <div className="mt-4">
                <MapBoundary>
                  <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">جارٍ تحميل الخريطة…</p>}>
                    <QiblaMap
                      position={ready.position}
                      distanceKm={ready.bearing.distanceKm}
                      onClose={() => setMapVisibility(false)}
                    />
                  </Suspense>
                </MapBoundary>
              </div>
            )}
          </section>
        </div>
      </MuslimShell>
    </MainLayout>
  );
}
