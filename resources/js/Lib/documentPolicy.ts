/**
 * Routes whose HTTP `Permissions-Policy` differs from the site default
 * (e.g. camera on `/aman/qr`, orientation sensors on `/muslim/qibla`).
 * Crossing these routes requires a full document load, so Inertia hover
 * prefetches must stay disabled when either side is a policy-boundary page.
 */
export function isDocumentPolicyRoute(href: string): boolean {
    const path = href.split(/[?#]/, 1)[0].replace(/\/+$/, '');
    return path === '/muslim/qibla' || path === '/aman/qr';
}

export function canPrefetchInertia(currentPathname: string, targetHref: string): boolean {
    return !isDocumentPolicyRoute(currentPathname) && !isDocumentPolicyRoute(targetHref);
}
