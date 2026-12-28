/** The two ways to play طرنيب against the computer: Syrian 41, or the auction the online tables use. */
export type TarneebWay = '41' | 'auction';

const KEY = 'sz-games-tarneeb-way';

/** The way last chosen on this device; 41 until then. */
export function readTarneebWay(): TarneebWay {
  try {
    return window.localStorage.getItem(KEY) === 'auction' ? 'auction' : '41';
  } catch {
    return '41';
  }
}

export function writeTarneebWay(way: TarneebWay): void {
  try {
    window.localStorage.setItem(KEY, way);
  } catch {
    // private mode: the choice lasts until the page closes
  }
}
