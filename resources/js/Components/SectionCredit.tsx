import { cn } from '@/Lib/utils';

/** Who gave a section to the site. A new contributor adds a line here. */
const CONTRIBUTORS = {
    mohamadNour: { name: 'محمدنور', url: 'https://mdnour.com', prayer: 'عفا الله عنه' },
} as const;

/** The line at the foot of a section that names its contributor and opens their website. */
export function SectionCredit({ by, className }: { by: keyof typeof CONTRIBUTORS; className?: string }) {
    const { name, url, prayer } = CONTRIBUTORS[by];

    return (
        <p className={cn('text-center text-xs text-muted-foreground', className)}>
            المُساهم:{' '}
            <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-current"
            >
                {name}
                <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
            </a>{' '}
            <span aria-hidden="true">|</span> {prayer}
        </p>
    );
}
