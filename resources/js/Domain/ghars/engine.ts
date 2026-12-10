import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import {
    CARE_LEVELS,
    CATEGORIES,
    CLIMATE_ZONES,
    CLIMATE_ZONE_LABELS,
    GOVERNORATE_CLIMATE,
    SPACES,
    SPACE_LABELS,
    SUNLIGHT_LEVELS,
    type CareLevel,
    type Category,
    type ClimateZone,
    type PlantAdvisorItem,
    type Space,
    type SunlightLevel,
} from './ghars';

export type WaterAvailability = 'scarce' | 'moderate';
export type RecommendationTier = 'ideal' | 'good' | 'challenging' | 'not-recommended';

export interface AdvisorAnswers {
    governorateId: string;
    climateOverride: 'auto' | ClimateZone;
    space: Space;
    sunlight: SunlightLevel;
    goals: Category[];
    careLevel: CareLevel;
    waterAvailability: WaterAvailability;
    hasKidsOrPets: boolean;
}

export interface PlantRecommendation {
    plant: PlantAdvisorItem;
    score: number;
    tier: RecommendationTier;
    pros: string[];
    cons: string[];
    seasonStatus: 'plant-now' | 'wait';
    seasonNoteAr: string;
}

export const DEFAULT_ANSWERS: AdvisorAnswers = {
    governorateId: 'damascus',
    climateOverride: 'auto',
    space: 'balcony',
    sunlight: 'full',
    goals: [],
    careLevel: 'beginner',
    waterAvailability: 'moderate',
    hasKidsOrPets: false,
};

export const TIER_LABELS: Record<RecommendationTier, string> = {
    ideal: 'مثالي لظروفك',
    good: 'ينجح مع بعض الانتباه',
    challenging: 'خيار صعب هنا',
    'not-recommended': 'لا يُنصح به لظروفك',
};

const CARE_RANK: Record<CareLevel, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export function resolveClimateZone(answers: Pick<AdvisorAnswers, 'governorateId' | 'climateOverride'>): ClimateZone {
    if (answers.climateOverride !== 'auto') return answers.climateOverride;
    return GOVERNORATE_CLIMATE[answers.governorateId] ?? 'inland';
}

function tierFor(score: number): RecommendationTier {
    if (score >= 80) return 'ideal';
    if (score >= 55) return 'good';
    if (score >= 30) return 'challenging';
    return 'not-recommended';
}

function seasonalAdvice(plant: PlantAdvisorItem, currentMonth: number): { status: 'plant-now' | 'wait'; noteAr: string } {
    const months = plant.care.plantingMonths;
    if (months.includes(currentMonth)) {
        return {
            status: 'plant-now',
            noteAr: `مناسب للغرس الآن في شهر ${SYRIAN_MONTHS_AR[currentMonth - 1]}`,
        };
    }

    // Find the nearest upcoming planting month in the 12-month cycle.
    let bestOffset = 12;
    let nextMonth = months[0];
    for (const m of months) {
        const offset = (m - currentMonth + 12) % 12 || 12;
        if (offset < bestOffset) {
            bestOffset = offset;
            nextMonth = m;
        }
    }

    return {
        status: 'wait',
        noteAr: `أفضل موعد قادم للغرس: ${SYRIAN_MONTHS_AR[nextMonth - 1]}`,
    };
}

const SUN_RANK: Record<SunlightLevel, number> = { shade: 0, partial: 1, full: 2 };

/**
 * The warning for a recoverable light mismatch: whether the plant wants more
 * or less light than the user's spot gets, judged against the closest level
 * the plant accepts.
 */
function adjacentLightNote(available: SunlightLevel, accepted: SunlightLevel[]): string {
    const have = SUN_RANK[available];
    const nearest = accepted.reduce(
        (best, level) => (Math.abs(SUN_RANK[level] - have) < Math.abs(best - have) ? SUN_RANK[level] : best),
        SUN_RANK[accepted[0] ?? available],
    );

    if (nearest > have) {
        return available === 'shade'
            ? 'الإضاءة أقل مما يفضّله فيبطؤ نموه أو يقلّ إزهاره'
            : 'يحتاج شمساً مباشرة أطول مما يصل مكانك فيبطؤ نموه أو يقلّ إزهاره وإثماره';
    }

    return available === 'full'
        ? 'يفضّل إضاءة ألطف قليلاً من الشمس المباشرة الطويلة'
        : 'يفضّل ظلاً أو إضاءة غير مباشرة أهدأ من الشمس الجزئية';
}

/**
 * Deterministic scoring engine ranking all Syrian home-growable plants from
 * best (100) to worst (0) for the user's location, growing space, sunlight,
 * goals, lifestyle, water supply and household safety needs.
 */
export function scorePlant(
    plant: PlantAdvisorItem,
    answers: AdvisorAnswers,
    currentMonth = new Date().getMonth() + 1,
): PlantRecommendation {
    const zone = resolveClimateZone(answers);
    const govName = GOVERNORATES_BY_ID[answers.governorateId]?.nameAr ?? answers.governorateId;
    const isIndoorSpace = answers.space === 'indoor' || answers.space === 'window';

    const pros: string[] = [];
    const cons: string[] = [];
    let cap = 100;

    // 1. Space compatibility (25 pts)
    let spaceScore = 0;
    const spaceIndex = plant.care.spaces.indexOf(answers.space);
    if (spaceIndex !== -1) {
        spaceScore = spaceIndex === 0 ? 25 : 23;
        if (answers.space === 'balcony' || answers.space === 'rooftop' || answers.space === 'window') {
            pros.push(
                plant.care.minPotDepthCm
                    ? `ينجح في ${SPACE_LABELS[answers.space]} (أصيص بعمق ${plant.care.minPotDepthCm} سم فأكثر)`
                    : `يناسب ${SPACE_LABELS[answers.space]}`,
            );
        } else {
            pros.push(`يناسب ${SPACE_LABELS[answers.space]}`);
        }
    } else if (answers.space === 'rooftop' && plant.care.spaces.includes('balcony')) {
        spaceScore = 15;
        cons.push('يمكن تجربته على السطح مع توفير حماية من الرياح القوية');
    } else if (answers.space === 'balcony' && plant.care.spaces.includes('rooftop') && plant.care.potFriendly) {
        spaceScore = 12;
        cons.push('يحتاج مساحة وحوضاً كبيراً نسبياً على الشرفة');
    } else {
        spaceScore = 0;
        cap = Math.min(cap, 28);
        const preferred = plant.care.spaces.slice(0, 2).map((s) => SPACE_LABELS[s]).join(' أو ');
        cons.push(`لا يناسب ${SPACE_LABELS[answers.space]}؛ يحتاج ${preferred}`);
    }

    // 2. Climate & governorate fit (25 pts)
    let climateScore = 0;
    if (isIndoorSpace) {
        // Indoor microclimate protects from Syrian winter frost and peak summer heat.
        climateScore = plant.care.spaces.includes(answers.space) ? 24 : 10;
    } else {
        const zoneMatch = plant.climateZones.includes(zone);
        const govMatch = plant.governorates.includes(answers.governorateId);
        if (zoneMatch) {
            climateScore = govMatch ? 25 : 21;
            pros.push(`متأقلم مع مناخ ${govName} (${CLIMATE_ZONE_LABELS[zone]})`);
        } else {
            climateScore = 8;
            cap = Math.min(cap, 52);
            if (zone === 'mountain' && !plant.climate.frostTolerant) {
                cons.push(`حسّاس لصقيع الشتاء في ${govName} ويحتاج حماية أو إدخالاً شتاءً`);
            } else if (zone === 'steppe' && plant.climate.droughtTolerance === 'low') {
                cons.push(`حرّ وجفاف ${govName} صعبان عليه صيفاً ويحتاج تظليلاً ورياً منتظماً`);
            } else {
                cons.push(`مناخ ${govName} خارج نطاقه الأمثل ويحتاج رعاية موسمية إضافية`);
            }
        }
    }

    // 3. Sunlight match (20 pts)
    let sunScore = 0;
    const sunIdx = plant.care.sunlight.indexOf(answers.sunlight);
    if (sunIdx === 0) {
        sunScore = 20;
        pros.push('كمية الإضاءة لديك مثالية له');
    } else if (sunIdx > 0) {
        sunScore = 16;
    } else {
        // Adjacent light (partial vs full/shade) is recoverable; full vs shade is a dealbreaker.
        const opposite =
            (answers.sunlight === 'shade' && plant.care.sunlight.every((s) => s === 'full')) ||
            (answers.sunlight === 'full' && plant.care.sunlight.every((s) => s === 'shade'));
        if (opposite) {
            sunScore = 0;
            cap = Math.min(cap, 26);
            cons.push(
                answers.sunlight === 'shade'
                    ? 'يحتاج شمساً مباشرة قوية ولا ينجح في الظل'
                    : 'تحترق أوراقه تحت الشمس المباشرة القوية ويحتاج ظلاً',
            );
        } else {
            sunScore = 7;
            cap = Math.min(cap, 58);
            cons.push(adjacentLightNote(answers.sunlight, plant.care.sunlight));
        }
    }

    // 4. Target goal match (15 pts)
    let goalScore = 12;
    if (answers.goals.length > 0) {
        if (answers.goals.includes(plant.category)) {
            goalScore = 15;
        } else {
            goalScore = 3;
            cons.push('خارج الفئة التي حدّدتها كهدف رئيسي');
        }
    }

    // 5. Lifestyle, difficulty & water availability (15 pts)
    let lifestyleScore = 0;
    const careGap = CARE_RANK[plant.care.careLevel] - CARE_RANK[answers.careLevel];
    if (careGap <= 0) {
        lifestyleScore += 8;
        if (plant.care.careLevel === 'beginner') {
            pros.push('سهل العناية ومناسب للمبتدئين');
        }
    } else if (careGap === 1) {
        lifestyleScore += 4;
        cons.push('يحتاج متابعة وتقليماً منتظماً أكثر من نباتات المبتدئين');
    } else {
        lifestyleScore += 1;
        cons.push('يحتاج خبرة ومتابعة دقيقة');
    }

    if (answers.waterAvailability === 'scarce') {
        if (plant.care.waterNeed === 'low') {
            lifestyleScore += 7;
            pros.push('اقتصادي بالماء ومناسب مع تقنين المياه');
        } else if (plant.care.waterNeed === 'medium') {
            lifestyleScore += 3;
            cons.push('يحتاج رياً منتظماً مع شحّ المياه');
        } else {
            lifestyleScore += 0;
            cap = Math.min(cap, 54);
            cons.push('يستهلك ماءً كثيراً ولا يناسب شحّ المياه صيفاً');
        }
    } else {
        lifestyleScore += 7;
    }

    let raw = spaceScore + climateScore + sunScore + goalScore + lifestyleScore;

    // 6. Household safety (children & pets)
    if (answers.hasKidsOrPets && !plant.care.petAndChildSafe) {
        raw = Math.max(0, raw - 35);
        cap = Math.min(cap, 42);
        cons.unshift(plant.care.toxicityNoteAr ?? 'غير آمن للأطفال الصغار أو الحيوانات الأليفة عند البلع');
    } else if (answers.hasKidsOrPets && plant.care.petAndChildSafe) {
        pros.push('آمن للبيوت التي فيها أطفال أو حيوانات أليفة');
    }

    const score = Math.max(0, Math.min(cap, Math.round(raw)));
    const season = seasonalAdvice(plant, currentMonth);

    return {
        plant,
        score,
        tier: tierFor(score),
        pros: pros.slice(0, 3),
        cons: cons.slice(0, 3),
        seasonStatus: season.status,
        seasonNoteAr: season.noteAr,
    };
}

/** Rank every plant from best to worst for the given answers. */
export function rankPlants(
    plants: PlantAdvisorItem[],
    answers: AdvisorAnswers,
    currentMonth = new Date().getMonth() + 1,
): PlantRecommendation[] {
    return plants
        .map((plant) => scorePlant(plant, answers, currentMonth))
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            // Tie-breaker: prefer native/traditional Syrian plants and plants ready to plant now.
            const seasonDiff = (b.seasonStatus === 'plant-now' ? 1 : 0) - (a.seasonStatus === 'plant-now' ? 1 : 0);
            if (seasonDiff !== 0) return seasonDiff;
            const originOrder = { native: 0, traditional: 1, introduced: 2 };
            return originOrder[a.plant.originInSyria] - originOrder[b.plant.originInSyria];
        });
}

export function encodeAnswersToQuery(answers: AdvisorAnswers): string {
    const params = new URLSearchParams();
    params.set('gov', answers.governorateId);
    if (answers.climateOverride !== 'auto') params.set('climate', answers.climateOverride);
    params.set('space', answers.space);
    params.set('sun', answers.sunlight);
    if (answers.goals.length > 0) params.set('goals', answers.goals.join(','));
    params.set('care', answers.careLevel);
    params.set('water', answers.waterAvailability);
    if (answers.hasKidsOrPets) params.set('safe', '1');
    return params.toString();
}

export function decodeAnswersFromQuery(search: string): { answers: AdvisorAnswers; hasPreset: boolean } {
    const params = new URLSearchParams(search);
    const hasPreset = params.has('gov') || params.has('space') || params.has('sun');

    const gov = params.get('gov');
    const climate = params.get('climate');
    const space = params.get('space');
    const sun = params.get('sun');
    const care = params.get('care');
    const water = params.get('water');
    const goalsRaw = params.get('goals') ?? '';

    const goals = goalsRaw
        .split(',')
        .map((g) => g.trim())
        .filter((g): g is Category => (CATEGORIES as readonly string[]).includes(g));

    return {
        hasPreset,
        answers: {
            governorateId: gov && GOVERNORATES_BY_ID[gov] ? gov : DEFAULT_ANSWERS.governorateId,
            climateOverride:
                climate && (CLIMATE_ZONES as readonly string[]).includes(climate)
                    ? (climate as ClimateZone)
                    : 'auto',
            space: space && (SPACES as readonly string[]).includes(space) ? (space as Space) : DEFAULT_ANSWERS.space,
            sunlight:
                sun && (SUNLIGHT_LEVELS as readonly string[]).includes(sun)
                    ? (sun as SunlightLevel)
                    : DEFAULT_ANSWERS.sunlight,
            goals,
            careLevel:
                care && (CARE_LEVELS as readonly string[]).includes(care)
                    ? (care as CareLevel)
                    : DEFAULT_ANSWERS.careLevel,
            waterAvailability: water === 'scarce' ? 'scarce' : 'moderate',
            hasKidsOrPets: params.get('safe') === '1',
        },
    };
}
