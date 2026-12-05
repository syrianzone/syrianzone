/**
 * Convenience re-export barrel for tests and SSR tooling.
 * Page modules under Pages/Aman/ should import directly from the focused leaf
 * modules (`tracks`, `storage`, `reels`, `simulator`, `checklists`, `firstAid`,
 * `plural`) so Vite never pulls unused JSON datasets into shared chunks.
 */
export * from './checklists';
export * from './firstAid';
export * from './plural';
export * from './reels';
export * from './simulator';
export * from './storage';
export * from './tracks';
