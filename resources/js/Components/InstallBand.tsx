import React, { Suspense } from 'react';
import { useInstallOffer } from '@/Lib/installApp';
import ErrorBoundary from './ErrorBoundary';
import type { InstallSurface } from './InstallCard';

const Content = React.lazy(() => import('./InstallCard').then((m) => ({ default: m.InstallBandContent })));

/**
 * The install offer inside a page or the menu, on phones that do not have the
 * site on their home screen yet. Place it below the first screen: it appears
 * only in the browser, so it would push down what the visitor already reads.
 */
export default function InstallBand({
    surface,
    when = 'due',
    className,
}: {
    surface: Exclude<InstallSurface, 'card'>;
    /** 'put-off' shows it only after «ليس الآن», in a quieter place, so the offer can still be found. */
    when?: 'due' | 'put-off';
    className?: string;
}) {
    const guide = useInstallOffer(when);
    if (guide === null) return null;

    return (
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                <Content guide={guide} surface={surface} className={className} />
            </Suspense>
        </ErrorBoundary>
    );
}
