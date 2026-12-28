import { useEffect, useRef, useState } from 'react';
import { eras } from '@/Domain/museum/collection';

/** The golden line of years: beside the rooms on a wide screen, a strip above them on a phone. */
export function TimeLine() {
    const listRef = useRef<HTMLOListElement>(null);
    const [here, setHere] = useState(0);

    // The era in the middle of the screen. Nothing runs while the page scrolls inside one era.
    useEffect(() => {
        const rooms = eras.map(({ id }) => document.getElementById(id)).filter((room) => room !== null);
        const watch = new IntersectionObserver(
            () => setHere(Math.max(0, rooms.filter((room) => room.getBoundingClientRect().top <= window.innerHeight * 0.45).length - 1)),
            { rootMargin: '-45% 0px -55%' },
        );
        rooms.forEach((room) => watch.observe(room));
        return () => watch.disconnect();
    }, []);

    useEffect(() => {
        const list = listRef.current, item = list?.children[here];
        if (!list || !item || list.scrollWidth <= list.clientWidth) return;
        const box = list.getBoundingClientRect(), at = item.getBoundingClientRect();
        list.scrollBy({ left: at.left + at.width / 2 - box.left - box.width / 2 });
    }, [here]);

    return (
        <nav aria-label="الخط الزمني" className="museum-line">
            <ol ref={listRef}>
                {eras.map((era, i) => (
                    <li key={era.id}>
                        <a href={`#${era.id}`} aria-current={i === here ? 'true' : undefined}>
                            <b>{era.start}</b>
                            <span>{era.name}</span>
                        </a>
                    </li>
                ))}
            </ol>
        </nav>
    );
}
