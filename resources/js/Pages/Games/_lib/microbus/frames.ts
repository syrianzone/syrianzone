/** Calls `run` on every frame with the seconds since the last one, until it is stopped. A page that was hidden goes on where it was. */
export function everyFrame(run: (dt: number) => void): () => void {
  let last = performance.now();
  let next = requestAnimationFrame(function frame(now) {
    next = requestAnimationFrame(frame);
    const dt = Math.min(Math.max(now - last, 0) / 1_000, 0.1);
    last = now;
    run(dt);
  });
  return () => cancelAnimationFrame(next);
}
