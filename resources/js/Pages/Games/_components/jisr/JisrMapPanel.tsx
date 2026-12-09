import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { loadWorldGeoJson, type WorldBundle } from '../../_lib/jisr/worldData';
import type { JisrMapProps } from './JisrMap';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}

type LoadedMap = {
  Map: typeof import('./JisrMap').default;
  world: WorldBundle;
};

export default function JisrMapPanel(props: Omit<JisrMapProps, 'world' | 'onLoadError'>) {
  const [loaded, setLoaded] = useState<LoadedMap>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<'module' | 'map' | 'unsupported' | null>(null);
  const handleLoadError = useCallback(() => setError('map'), []);

  useEffect(() => {
    if (!supportsWebGL()) {
      setError('unsupported');
      return;
    }

    let active = true;
    const renderer = import('./JisrMap').catch(() => {
      if (active) setError('module');
      return null;
    });
    const worldData = loadWorldGeoJson().catch(() => {
      if (active) setError('map');
      return null;
    });
    void Promise.all([renderer, worldData]).then(([module, world]) => {
      if (active && module && world) setLoaded({ Map: module.default, world });
    });
    return () => { active = false; };
  }, [attempt]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-muted/40 p-6 text-center">
        <p role="status" className="text-sm font-bold text-foreground">
          {error === 'unsupported' ? 'متصفحك لا يدعم WebGL لعرض الخريطة التفاعلية'
            : error === 'module' ? 'تعذّر تشغيل الخريطة' : 'تعذّر تحميل بيانات الخريطة'}
        </p>
        <p className="text-xs text-muted-foreground">يمكنك متابعة الجولة بالتخمين عبر البحث.</p>
        {error !== 'unsupported' && (
          <Button variant="outline" onClick={() => {
            if (error === 'module') {
              window.location.reload();
            } else {
              setLoaded(undefined);
              setError(null);
              setAttempt((value) => value + 1);
            }
          }}>
            {error === 'module' ? 'إعادة تحميل الصفحة' : 'إعادة المحاولة'}
          </Button>
        )}
      </div>
    );
  }

  if (!loaded) {
    return (
      <div role="status" className="flex h-full items-center justify-center gap-2 text-xs font-bold">
        <Loader2 className="h-4 w-4 motion-safe:animate-spin text-primary" aria-hidden="true" />
        جارٍ تجهيز الخريطة…
      </div>
    );
  }

  const { Map, world } = loaded;
  return <Map {...props} world={world} onLoadError={handleLoadError} />;
}
