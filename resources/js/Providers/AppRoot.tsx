import { Suspense, type ReactNode } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { QueryProvider } from '@/Providers/QueryProvider';
import { ClientHintsProvider, type ClientHints } from '@/Lib/clientHints';

/**
 * The provider tree around the Inertia app. The browser entry hydrates the
 * markup the SSR entry rendered, so both must build exactly this tree: one
 * component, imported by both, keeps them from drifting apart.
 *
 * The Suspense fallback only shows while a lazily resolved page chunk loads
 * on the client (never on the server, where pages resolve eagerly).
 *
 * `hints` are the first page's `client` prop (Lib/clientHints.tsx): what the
 * browser will render with, so both renders agree on the platform and theme.
 */
export function AppRoot({ hints, children }: { hints: ClientHints; children: ReactNode }) {
    return (
        <ClientHintsProvider value={hints}>
            <DirectionProvider dir="rtl">
                <QueryProvider>
                    <Suspense
                        fallback={
                            <div className="flex h-dvh w-full items-center justify-center text-muted-foreground">
                                جاري التحميل...
                            </div>
                        }
                    >
                        {children}
                    </Suspense>
                </QueryProvider>
            </DirectionProvider>
        </ClientHintsProvider>
    );
}
