import React, { useLayoutEffect, useRef } from 'react';
import { placeOf } from '../../_lib/kahraba/moves';
import type { Place } from '../../_lib/kahraba/scene';
import { Finger } from '../microbus/Things';

interface PointerProps {
  stage: React.RefObject<HTMLDivElement | null>;
  to: Place;
  /** Another number whenever the stage has another size. */
  measured: number;
}

/** Shows the next step to who is new. */
export function Pointer({ stage, to, measured }: PointerProps): React.ReactElement {
  const hand = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const target = placeOf(stage.current!, to);
    if (!target) return;
    const [box, of] = [stage.current!.getBoundingClientRect(), target.getBoundingClientRect()];
    hand.current!.style.transform = `translate(${of.left - box.left + of.width * 0.55}px, ${of.top - box.top + of.height * 0.42}px)`;
  }, [stage, to, measured]);
  return (
    <span ref={hand} className="sz-kah__finger">
      <Finger />
    </span>
  );
}
