import type { Desk } from './desk';

/** Strokes in the loop, and how hard each cylinder knocks. */
const STROKES = 24;
const CYLINDERS = [1, 0.8, 0.93, 0.74];
/** The speeds the driver changes gear at. */
const GEARS = [0, 0.28, 0.58, 0.88, 3];

/** A diesel's knock drawn into a loop. */
function knocking(audio: BaseAudioContext): AudioBuffer {
  const rate = audio.sampleRate;
  const stroke = Math.round(rate / 25);
  const length = stroke * STROKES;
  const buffer = audio.createBuffer(1, length, rate);
  const samples = buffer.getChannelData(0);
  const hum = (t: number, hz: number, fades: number): number => Math.sin(t * 2 * Math.PI * hz) * Math.exp(-t * fades);
  let last = 0;
  for (let k = 0; k < STROKES; k++) {
    const hard = CYLINDERS[k % CYLINDERS.length] * (0.94 + 0.12 * Math.sin(k * 5.1));
    for (let i = 0; i < stroke * 2.5; i++) {
      const t = i / rate;
      const rough = Math.random() * 2 - 1;
      const knock = (rough - last) * Math.exp(-t * 330) * 0.34;
      last = rough;
      samples[(k * stroke + i) % length] += hard * (hum(t, 58, 34) * 0.6 + hum(t, 131, 60) * 0.34 + hum(t, 410, 150) * 0.16 + knock);
    }
  }
  return buffer;
}

/** The engine under the floor: it runs all the time, and is only louder, faster or silent. */
export class Engine {
  private readonly desk: Desk;
  private readonly loop: AudioBufferSourceNode;
  private readonly cover: BiquadFilterNode;
  private readonly level: GainNode;
  private speed = 0;
  private revs = 1;

  constructor(desk: Desk) {
    this.desk = desk;
    this.loop = desk.audio.createBufferSource();
    this.loop.buffer = knocking(desk.audio);
    this.loop.loop = true;
    this.cover = desk.filter('lowpass', 900, 0.4);
    this.level = desk.gain(0);
    this.loop.connect(this.cover).connect(this.level).connect(desk.out);
    this.loop.start();
  }

  /** Called on every frame of a ride. */
  drive(speed: number): void {
    const { now } = this.desk;
    const stands = speed < 0.04;
    const pulls = speed - this.speed > 0.0012;
    const gear = GEARS.findIndex((top) => speed < top) - 1;
    const share = (speed - GEARS[gear]) / (GEARS[gear + 1] - GEARS[gear]);
    const cruising = speed > 0.85 ? 1.75 + (speed - 1) * 0.7 : 1.35;
    const wanted = stands ? 1 : pulls && gear < 3 ? 1.25 + share * 1.15 : cruising;
    this.speed = speed;
    this.revs += (wanted - this.revs) * 0.14;
    this.loop.playbackRate.setTargetAtTime(this.revs, now, 0.03);
    this.cover.frequency.setTargetAtTime(500 + this.revs * 420, now, 0.1);
    this.level.gain.setTargetAtTime(stands ? 0.075 : pulls ? 0.15 : 0.1, now, 0.15);
  }

  rest(): void {
    this.level.gain.setTargetAtTime(0, this.desk.now, 0.1);
  }

  stop(): void {
    this.loop.stop();
  }
}
