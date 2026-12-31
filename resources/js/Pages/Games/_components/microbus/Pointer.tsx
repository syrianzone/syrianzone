import React, { useLayoutEffect, useRef } from 'react';
import { placeOf } from '../../_lib/microbus/moves';
import type { Place } from '../../_lib/microbus/scene';
import { Finger } from './Things';

interface PointerProps {
  stage: React.RefObject<HTMLDivElement | null>;
  to: Place;
  /** Another number whenever the stage has another size. */
  measured: number;
}

/** Shows the next step to who is new. Over a bubble it is small and stands above it, never on it. */
export function Pointer({ stage, to, measured }: PointerProps): React.ReactElement {
  const hand = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const [whole, target, finger] = [stage.current!, placeOf(stage.current!, to), hand.current!];
    if (!target) return;
    const said = target.querySelector<HTMLElement>('.sz-bus__said');
    finger.classList.toggle('sz-bus__finger--small', said !== null);
    const [box, of] = [whole.getBoundingClientRect(), target.getBoundingClientRect()];
    const x = of.left - box.left + of.width * (said ? 0.68 : 0.56);
    const y = of.top - box.top + (said ? Math.max(said.offsetTop - finger.offsetHeight, 6) : of.height / 2);
    finger.style.transform = `translate(${x}px, ${y}px)`;
  }, [stage, to, measured]);
  return (
    <span ref={hand} className="sz-bus__finger">
      <Finger />
    </span>
  );
}
