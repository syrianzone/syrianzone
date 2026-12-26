import React, { type ComponentType } from 'react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';

type PageComponent = ComponentType<any>;

type PageModule = { default: PageComponent };

/**
 * Pages built as their own chunk instead of with the first Inertia bundle. The
 * browser and SSR entries both resolve pages through `pageResolver`, so this is
 * the only place a page is declared heavy.
 */
const DEFERRED_PAGES = ['Transit/admin', 'Games/Jisr'];

function isDeferredPage(name: string): boolean {
    return DEFERRED_PAGES.some(
        (prefix) => name === prefix || name.startsWith(`${prefix}/`),
    );
}

/**
 * The Inertia page resolver for both entries. `deferred` is off while
 * server-rendering: there is no client chunk to wait for, so every page loads
 * eagerly and the markup is complete.
 */
export function pageResolver(
    pages: Record<string, () => Promise<PageModule>>,
    { deferred = true }: { deferred?: boolean } = {},
) {
    const deferredCache = new Map<string, PageComponent>();

    return async (name: string): Promise<PageComponent> => {
        const path = `./Pages/${name}.tsx`;
        const page = pages[path];
        if (!page) throw new Error(`Page not found: ${name}`);

        if (deferred && isDeferredPage(name)) {
            const cached = deferredCache.get(path);
            if (cached) return cached;

            const Lazy = React.lazy(page);
            const DeferredPage: PageComponent = (props) => React.createElement(Lazy, props);
            deferredCache.set(path, DeferredPage);
            return DeferredPage;
        }

        return (await resolvePageComponent(path, pages)).default;
    };
}
