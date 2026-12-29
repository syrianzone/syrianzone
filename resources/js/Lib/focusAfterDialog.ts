/**
 * For a dialog nothing opened, so there is nothing to give the focus back to: it goes
 * to the dialog that is still open under it, or else to the page.
 */
export function focusAfterDialog(event: Event): void {
    event.preventDefault();
    const next = document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]') ?? document.getElementById('main-content');
    next?.focus({ preventScroll: true });
}
