/** The boxes that open the page's pickers, and the panels they open. */
export const PICKER = 'flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl border-[1.5px] border-border bg-card px-3.5 text-start text-base font-semibold text-card-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=open]:border-primary data-[chosen]:border-primary data-[chosen]:bg-primary/10';
export const PANEL = 'rounded-2xl border-[1.5px] p-2.5 shadow-xl';
export const CHOICE = 'grid min-h-12 w-full grid-cols-[1.25rem_1fr_auto] items-center gap-2.5 rounded-lg border-[1.5px] border-transparent px-2.5 text-start text-base font-semibold transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/10';
/** What lies over the map. */
export const OVER_MAP = 'border-[1.5px] border-border bg-popover/95 text-popover-foreground shadow-lg';
/** The large words of the page are Beiruti, like its title. */
export const LARGE = 'font-display font-extrabold';
