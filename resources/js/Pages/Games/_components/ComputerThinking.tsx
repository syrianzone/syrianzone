import React from 'react';
import { Cpu } from 'lucide-react';

/** The status line while the computer waits before its move: a softly pulsing chip and its text. */
export default function ComputerThinking() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Cpu className="h-4 w-4 animate-pulse text-muted-foreground motion-reduce:animate-none" aria-hidden />
      الحاسوب يفكّر…
    </span>
  );
}
