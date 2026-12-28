import { useEffect, useRef, useState } from 'react';
import { Loader2, LocateFixed } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import type { Where } from '@/Domain/newsMap/places';
import { notify } from '@/Lib/notify';
import { nearMeError, placeNearMe } from '../_lib/nearMe';

/** Shows what changed around the reader: finds their town and moves the page to it. */
export function NearMeButton({ onPlace }: { onPlace: (where: Where) => void }) {
  const [asking, setAsking] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const find = async () => {
    setAsking(true);
    try {
      const where = await placeNearMe();
      if (here.current) onPlace(where);
    } catch (error) {
      console.error('[news map] location', error);
      if (here.current) notify.error(nearMeError(error));
    } finally {
      if (here.current) setAsking(false);
    }
  };

  return (
    <Button size="xl" onClick={find} disabled={asking} aria-busy={asking} className="rounded-xl bg-warning px-3.5 text-[0.9375rem] font-bold text-warning-foreground hover:bg-warning/90 lg:px-4 lg:text-base [&_svg]:size-5">
      {asking ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : <LocateFixed aria-hidden="true" />}
      حولي
    </Button>
  );
}
