import { type ComponentType } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import createServer from '@inertiajs/react/server';
import { pageResolver } from '@/Lib/pages';
import { AppRoot } from '@/Providers/AppRoot';
import { clientHintsFrom } from '@/Lib/clientHints';
import MainLayout from '@/Layouts/MainLayout';

// Page modules only, as in app.tsx: `_`-prefixed folders are page internals.
const pages = import.meta.glob<{ default: ComponentType }>(['./Pages/**/*.tsx', '!./Pages/**/_*/**']);

createServer((page) =>
    createInertiaApp({
        page,
        render: ReactDOMServer.renderToString,
        // The root Blade view prints the page title. Returning the title as
        // given (and nothing for an empty one) keeps the SSR head from adding
        // a second, generic <title> next to it.
        title: (title) => title,
        resolve: pageResolver(pages, { deferred: false }),
        layout: () => MainLayout,
        setup: ({ App, props }) => (
            <AppRoot hints={clientHintsFrom(props.initialPage.props)}>
                <App {...props} />
            </AppRoot>
        ),
    })
);
