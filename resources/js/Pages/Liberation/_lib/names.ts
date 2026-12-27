import { LANDMARKS, PLACES, type NamedPlace } from '@/Domain/liberation/story';
import type { Scene } from './scene';

interface Name {
    place: NamedPlace;
    element: HTMLElement;
    width: number;
    shown: boolean;
    /** The landmark that stands there: once it has risen, the name floats over it. */
    mark: (typeof LANDMARKS)[number] | undefined;
}

interface Rect {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

const STEM = 20;
const TALL = 26;
const markAt = (place: { x: number; y: number; rank?: number }) => (place.rank ?? 0) > 1 ? undefined : LANDMARKS.find((mark) => Math.hypot(mark.x - place.x, mark.y - place.y) < mark.size * 0.7);
const meets = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * The places' names over the land: cities always, a town or a village in the
 * hours it changes hands. They never cover each other or the page's own text.
 */
export class Names {
    private readonly names: Name[];
    private readonly pin: Name;
    private pinned: NamedPlace | null = null;

    constructor(private readonly layer: HTMLElement) {
        const make = (place: NamedPlace, kind: string): Name => {
            const element = document.createElement('span');
            element.className = 'liberation-name';
            element.dataset.rank = kind;
            element.textContent = place.name;
            layer.append(element);
            return { place, element, width: 0, shown: false, mark: markAt(place) };
        };
        this.names = PLACES.map((place) => make(place, String(place.rank)));
        this.pin = make({ name: '', x: 0, y: 0, t: 0, rank: 0 }, 'pin');
        this.measure();
    }

    measure(): void {
        for (const name of [...this.names, this.pin]) name.width = name.element.offsetWidth;
    }

    /** Keeps one town's name on the map, whatever the hour. */
    hold(place: { name: string; x: number; y: number } | null): void {
        this.pinned = place && { ...place, t: 0, rank: 0 };
        if (!place) return;
        this.pin.place = this.pinned as NamedPlace;
        this.pin.mark = markAt(place);
        this.pin.element.textContent = place.name;
        this.pin.width = this.pin.element.offsetWidth;
    }

    draw(scene: Scene, t: number, far: number, blocked: readonly Rect[]): void {
        const [w, h] = [this.layer.clientWidth, this.layer.clientHeight];
        const taken: Rect[] = [...blocked];
        const most = w < 640 ? 8 : 15;
        let count = 0;

        const put = (name: Name, fresh: boolean): boolean => {
            const risen = name.mark && t > name.mark.t ? name.mark : null;
            const at = scene.locate(risen?.x ?? name.place.x, risen?.y ?? name.place.y, risen ? risen.size * 0.75 : 0.6);
            if (!at) return false;
            const [x, y] = [at.x * w, at.y * h];
            const rect = { left: x - name.width / 2 - 4, right: x + name.width / 2 + 4, top: y - STEM - TALL - 2, bottom: y - 4 };
            if (rect.left < 4 || rect.right > w - 4 || rect.top < 4 || rect.bottom > h - 4 || taken.some((other) => meets(rect, other))) return false;
            taken.push(rect);
            name.element.style.transform = `translate3d(${(x - name.width / 2).toFixed(1)}px, ${(y - STEM - TALL).toFixed(1)}px, 0)`;
            name.element.dataset.state = fresh ? 'fresh' : name.place.t <= t || name === this.pin ? 'free' : 'held';
            return true;
        };
        const show = (name: Name, shown: boolean) => {
            if (name.shown === shown) return;
            name.shown = shown;
            name.element.dataset.shown = String(shown);
        };

        if (this.pinned) show(this.pin, put(this.pin, true));
        else show(this.pin, false);

        const wanted = this.names.map((name) => {
            const since = t - name.place.t;
            const { rank } = name.place;
            const fresh = since >= 0 && since < 7;
            const open = this.pinned?.name !== name.place.name && (rank === 0 || (rank === 1 ? since > -3 && since < 30 && far < 620 : since >= 0 && since < 13 && far < 420));
            return { name, fresh, order: open ? (fresh ? 0 : 10) + rank * 3 + (name.shown ? -1 : 0) : Infinity };
        }).sort((a, b) => a.order - b.order);
        for (const { name, fresh, order } of wanted) {
            const shown = order < Infinity && count < most && put(name, fresh);
            if (shown) count += 1;
            show(name, shown);
        }
    }
}
