import { describe, expect, it } from 'vitest';
import { weatherCodeAr, weatherDescriptionAr, windFromAr, wmoIconCode } from './weather';

// Both tables come from resources/data/weather.json, which SyriaClimateService
// (the stored English wording) and the environmental-data aggregator read too.
describe('the weather vocabulary from resources/data/weather.json', () => {
    it('translates the WMO wording the population endpoint stores', () => {
        expect(weatherDescriptionAr('Clear sky')).toBe('سماء صافية');
        expect(weatherDescriptionAr('Depositing rime fog')).toBe('ضباب متجمد');
        expect(weatherDescriptionAr('thunderstorm with heavy hail')).toBe('عاصفة رعدية');
    });

    it('translates the OpenWeather wordings /api/weather sends', () => {
        expect(weatherDescriptionAr('few clouds')).toBe('غيوم قليلة');
        expect(weatherDescriptionAr('overcast clouds')).toBe('غيوم ملبدة');
        expect(weatherDescriptionAr('haze')).toBe('ضباب خفيف');
    });

    it('passes an unknown description through rather than blanking it', () => {
        expect(weatherDescriptionAr('volcanic ash')).toBe('volcanic ash');
    });

    it('labels a forecast code, and says nothing rather than guessing for an unknown one', () => {
        expect(weatherCodeAr(0)).toBe('صافية');
        expect(weatherCodeAr(63)).toBe('مطر');
        expect(weatherCodeAr(1234)).toBeNull();
    });

    it('draws a WMO code with the OpenWeather icon of the same sky', () => {
        expect(wmoIconCode(0)).toBe('01d');
        expect(wmoIconCode(3, false)).toBe('04n');
        expect(wmoIconCode(63)).toBe('10d');
        expect(wmoIconCode(81)).toBe('09d');
        expect(wmoIconCode(95)).toBe('11d');
        expect(wmoIconCode(1234)).toBeNull();
        expect(wmoIconCode(null)).toBeNull();
    });

    it('names the wind by the compass point it blows from', () => {
        expect(windFromAr(0)).toBe('شمالية');
        expect(windFromAr(350)).toBe('شمالية');
        expect(windFromAr(225)).toBe('جنوبية غربية');
        expect(windFromAr(-90)).toBe('غربية');
        expect(windFromAr(null)).toBeNull();
    });
});
