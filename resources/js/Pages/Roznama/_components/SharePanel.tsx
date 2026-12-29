import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { ImageDown, Link2, Printer } from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import { copyText } from '@/Lib/copy';
import { VIEWS, encodeState, wheelEvents, type WheelState } from '../_lib/yearWheel';
import { posterMarkup } from '../_lib/yearWheelSvg';
import { renderPosterPng } from '../_lib/posterPng';

/** Print, image and link. Personal dates leave the device only when ticked. */
export default function SharePanel({ state }: { state: WheelState }) {
  const [withPersonal, setWithPersonal] = useState(true);
  const [imageOpen, setImageOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const attached = withPersonal && state.p.length > 0;

  const poster = useCallback(() => posterMarkup(state, wheelEvents(state, withPersonal), true), [state, withPersonal]);
  const paper = useMemo(() => (printing ? poster() : null), [printing, poster]);
  const filename = `syrian-year-wheel-${VIEWS[state.v].title.replace('–', '-')}.png`;
  const renderImage = useCallback(
    ({ themeId }: { themeId: string }) => renderPosterPng(poster(), themeId, filename),
    [poster, filename],
  );

  // The sheet is built only when printing starts, also from the browser's own menu.
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const copyLink = () => {
    const url = `${window.location.origin}/roznama/year#d=${encodeState(withPersonal ? state : { ...state, p: [] })}`;
    return copyText(url, { successMessage: attached ? 'نُسخ الرابط، وفيه مواعيدك الشخصية' : 'نُسخ الرابط' });
  };

  return (
    <div className="grid gap-4">
      <h3 className="font-display text-xl font-extrabold text-foreground">اطبع أو شارك</h3>
      {state.p.length > 0 && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={withPersonal} onChange={(e) => setWithPersonal(e.target.checked)} className="h-5 w-5 accent-primary" />
          أرفق مواعيدي الشخصية
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 gap-2 px-5 font-bold" onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          اطبع الدائرة
        </Button>
        <Button type="button" variant="outline" className="h-11 gap-2 font-bold" onClick={() => setImageOpen(true)}>
          <ImageDown aria-hidden="true" />
          شارك صورة
        </Button>
        <Button type="button" variant="outline" className="h-11 gap-2 font-bold" onClick={copyLink}>
          <Link2 aria-hidden="true" />
          انسخ الرابط
        </Button>
      </div>
      <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
        الطباعة على A4 طولي، وتصلح للتكبير إلى A3. مواعيدك محفوظة في متصفحك وحده، ولا تخرج منه إلا إذا أرفقتها عند المشاركة.
      </p>
      <ShareImageDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        title="صورة الدائرة"
        description={attached ? 'الدائرة مع قائمة تواريخها، وفيها مواعيدك الشخصية.' : 'الدائرة مع قائمة تواريخها.'}
        filename={filename}
        shareTitle="دائرة السنة السورية"
        renderImage={renderImage}
        analyticsModule="roznama"
      />
      {paper !== null && createPortal(
        <div className="yw yw-paper" data-theme="nili" data-scheme="light" dangerouslySetInnerHTML={{ __html: paper }} />,
        document.body,
      )}
    </div>
  );
}
