import { projectIcon } from '@/Lib/projectIcons';

/**
 * The site's project icons. Every drawing lives in
 * `resources/data/project-icons.json` (`Lib/projectIcons.tsx` renders it), so
 * the same key renders the same mark here and in the Blade/Filament panel.
 * Add an icon by adding a key to that file; `projectIcons.test.ts` keeps the
 * two sides on the same key set.
 */
interface ProjectIconProps {
    className?: string;
}

export const SyOfficialIcon = projectIcon('syofficial');
export const RoznamaIcon = projectIcon('roznama');
export const MuslimIcon = projectIcon('muslim');
export const AdhkarIcon = projectIcon('adhkar');
export const ShamHadithsIcon = projectIcon('sham');
export const QiblaIcon = projectIcon('qibla');
export const QuranIcon = projectIcon('quran');
export const QuranRadioIcon = projectIcon('quran_radio');
export const GamesIcon = projectIcon('games');
export const Game2048Icon = projectIcon('game_2048');
export const SolitaireIcon = projectIcon('solitaire');
export const TarneebIcon = projectIcon('tarneeb');
export const TrixIcon = projectIcon('trix');
export const LudoIcon = projectIcon('ludo');
export const MicrobusIcon = projectIcon('microbus');
export const KahrabaIcon = projectIcon('kahraba');
export const BarsisIcon = projectIcon('barsis');
export const TawlaIcon = projectIcon('tawla');
export const SiniyehIcon = projectIcon('siniyeh');
export const OfficialsQuizIcon = projectIcon('officials');
export const ArbaaIcon = projectIcon('arbaa');
export const ChessIcon = projectIcon('chess');
export const JisrIcon = projectIcon('jisr');
export const GuessWhoIcon = projectIcon('guesswho');
export const PhonebookIcon = projectIcon('phonebook');
export const SyIdIcon = projectIcon('syid');
export const MuseumIcon = projectIcon('museum');
export const PartyIcon = projectIcon('party');
export const TierlistIcon = projectIcon('tierlist');
export const HouseIcon = projectIcon('house');
export const CompassIcon = projectIcon('compass');
export const PromisesIcon = projectIcon('promises');
export const GovtCvsIcon = projectIcon('govtcvs');
export const PrioritiesIcon = projectIcon('priorities');
export const SitesIcon = projectIcon('sites');
export const PopulationIcon = projectIcon('population');
export const GovAppsIcon = projectIcon('govapps');
export const TransitIcon = projectIcon('transit');
export const JusticeIcon = projectIcon('justice');
export const MartyrsIcon = projectIcon('martyrs');
export const OnThisDayIcon = projectIcon('on_this_day');
export const LiberationIcon = projectIcon('liberation');
export const MishwarIcon = projectIcon('mishwar');
export const BoardIcon = projectIcon('board');
export const RecipesIcon = projectIcon('recipes');
export const NewsIcon = projectIcon('news');
export const AnswersIcon = projectIcon('answers');
export const CodexCommunityIcon = projectIcon('codex');
export const ContributorsIcon = projectIcon('contributors');
export const CrossingsIcon = projectIcon('crossings');
export const AbroadIcon = projectIcon('abroad');
export const AlertsIcon = projectIcon('alerts');
export const JobsIcon = projectIcon('jobs');
export const UniversitiesIcon = projectIcon('universities');
export const FakeNewsTestIcon = projectIcon('fakenews');
export const CurrencyIcon = projectIcon('currency');
export const GovernoratesIcon = projectIcon('governorates');
export const NewsMapIcon = projectIcon('news_map');
export const TelecomMapIcon = projectIcon('telecom_map');
export const MinistriesIcon = projectIcon('ministries');
export const GovWebIcon = projectIcon('gov_web');
export const WildIcon = projectIcon('wild');
export const GharsIcon = projectIcon('ghars');
export const AmanIcon = projectIcon('aman');
export const AmanChecklistIcon = projectIcon('aman_checklist');
export const AmanReelsIcon = projectIcon('aman_reels');
export const AmanSimulatorIcon = projectIcon('aman_simulator');

/**
 * رئيس الجمهورية (external game): its own mark, shipped from `public/` rather
 * than drawn as an SVG, so it is the one icon that is not in the data file.
 */
export function PresidentIcon({ className = 'w-7 h-7' }: ProjectIconProps) {
    return <img src="/assets/games/president.svg" alt="" className={className} />;
}

/**
 * Every utility class the drawings use, in one scanned string.
 *
 * Tailwind reads code files (`@source "../js"` / `@source "../views"` in
 * `resources/css/app.css`), not the JSON data files the drawings are stored
 * in, so the paint tokens have to appear in a file it scans or the icons
 * render uncoloured. `projectIcons.test.ts` fails when this list and
 * `project-icons.json` disagree.
 */
export const PROJECT_ICON_PAINT_TOKENS =
    'fill-[#9D6300]/15 dark:fill-[#E2A355]/15 stroke-[#9D6300] dark:stroke-[#E2A355] fill-[#9C8D37]/35 dark:fill-[#E1D47D]/35 fill-[#53781C]/15 dark:fill-[#9FC95E]/15 stroke-[#53781C] dark:stroke-[#9FC95E] fill-[#67974E]/35 dark:fill-[#A3CC8E]/35 fill-[#8E5D9D]/15 dark:fill-[#CE9BDF]/15 stroke-[#8E5D9D] dark:stroke-[#CE9BDF] fill-[#BF799D]/35 dark:fill-[#FFB7DC]/35 fill-[#53781C] dark:fill-[#9FC95E] fill-[#007C7A]/15 dark:fill-[#58C5C1]/15 stroke-[#007C7A] dark:stroke-[#58C5C1] fill-[#007C7A] dark:fill-[#58C5C1] fill-[#4497B3]/35 dark:fill-[#8CDFFB]/35 fill-[#8E5D9D] dark:fill-[#CE9BDF] fill-[#B24E56]/15 dark:fill-[#F88D92]/15 stroke-[#B24E56] dark:stroke-[#F88D92] fill-[#C8774C]/35 dark:fill-[#FFB98D]/35 fill-[#0284C7]/15 dark:fill-[#38BDF8]/25 stroke-[#0284C7] dark:stroke-[#38BDF8] stroke-[#EF4444] dark:stroke-[#F87171] stroke-[#334155] dark:stroke-[#CBD5E1] fill-[#0284C7] dark:fill-[#38BDF8] fill-[#8B5CF6]/25 dark:fill-[#A78BFA]/30 stroke-[#7C3AED] dark:stroke-[#A78BFA] fill-[#F97316]/25 dark:fill-[#FB923C]/30 stroke-[#EA580C] dark:stroke-[#FB923C] fill-[#10B981]/15 dark:fill-[#34D399]/25 stroke-[#059669] dark:stroke-[#34D399] stroke-[#3B82F6] dark:stroke-[#60A5FA] fill-[#B24E56] dark:fill-[#F88D92]';
