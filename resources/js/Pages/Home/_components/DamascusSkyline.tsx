import { useEffect, useState } from 'react';
import { moonLitPath } from '@/Lib/astronomy';
import type { Sky } from '../_lib/sky';
import UmayyadMosque from './UmayyadMosque';
import './skyline.css';

// Only light windows on the surrounding houses, never the moving sky or the mosque.
const windows = [
    [17.56, 127.74], [23.38, 127.74], [29.19, 127.74],
    [67.72, 125.76], [75, 125.76], [82.28, 125.76],
    [3.38, 149.74], [9.19, 149.74], [47.72, 147.76], [62.28, 147.76],
    [77.15, 155.15], [86.25, 155.15], [95.35, 155.15],
    [355.95, 126.95], [362.25, 126.95], [368.55, 126.95], [382.56, 123.74], [394.19, 123.74],
    [343, 154.95], [349.25, 154.95], [355.55, 154.95],
    [369.56, 151.74], [375.38, 151.74], [381.19, 151.74],
];

function Windows({ motion }: { motion: boolean }) {
    const [lamps, setLamps] = useState(() => windows.map((_, i) => i % 3 === 0 || i % 5 === 1));
    useEffect(() => {
        if (!motion) return;
        const timer = window.setInterval(() => {
            if (document.hidden) return;
            const on = Math.random();
            const off = Math.random();
            setLamps(previous => {
                const lit = previous.flatMap((v, i) => v ? [i] : []);
                const unlit = previous.flatMap((v, i) => v ? [] : [i]);
                const next = [...previous];
                next[lit[Math.floor(off * lit.length)]] = false;
                next[unlit[Math.floor(on * unlit.length)]] = true;
                return next;
            });
        }, 15_000);
        return () => window.clearInterval(timer);
    }, [motion]);

    return windows.map(([x, y], i) => (
        <use key={i} href="#szd-lit-window" x={x} y={y} opacity={lamps[i] ? 1 : 0}
            className="home-window" style={{ animationDelay: (i % 7) * 0.45 + 's' }} />
    ));
}

function Birds() {
    return (
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7">
            {[false, true].map(distant => (
                <g key={String(distant)} className={distant ? 'home-flock distant' : 'home-flock'}>
                    {[11, -5, 3].map((y, i) => (
                        <g key={y} transform={`translate(${i * 24} ${y}) scale(${(distant ? 0.61 : 0.93) - (i === 1 ? 0.14 : 0)})`}>
                            <g className="home-bird">
                                <path d="M-9 -4Q-4 -5 0 0" />
                                <path d="M0 0Q4 -5 9 -4" />
                            </g>
                        </g>
                    ))}
                </g>
            ))}
        </g>
    );
}

export default function DamascusSkyline({ sky, motion }: { sky: Sky | null; motion: boolean }) {
    const scene = sky?.scene ?? 'day';
    const moon = sky && moonLitPath(0, 0, 20, sky.moon.phaseAngleRad);
    return (
        <svg viewBox="0 0 510 160" aria-hidden="true" focusable="false"
            className="home-sky" data-scene={scene} data-motion={motion}>
            <defs>
                <radialGradient id="szd-halo">
                    <stop offset="0" stopColor="var(--light)" stopOpacity=".46"/>
                    <stop offset=".46" stopColor="var(--light)" stopOpacity=".11"/>
                    <stop offset="1" stopColor="var(--light)" stopOpacity="0"/>
                </radialGradient>
                <radialGradient id="szd-dayglow">
                    <stop offset="0" stopColor="var(--light)" stopOpacity=".67"/>
                    <stop offset="1" stopColor="var(--light)" stopOpacity="0"/>
                </radialGradient>
                <path id="szd-twinkle" d="M0 -3.4Q.42 -.45 2.8 0Q.47 .44 0 3.4Q-.47 .44 -2.8 0Q-.42 -.45 0 -3.4Z"/>
                <radialGradient id="szd-lamp-glow">
                    <stop stopColor="var(--light)" stopOpacity=".78"/>
                    <stop offset=".43" stopColor="var(--light)" stopOpacity=".33"/>
                    <stop offset="1" stopColor="var(--light)" stopOpacity="0"/>
                </radialGradient>
                <g id="szd-lit-window">
                    <ellipse rx="6.8" ry="7.5" fill="url(#szd-lamp-glow)"/>
                    <rect x="-1.5" y="-2.7" width="3" height="5.4" fill="var(--light)"/>
                    <path d="M-1.6 2.45h3.2" stroke="var(--light)" strokeWidth=".58"/>
                </g>
                <linearGradient id="szd-meteor-tail" x1="0" x2="1">
                    <stop stopColor="var(--light)"/>
                    <stop offset="1" stopColor="var(--light)" stopOpacity="0"/>
                </linearGradient>
                <g id="szd-streak">
                    <path d="M0 -1.05L62 0 0 1.05Z" fill="url(#szd-meteor-tail)"/>
                    <circle r="8" fill="url(#szd-halo)"/>
                    <circle r="1.85" fill="var(--light)"/>
                </g>
                <g id="szd-wisp" stroke="currentColor" strokeWidth="1.12" strokeLinecap="round">
                    <path d="M3 0H82Q79 -4 70 -4Q64 -12 54 -9C48 -19 32 -18 27 -8Q19 -10 14 -4Q6 -4 3 0Z" fill="currentColor" opacity=".23" stroke="none"/>
                    <path d="M13 -4Q19 -10 27 -8C32 -18 48 -19 54 -9Q64 -12 70 -4M0 0H50M55 0H85M22 4H67M9 4H16" fill="none"/>
                </g>
                <pattern id="szd-stone" width="4" height="4" patternUnits="userSpaceOnUse">
                    <path d="M0 4 4 0" fill="none" stroke="currentColor" strokeWidth=".55" opacity=".58"/>
                </pattern>
                <pattern id="szd-windows" width="7" height="6" patternUnits="userSpaceOnUse">
                    <path fill="currentColor" d="M2 3h2v1H2z" opacity=".41"/>
                </pattern>
                <g id="szd-homeblock" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" fill="var(--paper)">
                    <path d="M0 34V7H10V2H25V6H32V34Z"/>
                    <path d="M0 9H32M0 21H32M7 2H27M9 5H25"/>
                    <path d="M23 10H32V34H23Z" fill="url(#szd-stone)" stroke="none"/>
                    <path d="M4 13h3v5H4zM11 13h3v5h-3zM18 13h3v5h-3zM4 25h3v6H4zM11 25h3v6h-3zM18 25h3v6h-3z" fill="currentColor" stroke="none"/>
                </g>
                <g id="szd-block">
                    <use href="#szd-homeblock" transform="translate(0 10) scale(.9)"/>
                    <use href="#szd-homeblock" transform="translate(27 4) scale(.83 1.08)"/>
                    <use href="#szd-homeblock" transform="translate(46 16) scale(1.05 .76)"/>
                    <use href="#szd-homeblock" transform="translate(76 0) scale(1.04 1.21)"/>
                    <use href="#szd-homeblock" transform="translate(99 12) scale(.86 .88)"/>
                </g>
                <g id="szd-cyp">
                    <path d="M0 0C-2 2-8 29-5 38Q-3 43 .5 43Q9 42 5 23Z" fill="currentColor"/>
                    <path d="M0 5V48" stroke="currentColor" strokeWidth="1.45"/>
                    <path d="M0 17V41M0 29L-3 24M0 36L3 30" stroke="var(--paper)" strokeWidth=".65" opacity=".67" fill="none"/>
                </g>
            </defs>
            {scene === 'night' ? (
                <>
                    <g className="home-stars" fill="var(--light)">
                        <circle cx="21" cy="47" r=".75"/>
                        <circle cx="53" cy="26" r="1.1"/>
                        <circle cx="75" cy="34" r=".8"/>
                        <circle cx="116" cy="19" r="1"/>
                        <circle cx="101" cy="52" r=".8"/>
                        <circle cx="165" cy="22" r=".95"/>
                        <circle cx="198" cy="58" r="1.25"/>
                        <circle cx="246" cy="16" r="1"/>
                        <circle cx="263" cy="12" r=".65"/>
                        <circle cx="314" cy="40" r=".8"/>
                        <circle cx="337" cy="22" r="1.1"/>
                        <circle cx="353" cy="31" r=".8"/>
                        <circle cx="379" cy="55" r=".9"/>
                        <circle cx="401" cy="21" r=".8"/>
                        <circle cx="428" cy="45" r="1.1"/>
                        <g className="home-glint">
                            <use href="#szd-twinkle" x="48" y="52"/>
                            <use href="#szd-twinkle" x="184" y="36"/>
                            <use href="#szd-twinkle" x="338" y="48"/>
                        </g>
                        <g className="home-glint" style={{ animationDelay: '-2.7s' }}>
                            <use href="#szd-twinkle" x="136" y="37"/>
                            <use href="#szd-twinkle" x="257" y="58"/>
                            <use href="#szd-twinkle" x="385" y="26"/>
                        </g>
                    </g>
                    <g className="home-meteor" transform="translate(158 8) rotate(-23)">
                        <g>
                            <use href="#szd-streak"/>
                        </g>
                    </g>
                    <g className="home-meteor home-second" transform="translate(412 12) rotate(-28) scale(.8)">
                        <g>
                            <use href="#szd-streak"/>
                        </g>
                    </g>
                    {moon && (
                        <g transform="translate(229 35)">
                            <circle r="35" fill="url(#szd-halo)" opacity={sky?.moon.illumination} />
                            <circle r="20" fill="var(--paper)" />
                            <path d={moon} fill="var(--light)" />
                        </g>
                    )}
                </>
            ) : (
                <g className="home-sun" transform={`translate(${sky?.sunX ?? 216} ${sky?.sunY ?? 65})`} opacity={sky?.sunOpacity}>
                    <ellipse rx="98" ry="57" fill="url(#szd-dayglow)" opacity=".55" />
                    <circle r="49" fill="var(--sun)" />
                    <circle r="55" stroke="var(--gold)" opacity=".55" fill="none" strokeDasharray="1 3.2" />
                </g>
            )}
            <g className="home-clouds">
                <g className="home-drift" transform="translate(30 45)">
                    <use href="#szd-wisp"/>
                </g>
                <g className="home-drift home-high" transform="translate(330 27)">
                    <use href="#szd-wisp" transform="scale(.68)"/>
                </g>
                <g className="home-drift home-low" transform="translate(284 66)">
                    <use href="#szd-wisp" transform="scale(1.25 .82)"/>
                </g>
            </g>

            {scene !== 'night' && <Birds />}
            <path d="M0 76 31 68 61 74 82 66 106 64 145 79 183 89 199 86 237 92 273 85 310 78 349 83 380 73 414 72 439 76 474 69 510 80V170H0Z" fill="var(--hill)" stroke="currentColor" strokeWidth=".65" strokeOpacity=".4"/>
            <path d="M0 91 33 83 64 86 110 80 136 89 180 100 252 107 306 88 336 95 370 86 418 85 470 94 510 90V170H0Z" fill="url(#szd-windows)"/>
            <g opacity=".33" transform="translate(-13 92) scale(.68)">
                <use href="#szd-block"/>
                <use href="#szd-block" x="125" y="-8"/>
                <use href="#szd-block" x="247" y="12"/>
                <use href="#szd-block" x="370" y="0"/>
                <use href="#szd-block" x="492"/>
                <use href="#szd-block" x="618" y="3"/>
            </g>
            <g opacity=".62">
                <use href="#szd-block" x="-14" y="107"/>
                <use href="#szd-block" x="109" y="112"/>
                <use href="#szd-block" x="230" y="109"/>
                <use href="#szd-block" x="351" y="103"/>
                <use href="#szd-block" x="472" y="114"/>
            </g>
            <UmayyadMosque />
            <use href="#szd-block" x="-34" y="129"/>
            <use href="#szd-block" x="338" y="131"/>
            <use href="#szd-block" x="419" y="136"/>
            <use href="#szd-homeblock" transform="translate(70 135) scale(1.3)"/>
            <use href="#szd-homeblock" transform="translate(283 146) scale(1.3)"/>
            {(scene === 'night' || scene === 'dusk') && <Windows motion={motion} />}
            <use href="#szd-cyp" transform="translate(37 101) scale(1.4)"/>
            <use href="#szd-cyp" transform="translate(53 123)"/>
            <use href="#szd-cyp" transform="translate(110 122)"/>
            <use href="#szd-cyp" transform="translate(122 136) scale(.69)"/>
            <use href="#szd-cyp" transform="translate(307 110) scale(1.29)"/>
            <use href="#szd-cyp" transform="translate(319 125) scale(.94)"/>
            <use href="#szd-cyp" transform="translate(388 112) scale(1.35)"/>
            <use href="#szd-cyp" transform="translate(406 128) scale(.95)"/>
            <path d="M0 158H510V170H0Z" fill="var(--paper)" />
            <path d="M0 158H462" stroke="currentColor" opacity=".7" />
        </svg>
    );
}
