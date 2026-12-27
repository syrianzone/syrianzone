import { liveAudio, whenAwake } from '../gameAudio';
import { playOn, type BusMoment, type BusSoundName } from './busSounds';
import { Cassette } from './cassette';
import { Desk } from './desk';
import { Engine } from './engine';
import { Horns } from './horns';

const LOUD = 0.6;

/** One bus, on one audio context. */
interface Parts {
  audio: AudioContext;
  desk: Desk;
  horns: Horns;
  engine: Engine;
  cassette: Cassette;
}

/** Everything heard on the bus, through the site's one audio context and its one mute. Silent until the first tap. */
export class BusAudio {
  private parts: Parts | null = null;

  /** The bus, if it can be heard now. */
  private live(): Parts | null {
    const audio = liveAudio();
    if (!audio) {
      this.hush();
      return null;
    }
    if (this.parts?.audio !== audio) {
      const desk = new Desk(audio);
      this.parts = { audio, desk, horns: new Horns(desk), engine: new Engine(desk), cassette: new Cassette(desk) };
    }
    this.parts.desk.out.gain.setTargetAtTime(LOUD, audio.currentTime, 0.03);
    return this.parts;
  }

  play(name: BusSoundName, moment?: BusMoment): void {
    const live = this.live();
    if (live) playOn(live.desk, live.horns, name, moment);
    else whenAwake(() => this.play(name, moment));
  }

  /** The engine and the cassette, on every frame of a ride. Returns the step of the music. */
  ride(speed: number, party: boolean, pace: number): number {
    const live = this.live();
    if (!live) return 0;
    live.engine.drive(speed);
    return live.cassette.play(party, pace);
  }

  /** The bus stands with its engine off: a dialog is open, or nobody is on it. What was just played rings out. */
  rest(): void {
    this.parts?.engine.rest();
  }

  /** Nothing is heard at all: muted, or another page is in front. */
  hush(): void {
    if (this.parts) this.parts.desk.out.gain.setTargetAtTime(0, this.parts.audio.currentTime, 0.03);
  }

  stop(): void {
    this.hush();
    this.parts?.engine.stop();
    this.parts = null;
  }
}
