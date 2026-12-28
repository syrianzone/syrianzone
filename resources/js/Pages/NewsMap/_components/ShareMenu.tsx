import { Link2, Loader2, Send, Share2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { WhatsAppIcon } from '@/Components/Icons/WhatsAppIcon';
import { XIcon } from '@/Components/Icons/XIcon';
import { Button } from '@/Components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/Components/ui/dropdown-menu';
import { Facebook } from '@/Components/ui/icons';
import { copyText } from '@/Lib/copy';
import { cn } from '@/Lib/utils';
import type { Shape } from '../_lib/picture';
import { PANEL } from './styles';

const FRAMES: { shape: Shape; label: string; box: [number, number, number, number] }[] = [
  { shape: 'tall', label: 'صورة عمودية', box: [6, 2, 12, 20] },
  { shape: 'square', label: 'صورة مربعة', box: [3.5, 3.5, 17, 17] },
  { shape: 'wide', label: 'صورة أفقية', box: [1.5, 5.5, 21, 13] },
];

const said = encodeURIComponent;
const PLACES: { label: string; icon: ReactNode; href: (text: string, url: string) => string }[] = [
  { label: 'إكس', icon: <XIcon />, href: (text, url) => `https://x.com/intent/post?text=${said(`${text}\n${url}`)}` },
  { label: 'واتساب', icon: <WhatsAppIcon />, href: (text, url) => `https://wa.me/?text=${said(`${text}\n${url}`)}` },
  { label: 'تلغرام', icon: <Icon as={Send} />, href: (text, url) => `https://t.me/share/url?url=${said(url)}&text=${said(text)}` },
  { label: 'فيسبوك', icon: <Facebook />, href: (_, url) => `https://www.facebook.com/sharer/sharer.php?u=${said(url)}` },
];

function Icon({ as: Shape }: { as: LucideIcon }) {
  return <Shape aria-hidden="true" />;
}

const ITEM = 'col-span-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl p-1 text-center text-sm font-semibold leading-snug min-h-19 [&>svg]:size-6';

interface ShareMenuProps {
  /** What is on the screen, in words and as an address. */
  share: () => { text: string; url: string };
  saving: boolean;
  onPicture: (shape: Shape) => void;
}

/** Shares exactly what is on the screen: as a picture in the three shapes social media asks for, or as a link. */
export function ShareMenu({ share, saving, onPicture }: ShareMenuProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="xl" disabled={saving} aria-busy={saving} className="rounded-xl px-3.5 text-[0.9375rem] font-bold lg:px-4 lg:text-base [&_svg]:size-5">
          {saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Share2 aria-hidden="true" />}
          <span className="max-[380px]:sr-only">شارك</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" sideOffset={14} collisionPadding={10} className={cn(PANEL, 'grid w-[min(24rem,calc(100vw-1.25rem))] grid-cols-15 gap-y-1 p-2')}>
        <Items share={share} onPicture={onPicture} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Items({ share, onPicture }: Pick<ShareMenuProps, 'share' | 'onPicture'>) {
  const { text, url } = share();
  return (
    <>
      {FRAMES.map(({ shape, label, box: [x, y, width, height] }) => (
        <DropdownMenuItem key={shape} onSelect={() => onPicture(shape)} className={cn(ITEM, 'col-span-5 min-h-22 [&>svg]:size-8')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x={x} y={y} width={width} height={height} rx={2} />
            <path d="M12 9v6m-2.5-2.5L12 15l2.5-2.5" />
          </svg>
          {label}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem onSelect={() => void copyText(url, { successMessage: 'نُسخ الرابط', failureMessage: 'تعذّر نسخ الرابط' })} className={ITEM}>
        <Link2 aria-hidden="true" />
        نسخ الرابط
      </DropdownMenuItem>
      {PLACES.map(({ label, icon, href }) => (
        <DropdownMenuItem key={label} asChild className={ITEM}>
          <a href={href(text, url)} target="_blank" rel="noopener noreferrer">
            {icon}
            {label}
          </a>
        </DropdownMenuItem>
      ))}
    </>
  );
}
