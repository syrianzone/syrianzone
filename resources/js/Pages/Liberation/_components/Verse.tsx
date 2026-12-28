import { GlowingVerse } from '@/Components/GlowingVerse';

/** The verse the film closes with, under the healed map. */
export function Verse() {
    return (
        <GlowingVerse
            verse="وَٱذْكُرُوٓا۟ إِذْ أَنتُمْ قَلِيلٌ مُّسْتَضْعَفُونَ فِى ٱلْأَرْضِ تَخَافُونَ أَن يَتَخَطَّفَكُمُ ٱلنَّاسُ فَـَٔاوَىٰكُمْ وَأَيَّدَكُم بِنَصْرِهِۦ وَرَزَقَكُم مِّنَ ٱلطَّيِّبَـٰتِ لَعَلَّكُمْ تَشْكُرُونَ"
            source="سورة الأنفال، الآية 26"
            className="max-w-5xl pb-2"
            verseClassName="liberation-verse text-xl leading-[2] text-balance sm:text-3xl sm:leading-[2]"
            sourceClassName="liberation-rise mt-1"
        />
    );
}
