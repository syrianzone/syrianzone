import { formatClockHHMM, getMoonState, getSolarDaylightState } from '@/Lib/astronomy';

export type Scene = 'dawn' | 'day' | 'dusk' | 'night';
export type Preview = Scene | 'auto';

export function damascusSky(now: Date, preview: Preview) {
    // Always Damascus, independently of the visitor's weather/prayer location.
    const solar = getSolarDaylightState(now, 33.511, 36.307, 'Asia/Damascus');
    const { localClockHours, solarNoonHours, solarAltitudeDeg, sunriseHours, sunsetHours } = solar;
    const current: Scene = solarAltitudeDeg < -6 ? 'night' : solarAltitudeDeg > 9 ? 'day'
        : localClockHours < solarNoonHours ? 'dawn' : 'dusk';
    const scene = preview === 'auto' ? current : preview;
    const progress = (localClockHours - sunriseHours) / (sunsetHours - sunriseHours);
    const arc = preview === 'auto' ? Math.min(1, Math.max(0, progress))
        : preview === 'dawn' ? 0 : preview === 'dusk' ? 1 : 0.5;
    const elevation = preview === 'auto' ? solarAltitudeDeg : preview === 'day' ? 60 : -0.83;
    return {
        scene,
        time: formatClockHHMM(localClockHours - now.getUTCSeconds() / 3600),
        dawn: formatClockHHMM(sunriseHours),
        day: formatClockHHMM(solarNoonHours),
        dusk: formatClockHHMM(sunsetHours),
        // A compressed arc keeps the sun within the drawing even at midsummer.
        sunX: 216 + (arc - 0.5) * 104,
        sunY: 116 - Math.sin(elevation * Math.PI / 180) * 52,
        sunOpacity: Math.max(0, Math.min(1, (elevation + 5) / 4)),
        moon: getMoonState(now),
    };
}

export type Sky = ReturnType<typeof damascusSky>;
