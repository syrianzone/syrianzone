import { useCallback, type RefObject } from 'react';
import { Link2 } from 'lucide-react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import { Button } from '@/Components/ui/button';
import { copyText } from '@/Lib/copy';
import type { HouseMember } from './roster';
import { drawGeneration, drawGovernorate, postOf, type Shared } from './sharePicture';

interface Props {
    shared: Shared;
    /** The members on the picture. */
    members: readonly HouseMember[];
    stage: RefObject<HTMLElement | null>;
    onClose: () => void;
}

export default function AssemblyShare({ shared, members, stage, onClose }: Props) {
    const { title, text, link } = postOf(shared, members);
    const filename = 'year' in shared ? `assembly-born-${shared.year}.png` : `assembly-${shared.governorate}.png`;
    const draw = useCallback(async () => {
        if (!stage.current) throw new Error('No stage to take the colours from.');
        return 'year' in shared
            ? drawGeneration(shared.year, members, stage.current, filename)
            : drawGovernorate(shared.name, members, stage.current, filename);
    }, [shared, members, stage, filename]);

    return (
        <ShareImageDialog
            open
            onOpenChange={(open) => { if (!open) onClose(); }}
            title={title}
            filename={filename}
            shareTitle={title}
            shareText={`${text}\n${link}`}
            renderImage={draw}
            allowThemeToggle={false}
            allowPostOnX
            extraActions={
                <Button type="button" variant="outline" onClick={() => void copyText(link)} className="gap-2">
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                    نسخ الرابط
                </Button>
            }
            analyticsModule="house"
        />
    );
}
