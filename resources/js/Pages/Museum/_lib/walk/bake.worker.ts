import { build, buffersOf } from './build';

/** Works out the light of one part of the museum away from the page, so the page never waits for it. */
self.onmessage = ({ data: hall }: MessageEvent<number>) => {
    const chunk = build(hall);
    (self as unknown as Worker).postMessage({ hall, chunk }, buffersOf(chunk));
};
