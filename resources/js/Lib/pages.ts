import React, { type ComponentType, type ReactNode } from 'react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';

export type PersistentLayout = (page: ReactNode) => ReactNode;

type PageComponent = ComponentType<any> & {
    layout?: PersistentLayout | PersistentLayout[];
};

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
 *
 * When `layout` is provided, pages without an explicit `.layout` receive it as
 * a persistent Inertia layout so the shared shell survives visits.
 */
export function pageResolver(
    pages: Record<string, () => Promise<PageModule>>,
    {
        deferred = true,
        layout,
    }: { deferred?: boolean; layout?: PersistentLayout } = {},
) {
    const deferredCache = new Map<string, PageModule>();

    return async (name: string): Promise<PageModule> => {
        const path = `./Pages/${name}.tsx`;
        const page = pages[path];
        if (!page) throw new Error(`Page not found: ${name}`);

        if (deferred && isDeferredPage(name)) {
            const cached = deferredCache.get(path);
            if (cached) return cached;

            const Lazy = React.lazy(page);
            const DeferredPage: PageComponent = (props) => React.createElement(Lazy, props);
            if (layout) {
                DeferredPage.layout = layout;
            }
            const mod: PageModule = { default: DeferredPage };
            deferredCache.set(path, mod);
            return mod;
        }

        const mod = await resolvePageComponent(path, pages);
        if (layout && mod.default && mod.default.layout === undefined) {
            mod.default.layout = layout;
        }
        return mod;
    };
}
