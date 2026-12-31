import type { ReactNode } from 'react';

// The rows of every list widget. The fade keeps the row the tile's edge crosses
// from looking cut off; past the last row it rests below the text.
export function WidgetList({ children }: { children: ReactNode }) {
  return (
    <div>
      <ul className="divide-y divide-border">{children}</ul>
      <div aria-hidden="true" className="pointer-events-none sticky bottom-0 h-6 bg-gradient-to-t from-card" />
    </div>
  );
}
