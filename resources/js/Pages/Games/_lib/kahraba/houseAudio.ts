import { liveAudio, whenAwake } from '../gameAudio';
import { Desk } from '../microbus/desk';
import type { House } from './house';
import { playIn, type HouseMoment, type HouseSoundName } from './houseSounds';
import { Hum } from './hum';
import { Radio } from './radio';
import { THING_IDS } from './things';

const LOUD = 0.6;

/** One house, on one audio context. */
interface Parts {
  audio: AudioContext;
  desk: Desk;
  hum: Hum;
  radio: Radio;
}

/** Everything heard in the house, through the site's one audio context and its one mute. Silent until the first tap. */
export class HouseAudio {
  private parts: Parts | null = null;

  /** The house, if it can be heard now. */
  private live(): Parts | null {
    const audio = liveAudio();
    if (!audio) {
      this.hush();
      return null;
    }
    if (this.parts?.audio !== audio) {
      const desk = new Desk(audio);
      this.parts = { audio, desk, hum: new Hum(desk), radio: new Radio(desk) };
    }
    this.parts.desk.out.gain.setTargetAtTime(LOUD, audio.currentTime, 0.03);
    return this.parts;
  }

  play(name: HouseSoundName, moment?: HouseMoment): void {
    const live = this.live();
    if (live) playIn(live.desk, name, moment);
    else whenAwake(() => this.play(name, moment));
  }

  /** What hums and what sings, on every frame of a night. */
  night(house: House): void {
    const live = this.live();
    if (!live) return;
    const works = THING_IDS.filter((id) => (id === 'battery' ? false : house.runs(id)));
    live.hum.hear(new Set([...works, house.live ? 'mains' : 'crickets']));
    live.radio.play(!house.live ? 0 : house.surge ? 1.22 : house.trembling ? 0.86 + Math.random() * 0.2 : 1);
  }

  /** Nobody plays now: a dialog is open, or the night is over. What was just played rings out. */
  rest(): void {
    this.parts?.hum.rest();
  }

  /** Nothing is heard at all: muted, or another page is in front. */
  hush(): void {
    if (this.parts) this.parts.desk.out.gain.setTargetAtTime(0, this.parts.audio.currentTime, 0.03);
  }

  stop(): void {
    this.hush();
    this.parts?.hum.stop();
    this.parts = null;
  }
}
