import { createElement, Suspense } from 'react';
import ReactDOMServer from 'react-dom/server';
import { createInertiaApp } from '@inertiajs/react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { describe, expect, it } from 'vitest';
import { QueryProvider } from '@/Providers/QueryProvider';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CURRENCY_FACTS } from '@/Domain/currency/facts';
import {
    AMAN_CHECKLISTS,
    AMAN_FIRST_AID,
    AMAN_REELS,
} from '@/Domain/aman/content';
import { SHAM_HADITHS } from '@/Domain/shamHadiths/data';
import telecom from '../../data/atlas-telecom.json';

/**
 * Renders a page the way the SSR server does (resources/js/ssr.tsx) and returns
 * the markup a crawler, or a visitor before JavaScript loads, receives.
 */
async function renderOnServer(component: string, props: Record<string, unknown>, url: string): Promise<string> {
    const page = {
        component,
        url,
        version: '',
        props: {
            errors: {},
            auth: { user: null },
            dev: { enabled: false, roles: [], currentRole: null },
            sitePopup: null,
            siteNavigation: null,
            ...props,
        },
    };

    const rendered = await createInertiaApp({
        page: page as never,
        render: ReactDOMServer.renderToString,
        resolve: (name: string) => import(`./${name}.tsx`),
        setup: ({ App, props: appProps }) =>
            createElement(
                DirectionProvider,
                { dir: 'rtl' },
                createElement(QueryProvider, null, createElement(Suspense, { fallback: null }, createElement(App, appProps))),
            ),
    });

    // The body also carries the page props in a `data-page` script; drop it
    // so the assertions look at rendered markup only, not at the raw data.
    const markup = (rendered as unknown as { body: string }).body.replace(/<script data-page="[^"]*"[^>]*>.*?<\/script>/s, '');
    // A browser closes a <p> before any block inside it, so the page no longer
    // matches what React sent and is drawn a second time.
    expect(markup.match(BLOCK_IN_PARAGRAPH)?.[0]).toBeUndefined();
    return markup;
}

const BLOCK_IN_PARAGRAPH = /<p[\s>](?:(?!<\/p>).)*?<(?:div|p|ul|ol|dl|table|section|article|form|h[1-6])[\s>]/s;

const entry = (id: string, name: string, number: string) => ({
    id,
    category_ar: 'الطوارئ',
    category_en: 'Emergency',
    name_ar: name,
    name_en: '',
    number,
    is_whatsapp: false,
    source_url: '',
});

const contributor = (username: string, total: number) => ({
    username,
    daily_contributions: 1,
    monthly_contributions: 10,
    yearly_contributions: 100,
    total_contributions: total,
    avatar_url: '',
});

/** An online four-in-a-row game as the API returns it. */
const arbaaGame = (overrides: Record<string, unknown> = {}) => ({
    code: 'abcd1234',
    status: 'active',
    pace: 'live',
    turn_seconds: 120,
    moves: '',
    turn: 1,
    players: { one: { handle: 'sami_99', rating: 1216 }, two: { handle: 'ليلى', rating: 1250 } },
    winner: null,
    end_reason: null,
    winning_line: [],
    rated: false,
    rating_change: null,
    turn_deadline_at: '2026-12-13T10:02:00Z',
    created_at: '2026-12-13T10:00:00Z',
    updated_at: '2026-12-13T10:00:00Z',
    version: 3,
    ...overrides,
});

/** An online chess game as the API returns it. */
const chessGame = (overrides: Record<string, unknown> = {}) => ({
    code: 'abcd1234',
    status: 'active',
    pace: 'blitz',
    initial_seconds: 300,
    increment_seconds: 3,
    moves: ['e2e4', 'e7e5'],
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    turn: 'w',
    players: { white: { handle: 'sami_99', rating: 1216 }, black: { handle: 'ليلى', rating: 1250 } },
    creator: 'w',
    winner: null,
    end_reason: null,
    draw_offer: null,
    clock: { white_ms: 287000, black_ms: 295000, running: 'w' },
    turn_deadline_at: '2026-12-14T10:04:47.000Z',
    rated: false,
    rating_change: null,
    created_at: '2026-12-14T10:00:00Z',
    updated_at: '2026-12-14T10:00:00Z',
    server_now: '2026-12-14T10:00:00.000Z',
    version: 5,
    ...overrides,
});

describe('pages render their content on the server', { timeout: 30_000 }, () => {
    it('renders the phonebook with its heading and every entry', async () => {
        const html = await renderOnServer(
            'Phonebook/Index',
            { initialData: [entry('1', 'الإسعاف', '110'), entry('2', 'الإطفاء', '113'), entry('3', 'شرطة النجدة', '112')] },
            '/phonebook',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('دليل الهاتف والواتساب');
        expect(html).toContain('الإسعاف');
        expect(html).toContain('شرطة النجدة');
    });

    it('applies a shared ?q= search on the server, so the first frame is already filtered', async () => {
        const html = await renderOnServer(
            'Phonebook/Index',
            { initialData: [entry('1', 'الإسعاف', '110'), entry('2', 'الإطفاء', '113')] },
            '/phonebook?q=113',
        );

        expect(html).toContain('الإطفاء');
        expect(html).not.toContain('الإسعاف');
        expect(html).toContain('value="113"');
    });

    it.each([
        ['Arabic-Indic digits', '١١٠', 'الإسعاف'],
        ['Persian digits', '۱۱۰', 'الإسعاف'],
        ['a local number in Arabic-Indic digits', '٠١١-٢٢٢ ٣٣٣٤', 'مشفى المواساة'],
        ['an international number in Arabic-Indic digits', '+٩٦٣ ١١ ٢٢٢٣٣٣٤', 'مشفى المواساة'],
        ['an international number in Western digits', '+963 11 2223334', 'مشفى المواساة'],
    ])('finds a stored number typed with %s', async (_label, query, expected) => {
        const entries = [entry('1', 'الإسعاف', '110'), entry('2', 'الإطفاء', '113'), entry('3', 'مشفى المواساة', '011-222 3334')];
        const html = await renderOnServer('Phonebook/Index', { initialData: entries }, `/phonebook?q=${encodeURIComponent(query)}`);

        expect(html).toContain(expected);
        for (const other of entries.filter((e) => e.name_ar !== expected)) expect(html).not.toContain(other.name_ar);
    });

    it('renders the contributors leaderboard from the list sent with the page', async () => {
        const html = await renderOnServer(
            'SyrianContributors/Index',
            { contributors: [contributor('alpha', 900), contributor('beta', 500), contributor('gamma', 300), contributor('delta', 100)] },
            '/syrian-contributors',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('أفضل المساهمين في GitHub');
        for (const name of ['alpha', 'beta', 'gamma', 'delta']) expect(html).toContain(`https://github.com/${name}`);
        // The list is already in the first frame, so the loading message is not.
        expect(html).not.toContain('جاري تحميل البيانات');
    });

    it('still gives the contributors page a heading and a landmark when it has no list yet', async () => {
        const html = await renderOnServer('SyrianContributors/Index', { contributors: [] }, '/syrian-contributors');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        // With nothing to send, the server render shows the loading state in words.
        expect(html).toContain('جاري تحميل البيانات...');
    });

    it('renders the Codex hub, project detail, and unified developers directory on the server', async () => {
        const sampleProject = {
            id: 1,
            slug: 'syrian-zone',
            name: 'Syrian Zone',
            name_ar: 'المساحة السورية (Syrian Zone)',
            tagline_ar: 'بوابة مدنية سورية مفتوحة المصدر.',
            description_ar: 'جهد تعاوني مفتوح المصدر للشأن السوري.',
            category: 'civic',
            status: 'active',
            github_repo: 'syrianzone/syrianzone',
            github_url: 'https://github.com/syrianzone/syrianzone',
            homepage_url: 'https://syrian.zone',
            docs_url: null,
            license: 'MIT',
            primary_language: 'TypeScript',
            languages: ['TypeScript', 'PHP'],
            topics: ['syria', 'open-source'],
            maintainers: [{ github: 'hadealahmad', name: 'هادي الأحمد', role_ar: 'مؤسس' }],
            stars_count: 103,
            forks_count: 30,
            open_issues_count: 16,
            repo_pushed_at: '2026-12-24T22:19:24Z',
            github_synced_at: '2026-12-25T08:15:00Z',
            looking_for_contributors: true,
            contribution_guide_ar: 'اقرأ ملف AGENTS.md قبل البدء.',
            is_featured: true,
            is_own_repo: true,
            is_hidden: false,
            sort_order: 1,
            version: 1,
            updated_at: null,
        };
        const sampleDev = {
            username: 'hadealahmad',
            display_name: 'هادي الأحمد',
            avatar_url: 'https://github.com/hadealahmad.png',
            github_url: 'https://github.com/hadealahmad',
            weekly_contributions: 3,
            monthly_contributions: 40,
            yearly_contributions: 500,
            total_contributions: 2500,
            is_maintainer: true,
            projects: [{
                slug: 'syrian-zone',
                name_ar: 'المساحة السورية',
                commits: 1200,
                weekly_contributions: 1,
                monthly_contributions: 12,
                yearly_contributions: 300,
                role_ar: 'مؤسس',
            }],
        };
        const sampleCommunity = {
            discord: {
                invite_url: 'https://discord.gg/NqE8849VzA',
                title_ar: 'مجتمع كوديكس سوريا على ديسكورد',
                subtitle_ar: 'مساحة المشاريع السورية مفتوحة المصدر.',
                channels: [],
            },
            charter: [],
            getting_started: [],
            resources: [],
        };

        const hubHtml = await renderOnServer(
            'Codex/Index',
            {
                featured_projects: [sampleProject],
                community: sampleCommunity,
                top_developers: [sampleDev],
                stats: {
                    projects_count: 1,
                    developers_count: 1,
                    looking_for_contributors_count: 1,
                    languages_count: 1,
                    total_stars: 103,
                },
            },
            '/codex',
        );
        expect(hubHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(hubHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(hubHtml).toContain('مجتمع كوديكس سوريا');
        expect(hubHtml).toContain('المساحة السورية (Syrian Zone)');

        const projectsHtml = await renderOnServer(
            'Codex/Projects',
            {
                projects: [sampleProject],
                stats: {
                    projects_count: 1,
                    developers_count: 1,
                    looking_for_contributors_count: 1,
                    languages_count: 1,
                    total_stars: 103,
                },
                synced_at: '2026-12-25T08:15:00Z',
                discord_invite_url: 'https://discord.gg/NqE8849VzA',
            },
            '/codex/projects',
        );
        expect(projectsHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(projectsHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(projectsHtml).toContain('دليل المشاريع السورية مفتوحة المصدر');

        const sharedProjects = await renderOnServer(
            'Codex/Projects',
            {
                projects: [
                    sampleProject,
                    { ...sampleProject, slug: 'archived-project', name_ar: 'مشروع مؤرشف', status: 'archived' },
                    { ...sampleProject, slug: 'apache-project', name_ar: 'مشروع أباتشي', license: 'Apache-2.0' },
                ],
                synced_at: null,
            },
            '/codex/projects?status=active&license=MIT',
        );
        expect(sharedProjects).toContain('href="/codex/projects/syrian-zone"');
        expect(sharedProjects).not.toContain('href="/codex/projects/archived-project"');
        expect(sharedProjects).not.toContain('href="/codex/projects/apache-project"');

        const showHtml = await renderOnServer(
            'Codex/Show',
            {
                project: sampleProject,
                related: [],
                discord_invite_url: 'https://discord.gg/NqE8849VzA',
            },
            '/codex/projects/syrian-zone',
        );
        expect(showHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(showHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(showHtml).toContain('https://github.com/syrianzone/syrianzone');

        const exploreProps = {
            developers: [sampleDev],
            github_contributors: [
                {
                    username: 'firasuke',
                    avatar_url: 'https://github.com/firasuke.png',
                    github_url: 'https://github.com/firasuke',
                    daily_contributions: 4,
                    monthly_contributions: 50,
                    yearly_contributions: 1000,
                    total_contributions: 14000,
                },
            ],
            stats: {
                developers_count: 1,
                github_contributors_count: 1,
                projects_count: 1,
                maintainers_count: 1,
            },
            discord_invite_url: 'https://discord.gg/NqE8849VzA',
            synced_at: '2026-12-25T19:35:40Z',
        };
        const exploreHtml = await renderOnServer('Codex/Explore', exploreProps, '/codex/explore');
        expect(exploreHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(exploreHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(exploreHtml).toContain('المساهمون في المشاريع السورية مفتوحة المصدر');
        expect(exploreHtml).toContain('https://github.com/hadealahmad');

        const githubHtml = await renderOnServer('Codex/Explore', exploreProps, '/codex/explore?scope=github&q=firas');
        expect(githubHtml).toContain('https://github.com/firasuke');
        expect(githubHtml).not.toContain('https://github.com/hadealahmad');
    });

    it('renders the chess board left to right on the server, one labelled button per square', async () => {
        const html = await renderOnServer('Games/Chess/Index', {}, '/games/chess');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('شطرنج');
        expect(html).toContain('dir="ltr"');
        expect(html.match(/<button[^>]*aria-label="[a-h][1-8]،/g)).toHaveLength(64);
        expect(html).toContain('data-chess-board="mosaic"');
        // 32 pieces, one beside each player and one for each opponent of the evening.
        expect(html.match(/data-chess-set="pearl"/g)?.length).toBeGreaterThanOrEqual(34);
        expect(html).toContain('aria-label="e1، الملك أبيض"');
        expect(html).toContain('aria-label="d8، الوزير أسود"');
        expect(html).toContain('aria-label="e4، فارغة"');
        // White at the bottom: a8 is drawn first, h1 last.
        expect(html.indexOf('aria-label="a8،')).toBeLessThan(html.indexOf('aria-label="h1،'));
    });

    it('seats the first opponent across the chess board, with the reader to move', async () => {
        const text = (await renderOnServer('Games/Chess/Index', {}, '/games/chess')).replaceAll('<!-- -->', '');

        expect(text).toContain('مكدوس');
        expect(text).toContain('أنت<span class="sr-only">، الدور هنا</span>');
        expect(text).toContain('aria-label="تراجع عن آخر نقلة"');
    });

    it('opens the chess online lobby from ?mode=online, with a sign-in link for guests', async () => {
        const html = await renderOnServer('Games/Chess/Index', {}, '/games/chess?mode=online');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html).toContain('سجّل الدخول للعب أونلاين');
        expect(html).toContain('/auth/google?redirect=%2Fgames%2Fchess%3Fmode%3Donline');
        expect(html).toContain('60 ثانية');
        expect(html).toContain('5 دقائق + 3 ثوانٍ');
        expect(html).toContain('10 دقائق + 5 ثوانٍ');
        expect(html).not.toContain('يومية');
        expect(html).not.toContain('aria-label="e1، الملك أبيض"');
    });

    it('renders an online chess game with both players, clocks and the move list', async () => {
        const html = await renderOnServer('Games/Chess/Online', { game: chessGame() }, '/games/chess/play/abcd1234');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('مباراة أونلاين');
        expect(html).toContain('href="/games/chess/players/sami_99"');
        expect(html).toContain(`href="/games/chess/players/${encodeURIComponent('ليلى')}"`);
        expect(html).toContain('1216');
        expect(html).toContain('1250');
        expect(html).toContain('4:47');
        expect(html).toContain('4:55');
        expect(html).toContain('e4');
        expect(html).toContain('aria-label="e4، البيدق أبيض"');
    });

    it('renders a waiting chess game with an invite for guests', async () => {
        const html = await renderOnServer(
            'Games/Chess/Online',
            { game: chessGame({ status: 'waiting', moves: [], fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', players: { white: null, black: { handle: 'ليلى', rating: 1250 } }, creator: 'b', clock: { white_ms: 300000, black_ms: 300000, running: null } }) },
            '/games/chess/play/abcd1234',
        );

        expect(html).toContain('ينتظر خصماً');
        expect(html).toContain('سجّل الدخول لتنضم إلى هذه المباراة.');
        expect(html).toContain('بانتظار خصم');
    });

    it('renders a finished chess game with the result and rating changes', async () => {
        const html = await renderOnServer(
            'Games/Chess/Online',
            {
                game: chessGame({
                    status: 'finished',
                    moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
                    fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
                    winner: 'b',
                    end_reason: 'checkmate',
                    rated: true,
                    rating_change: { white: -16, black: 16 },
                    clock: { white_ms: 280000, black_ms: 290000, running: null },
                    turn_deadline_at: null,
                }),
            },
            '/games/chess/play/abcd1234',
        );

        expect(html).toContain('كش مات: فاز ليلى (الأسود).');
        expect(html).toContain('+16');
        expect(html).toContain('-16');
        expect(html).toContain('Qh4#');
        expect(html).toContain('sz-chess-sq--check');
    });

    it('renders the chess leaderboard and a chess player', async () => {
        const players = [{ handle: 'sami_99', rating: 1316, wins: 9, losses: 2, draws: 1, games: 12, rank: 1 }];
        const board = await renderOnServer('Games/Chess/Leaderboard', { players }, '/games/chess/leaderboard');
        expect(board.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(board).toContain('ترتيب لاعبي الشطرنج');
        expect(board).toContain('href="/games/chess/players/sami_99"');

        const empty = await renderOnServer('Games/Chess/Leaderboard', { players: [] }, '/games/chess/leaderboard');
        expect(empty).toContain('لا لاعبين مصنّفين بعد');

        const player = await renderOnServer(
            'Games/Chess/Player',
            {
                player: players[0],
                recent: [chessGame({ status: 'finished', winner: 'b', end_reason: 'resign', rated: true, rating_change: { white: -15, black: 15 } })],
            },
            '/games/chess/players/sami_99',
        );
        expect(player.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(player).toContain('آخر المباريات');
        expect(player).toContain('خسارة');
        expect(player).toContain('-15');
        expect(player).toContain('href="/games/chess/play/abcd1234"');
    });

    it('renders the four-in-a-row board on the server, one labelled button per column', async () => {
        const html = await renderOnServer('Games/Arbaa/Index', {}, '/games/arbaa');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('الأربعة تربح');
        expect(html).toContain('مكدوس');
        expect(html).toContain('، الدور هنا');
        for (let col = 1; col <= 7; col++) {
            expect(html).toContain(`aria-label="العمود ${col}، 6 خانات فارغة"`);
        }
    });

    it('opens the four-in-a-row online lobby from ?mode=online, with a sign-in link for guests', async () => {
        const html = await renderOnServer('Games/Arbaa/Index', {}, '/games/arbaa?mode=online');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('سجّل الدخول للعب أونلاين');
        expect(html).toContain('/auth/google?redirect=%2Fgames%2Farbaa%3Fmode%3Donline');
        expect(html).not.toContain('aria-label="العمود 1، 6 خانات فارغة"');
    });

    it('renders a waiting online four-in-a-row game with its board and invite', async () => {
        const html = await renderOnServer(
            'Games/Arbaa/Online',
            { game: arbaaGame({ status: 'waiting', players: { one: { handle: 'sami_99', rating: 1216 }, two: null } }) },
            '/games/arbaa/play/abcd1234',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('مباراة أونلاين سريعة: دقيقتان للحركة');
        expect(html).toContain('href="/games/arbaa/players/sami_99"');
        expect(html).toContain('بانتظار خصم');
        expect(html).toContain('سجّل الدخول لتنضم إلى هذه المباراة.');
        for (let col = 1; col <= 7; col++) {
            expect(html).toContain(`aria-label="العمود ${col}، 6 خانات فارغة"`);
        }
    });

    it('renders a finished online four-in-a-row game with the result and rating changes', async () => {
        const html = await renderOnServer(
            'Games/Arbaa/Online',
            {
                game: arbaaGame({
                    status: 'finished',
                    moves: '1212121',
                    winner: 1,
                    end_reason: 'line',
                    winning_line: [14, 21, 28, 35],
                    rated: true,
                    rating_change: { one: 16, two: -16 },
                    turn_deadline_at: null,
                }),
            },
            '/games/arbaa/play/abcd1234',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('فاز sami_99 بأربعة متتالية.');
        expect(html).toContain('+16');
        expect(html).toContain('-16');
        expect(html).toContain('sz-tin__disc--won');
        expect(html).toContain('aria-label="العمود 1، 2 خانات فارغة"');
    });

    it('renders the four-in-a-row leaderboard as a table of players', async () => {
        const players = [
            { handle: 'sami_99', rating: 1316, wins: 9, losses: 2, draws: 1, games: 12, rank: 1 },
            { handle: 'ليلى', rating: 1250, wins: 4, losses: 3, draws: 0, games: 7, rank: 2 },
        ];
        const html = await renderOnServer('Games/Arbaa/Leaderboard', { players }, '/games/arbaa/leaderboard');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('المتصدرون');
        expect(html).toContain('<table');
        expect(html).toContain('href="/games/arbaa/players/sami_99"');
        expect(html).toContain(`href="/games/arbaa/players/${encodeURIComponent('ليلى')}"`);
        expect(html).toContain('1316');
    });

    it('renders an empty four-in-a-row leaderboard', async () => {
        const html = await renderOnServer('Games/Arbaa/Leaderboard', { players: [] }, '/games/arbaa/leaderboard');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html).toContain('لا لاعبين مصنّفين بعد');
    });

    it('renders a four-in-a-row player with their record and recent games', async () => {
        const html = await renderOnServer(
            'Games/Arbaa/Player',
            {
                player: { handle: 'sami_99', rating: 1316, wins: 9, losses: 2, draws: 1, games: 12, rank: 1 },
                recent: [
                    arbaaGame({
                        status: 'finished',
                        winner: 2,
                        end_reason: 'resign',
                        rated: true,
                        rating_change: { one: -15, two: 15 },
                        updated_at: '2026-12-10T12:00:00Z',
                    }),
                ],
            },
            '/games/arbaa/players/sami_99',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('sami_99');
        expect(html).toContain('آخر المباريات');
        expect(html).toContain('خسارة');
        expect(html).toContain('-15');
        expect(html).toContain('2026');
        expect(html).toContain('href="/games/arbaa/play/abcd1234"');
    });

    it('renders prayer city monthly timetable, qibla, FAQ, and links on the server', async () => {
        const html = await renderOnServer(
            'Muslim/Prayer/Index',
            {
                initialCity: 'aleppo',
                initialCityName: 'حلب',
                initialPrayer: {
                    governorate: 'aleppo',
                    method: 3,
                    timings: { Fajr: '05:49', Sunrise: '07:19', Dhuhr: '12:19', Asr: '15:00', Maghrib: '17:18', Isha: '18:43' },
                    hijri: { day: '16', month: 'جمادى الآخرة', year: '1448' },
                },
                monthlyCalendar: {
                    year: 2026,
                    month: 11,
                    month_ar: 'تشرين الثاني',
                    days: [
                        {
                            date: '2026-11-26',
                            gregorian_day: 26,
                            weekday_ar: 'الخميس',
                            hijri_day: '16',
                            hijri_month: 'جمادى الآخرة',
                            hijri_year: '1448',
                            timings: { Fajr: '05:49', Sunrise: '07:19', Dhuhr: '12:19', Asr: '15:00', Maghrib: '17:18', Isha: '18:43' },
                        },
                    ],
                },
                qibla: {
                    degrees: 173.4,
                    direction_ar: 'الجنوب',
                    description_ar: 'يتجه القبلة في حلب بزاوية 173.4° من الشمال الحقيقي باتجاه الجنوب نحو الكعبة المشرفة.',
                },
                todayInfo: { iso: '2026-11-26', gregorian_ar: 'الخميس، 26 تشرين الثاني 2026' },
            },
            '/muslim/prayer/aleppo',
        );

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('مواقيت الصلاة في حلب');
        expect(html).toContain('aria-current="date"');
        expect(html).toContain('173.4°');
        expect(html).toContain('/muslim/ramadan/aleppo');
        expect(html).toContain('مواقيت الصلاة في محافظات أخرى');
    });

    it('renders Morning and Evening Adhkar on the server with one h1, one main, and authentic entries', async () => {
        const html = await renderOnServer('Muslim/Adhkar/Index', {}, '/muslim/adhkar');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('أذكار الصباح');
        expect(html).toContain('أذكار المساء');
        expect(html).toContain('الْحَمْدُ لِلَّهِ وَحْدَهُ');
    });

    it('renders the al-Sham hadiths on the server with their references', async () => {
        const html = await renderOnServer('Muslim/Sham/Index', {}, '/muslim/sham');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html.match(/<article[\s>]/g)).toHaveLength(SHAM_HADITHS.length);
        for (const hadith of SHAM_HADITHS) {
            expect(html, hadith.id).toContain(`id="${hadith.id}"`);
            expect(html, hadith.id).toContain(`href="${hadith.url}"`);
        }
        expect(html).toContain('صحيح البخاري');
        expect(html).toContain('اقرأ الحديث كاملاً');
    });

    it('renders only the first 30 govtcvs cards on SSR while keeping every official link in the index', async () => {
        const officials = Array.from({ length: 45 }, (_, idx) => ({
            id: `off-${idx + 1}`,
            slug: `official-${idx + 1}`,
            full_name_ar: `المسؤول رقم ${idx + 1}`,
            display_name_ar: `المسؤول رقم ${idx + 1}`,
            full_name_en: null,
            honorific_ar: null,
            bio_summary_ar: null,
            birth_place_ar: null,
            office_status: 'in_office',
            highest_tier: 'minister',
            cv_completeness: 'full_cv',
            portrait_url: null,
            first_seen_in_office_at: '2025-03-29',
            tenures_count: 1,
            active_tenure: {
                institution_id: 'min-energy',
                institution_name_ar: 'وزارة الطاقة',
                role_title_ar: 'وزير الطاقة',
                tier: 'minister',
                government_phase: 'transitional_2025',
                started_at: '2025-03-29',
                start_date_precision: 'exact',
                ended_at: null,
                end_date_precision: null,
                is_acting: false,
            },
        }));

        const html = await renderOnServer(
            'GovtCvs/Index',
            {
                officials,
                stats: {
                    total: 45,
                    in_office: 45,
                    out_of_office: 0,
                    uncertain: 0,
                    full_cv: 45,
                    total_movements: 45,
                },
                institutions: [{ id: 'min-energy', name_ar: 'وزارة الطاقة' }],
            },
            '/govtcvs',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('عرض المزيد (تبقّى 15)');
        expect(cleanHtml).toContain('جميع المسؤولين');
        // 30 card headings + 1 directory index heading ("جميع المسؤولين")
        expect(cleanHtml.match(/<h2[\s>]/g)).toHaveLength(31);
        // Every official still has a real <a href> in SSR HTML
        for (const official of officials) {
            expect(cleanHtml).toContain(`href="/govtcvs/${official.slug}"`);
        }
    });

    it('says on each movement card whether the post was taken or left, and marks an estimated date', async () => {
        const movement = {
            id: 't1:appointed',
            tenure_id: 't1',
            movement_kind: 'transition',
            date: '2025-03-29',
            date_precision: 'exact',
            official_slug: 'official-1',
            official_name_ar: 'المسؤول الأول',
            official_honorific_ar: null,
            official_portrait_url: null,
            official_office_status: 'in_office',
            role_title_ar: 'معاون وزير',
            institution_id: null,
            institution_name_ar: null,
            tier: 'deputy_minister',
            government_phase: 'transitional_2025',
            decree_ref: null,
            end_reason: null,
            predecessor: null,
            successor: null,
            source_url: null,
        };
        const html = await renderOnServer(
            'GovtCvs/Movements',
            {
                movements: [
                    { ...movement, id: 't1:ended', date: '2026-07-15', date_precision: 'inferred_successor', end_reason: 'promoted' },
                    movement,
                ],
                institutions: [],
            },
            '/govtcvs/movements',
        );
        const [, left, taken] = html.replace(/<!-- -->/g, '').split(/<li class="relative">/);

        expect(left).toContain('مغادرة المنصب');
        expect(left).toContain('ترقية إلى منصب أعلى');
        expect(left).toContain('مُستنتج من تعيين الخلف');
        expect(taken).toContain('تولّي المنصب');
        expect(taken).not.toContain('مغادرة المنصب');
        expect(taken).not.toContain('مُستنتج');
        expect(html).not.toContain('على رأس عمله');
    });

    it('marks an estimated end date on an official’s page and card, and counts the posts in words', async () => {
        const dates = {
            started_at: '2025-03-29',
            start_date_precision: 'exact',
            ended_at: '2026-07-15',
            end_date_precision: 'inferred_successor',
        };
        const post = { ...dates, id: 't1', role_title_ar: 'معاون وزير', tier: 'deputy_minister', government_phase: 'transitional_2025', status: 'ended', is_acting: false };
        const { default: CareerTimeline } = await import('@/Domain/govtcvs/CareerTimeline');
        const { default: OfficialCard } = await import('@/Domain/govtcvs/OfficialCard');
        const timeline = ReactDOMServer.renderToStaticMarkup(createElement(CareerTimeline, { tenures: [post] as never }));
        const card = ReactDOMServer.renderToStaticMarkup(
            createElement(OfficialCard, {
                official: { slug: 'official-1', full_name_ar: 'المسؤول', display_name_ar: 'المسؤول', office_status: 'out_of_office', cv_completeness: 'partial_bio', tenures_count: 2, active_tenure: post } as never,
            }),
        );

        expect(timeline).toContain('مُستنتج من تعيين الخلف');
        expect(card).toContain('مُستنتج من تعيين الخلف');
        expect(card).toContain('منصبان');
    });

    it('renders roznama lead with Gregorian/Hijri dates, next holiday, Ramadan countdown, and calendar keywords', async () => {
        const html = await renderOnServer(
            'Roznama/Index',
            {
                serverYear: 2026,
                serverToday: {
                    iso: '2026-11-26',
                    gregorianAr: 'الخميس، 26 تشرين الثاني 2026',
                    hijriAr: '16 جمادى الآخرة 1448 هـ',
                },
                ramadan: {
                    hijriYear: 1448,
                    expectedStartDate: '2027-02-08',
                    expectedEndDate: '2027-03-08',
                    daysLeft: 74,
                    status: 'upcoming',
                },
            },
            '/roznama',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('الروزنامة السورية 2026');
        expect(cleanHtml).toContain('التقويم');
        expect(cleanHtml).toContain('روزناما');
        expect(cleanHtml).toContain('الخميس، 26 تشرين الثاني 2026');
        expect(cleanHtml).toContain('16 جمادى الآخرة 1448 هـ');
        expect(cleanHtml).toContain('عيد التحرير الوطني');
        expect(cleanHtml).toContain('كم باقي على رمضان 1448؟');
        expect(cleanHtml).toContain('متبقٍ 74 يوماً');
        expect(cleanHtml).toContain('href="/muslim/ramadan"');
        // Lunar & daylight observatory renders deterministically on SSR
        expect(cleanHtml).toContain('الطور القمري اليوم');
        expect(cleanHtml).toContain('طول النهار');
        expect(cleanHtml).toContain('طول الليل');
        expect(cleanHtml).toContain('قوس الأفق والنهار');
        expect(cleanHtml).toContain('مواقيت الصلاة في دمشق');
    });

    it('renders transit city H1, intro with route count/last update, and crawlable route links with fares', async () => {
        const city = {
            id: 'damascus',
            nameAr: 'دمشق',
            nameEn: 'Damascus',
            status: 'active',
            zoom: 12,
            center: [36.29, 33.51],
            bounds: [[36.2, 33.45], [36.38, 33.57]],
            routeCount: 2,
            mapGroup: ['damascus', 'rif-dimashq'],
            mapGroupLabel: 'دمشق الكبرى',
        };
        const rifCity = {
            ...city,
            id: 'rif-dimashq',
            nameAr: 'ريف دمشق',
            nameEn: 'Rif Dimashq',
            routeCount: 1,
        };
        const routes = [
            { id: 'damascus-001', cityId: 'damascus', nameAr: 'برزة البلد - شارع الثورة', nameEn: null, colorIndex: 0, priceOld: 2500, priceNew: 25, stopsCount: 12 },
            { id: 'rif-001', cityId: 'rif-dimashq', nameAr: 'جرمانا - البرامكة', nameEn: null, colorIndex: 1, priceOld: 3000, priceNew: 30, stopsCount: 9 },
        ];

        const html = await renderOnServer(
            'Transit/city/[id]/Index',
            { id: 'damascus', city, cities: [city, rifCity], routes, lastUpdated: '2026-07-24' },
            '/transit/city/damascus',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('خطوط السرافيس في دمشق — خريطة ومسارات وأجرة');
        expect(cleanHtml).toContain('2 خط سيرفيس');
        expect(cleanHtml).toContain('آخر تحديث:');
        expect(cleanHtml).toContain('اختر خطاً من القائمة أو ابحث في الخريطة');
        expect(cleanHtml).toContain('href="/transit/city/damascus?route=damascus-001"');
        expect(cleanHtml).toContain('href="/transit/city/damascus?route=rif-001"');
        expect(cleanHtml).toContain('برزة البلد - شارع الثورة');
        expect(cleanHtml).toContain('25 ل.س');
    });

    it('renders the shared address of one governorate with its members, the elected and the appointed apart', async () => {
        const html = (await renderOnServer('House/Index', { members2026: [] }, '/house?governorate=latakia#members')).replace(/<!-- -->/g, '');
        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html).toMatch(/<h2[^>]*>اللاذقية<\/h2>/);
        expect(html).toContain('10 أعضاء');
        expect(html).toMatch(/aria-label="انتخابات"[^]*aria-label="تعيين"[^]*مادونا سهيل بشارة[^]*aria-label="أعضاء سابقون"[^]*مضر وفيق حمدان[^]*مستقيل/);
        expect(await renderOnServer('House/Index', { members2026: [] }, '/house?governorate=nowhere')).toContain('القاعة');
    });

    it('says beside every name on /house how the member came to the seat, or why they left it', async () => {
        const html = (await renderOnServer('House/Index', { members2026: [] }, '/house')).replace(/<!-- -->/g, '');
        const lineOf = (number: string): string => html.match(new RegExp(`<li[^>]*><a[^>]*href="/house/members/${number}"[^]*?</li>`))?.[0].replace(/<[^>]+>/g, '|') ?? '';
        expect(lineOf('197')).toMatch(/مضر وفيق حمدان\|+مستقيل/);
        const lines = [...html.matchAll(/<li[^>]*><a[^>]*href="\/house\/members\/\d+"[^]*?<\/li>/g)].map(([line]) => line);
        expect(lines).toHaveLength(207);
        expect(lines.filter((line) => line.includes('انتخابات'))).toHaveLength(136);
        expect(lines.filter((line) => line.includes('تعيين'))).toHaveLength(70);
    });

    it('does not put a member with no recorded selection method under the elected or the appointed', async () => {
        const row = { governorate_ar: 'إدلب', district: 'حارم', town: '', gender: 'M', birth_year: '', age: '', category: '', status: 'active' };
        const html = await renderOnServer('House/Index', { members2026: [
            { ...row, member_number: '1', name_ar: 'أول', selection_method: 'انتخابات' },
            { ...row, member_number: '2', name_ar: 'ثان', selection_method: null },
        ] }, '/house?governorate=idlib');
        expect(html).toMatch(/aria-label="غير محدد"[^]*ثان/);
    });

    it('renders house members grouped by governorate with member page links and member detail page without raw gender codes', async () => {
        const houseHtml = await renderOnServer('House/Index', { members2026: [] }, '/house');
        const cleanHouse = houseHtml.replace(/<!-- -->/g, '');
        expect(cleanHouse.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHouse.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHouse).toContain('أعضاء مجلس الشعب السوري 2026: الأسماء حسب المحافظة');
        expect(cleanHouse).toContain('أسماء أعضاء مجلس الشعب السوري حسب المحافظة');
        expect(cleanHouse).toContain('href="/house/members/73"');
        expect(cleanHouse).toContain('مصطفى عبدالوهاب موسى');
        // One spelling per governorate, whatever the roster's source wrote.
        expect(cleanHouse).toContain('إدلب');
        expect(cleanHouse).not.toContain('ادلب');
        expect(cleanHouse).not.toContain('حماه');
        // A member who resigned is not counted.
        expect(cleanHouse).toContain('206 أعضاء');
        expect(cleanHouse).not.toContain('207 أعضاء');

        const memberHtml = await renderOnServer(
            'House/Show',
            {
                member: {
                    name_ar: 'فاطمة عبد اللطيف اليوسف',
                    governorate_ar: 'ادلب',
                    governorate_display_ar: 'إدلب',
                    district: 'ادلب',
                    town: '',
                    gender: 'F',
                    birth_year: '1991',
                    age: '34',
                    selection_method: 'تعيين',
                    category: '',
                    status: 'active',
                    member_number: '176',
                    management_position: '',
                    facebook_url: '',
                    twitter_url: '',
                },
                sameGovernorateMembers: [
                    { member_number: '73', name_ar: 'مصطفى عبدالوهاب موسى', district: 'جسر الشغور', management_position: 'نائب أول لرئيس المجلس', selection_method: 'انتخابات' },
                ],
                sourceUrl: 'https://omrandirasat.org/test',
            },
            '/house/members/176',
        );

        const cleanMember = memberHtml.replace(/<!-- -->/g, '');
        expect(cleanMember.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanMember.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanMember).toContain('عضوة مجلس الشعب السوري عن محافظة إدلب');
        expect(cleanMember).toContain('أنثى');
        expect(cleanMember).not.toContain('>F<');
        // The district is the governorate's own name here: same spelling, and not repeated in brackets.
        expect(cleanMember).toContain('المنطقة / الدائرة');
        expect(cleanMember).not.toContain('ادلب');
        expect(cleanMember).not.toContain('(إدلب)');
        expect(cleanMember).toContain('href="/house"');
        expect(cleanMember).toContain('href="/house/members/73"');
        expect(cleanMember).toContain('https://omrandirasat.org/test');
    });

    it('renders the governorates hub with its SSR SVG map and all 14 governorate links', async () => {
        const html = await renderOnServer(
            'Governorates/Index',
            {
                governorates: [
                    {
                        id: 'damascus',
                        name_ar: 'دمشق',
                        name_en: 'Damascus',
                        pcode: 'SY01',
                        centre_ar: 'دمشق',
                        area_sqkm: 117,
                        icon_path: '/syid-assets/icons/governorates/with-frame/damascus-sword.svg',
                        landmark_ar: 'السيف الدمشقي',
                        population: { value: 1903000, year: '2026', as_of: '2026-09', period_ar: 'أيلول 2026', source_ar: 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة', source_url: 'https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm', note: 'تقديرات وليست تعداداً سكانياً.' },
                    },
                    {
                        id: 'aleppo',
                        name_ar: 'حلب',
                        name_en: 'Aleppo',
                        pcode: 'SY02',
                        centre_ar: 'حلب',
                        area_sqkm: 19891,
                        icon_path: '/syid-assets/icons/governorates/with-frame/aleppo-citadel.svg',
                        landmark_ar: 'قلعة حلب',
                        population: { value: 5876543, year: '2026', as_of: '2026-09', period_ar: 'أيلول 2026', source_ar: 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة', source_url: 'https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm', note: 'تقديرات وليست تعداداً سكانياً.' },
                    },
                ],
                populationMeta: { year: '2026', as_of: '2026-09', period_ar: 'أيلول 2026', source_ar: 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة', source_url: 'https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm', note: 'تقديرات وليست تعداداً سكانياً.', total: 7779543 },
                svgMap: {
                    viewBox: '0 0 600 520',
                    width: 600,
                    height: 520,
                    shapes: [
                        { id: 'damascus', name_ar: 'دمشق', path: 'M10 10L20 10L20 20Z', label_x: 15, label_y: 15 },
                        { id: 'aleppo', name_ar: 'حلب', path: 'M30 10L50 10L50 30Z', label_x: 40, label_y: 20 },
                    ],
                },
                iconCredit: { name_ar: 'ولاء', x_url: 'https://x.com/walaa_akdesign', instagram_url: 'https://www.instagram.com/walaa_akdesign/' },
            },
            '/governorates',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('محافظات سوريا الأربع عشرة');
        expect(cleanHtml).toContain('href="/governorates/damascus"');
        expect(cleanHtml).toContain('href="/governorates/aleppo"');
        expect(cleanHtml).toContain('5,876,543');
        expect(cleanHtml).toContain('تقدير أيلول 2026');
        expect(cleanHtml).toContain('مصفوفة تتبع النزوح في المنظمة الدولية للهجرة');
        expect(cleanHtml).toContain('ولاء');
    });

    it('renders the crossings pages from the rows the server sends, complete or not', async () => {
        const row = {
            n: 41, slug: 'edited-gate', name: 'منفذ من قاعدة البيانات', intl: '963989860267', category: 'crossing', status: 'open',
            country: 'لبنان', direction: 'west', lat: 34.6, lon: 36.1, opType: 'تجاري', hours_ar: null,
            windows: [{ start: '07:00', end: '00:00' }], mapsUrl: 'https://maps.google.com/?q=34.6,36.1',
            openingSoon: false, override: null, asOf: '2026-12-20',
        };
        const bare = {
            ...row, n: 42, slug: 'bare-gate', name: 'منفذ بلا تفاصيل', intl: null, status: 'closed', country: null,
            direction: null, lat: null, lon: null, opType: null, windows: [], mapsUrl: null, asOf: null,
        };
        const crossingsMeta = { source: 'الهيئة العامة للمنافذ البرية والبحرية', sourceUrl: 'https://www.gabc.gov.sy' };

        const list = await renderOnServer('Crossings/Index', { initialCrossings: [row, bare], crossingsMeta }, '/crossings');
        expect(list).toContain('منفذ من قاعدة البيانات');
        expect(list).toContain('7:00 ص – منتصف الليل');
        expect(list).toContain('منفذ بلا تفاصيل');
        expect(list).toContain('منافذ أخرى');
        expect(list).not.toContain('منفذ نصيب الحدودي');

        const page = await renderOnServer('Crossings/Show', { crossing: row, crossingsMeta, related: [bare] }, '/crossings/edited-gate');
        expect(page).toContain('20 كانون الأول 2026');
        expect(page).toContain('href="/crossings/bare-gate"');

        const barePage = await renderOnServer('Crossings/Show', { crossing: bare, crossingsMeta, related: [] }, '/crossings/bare-gate');
        expect(barePage).toContain('مغلق الآن');
        expect(barePage).not.toContain('wa.me');
    });

    it('renders a governorate detail page with all populated sections and omits empty sections on SSR', async () => {
        const fullHtml = await renderOnServer(
            'Governorates/Show',
            {
                governorate: {
                    id: 'aleppo',
                    name_ar: 'حلب',
                    name_en: 'Aleppo',
                    pcode: 'SY02',
                    lat: 36.2021,
                    lng: 37.1343,
                    centre_ar: 'حلب',
                    area_sqkm: 19891,
                    icon_path: '/syid-assets/icons/governorates/with-frame/aleppo-citadel.svg',
                    landmark_ar: 'قلعة حلب',
                },
                population: { value: 5876543, year: '2026', as_of: '2026-09', period_ar: 'أيلول 2026', source_ar: 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة', source_url: 'https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm', note: 'تقديرات وليست تعداداً سكانياً.' },
                officials: {
                    governor: {
                        name_ar: 'عزام محمد الغريب',
                        title_ar: 'محافظ حلب',
                        start_date: '2024-12-21',
                        decree: null,
                        notes_ar: null,
                        slug: 'azzam-al-gharib',
                        portrait_url: null,
                        source_label_ar: 'السير الذاتية للمسؤولين',
                        source_url: '/govtcvs/azzam-al-gharib',
                    },
                    deputies: [
                        { name_ar: 'فواز هلال', title_ar: 'نائب محافظ حلب', role_kind: 'نائب', slug: null, portrait_url: null, source_label_ar: 'جَرد', source_url: 'https://jard.chat/government/aleppo-governorate' },
                    ],
                    jard_credit: { name_ar: 'جَرد', url: 'https://jard.chat/government', as_of: '2026-11-24' },
                },
                prayer: {
                    timings: { Fajr: '05:15', Sunrise: '06:42', Dhuhr: '12:20', Asr: '15:25', Maghrib: '17:58', Isha: '19:20' },
                    hijri: { day: '15', month: 'جمادى الآخرة', year: '1448' },
                    today: { iso: '2026-11-26', gregorian_ar: 'الخميس، 26 تشرين الثاني 2026' },
                    prayer_url: '/muslim/prayer/aleppo',
                    ramadan_url: '/muslim/ramadan/aleppo',
                },
                transit: {
                    city_id: 'aleppo',
                    city_name_ar: 'حلب',
                    routes_count: 5,
                    map_url: '/transit/city/aleppo',
                    routes: [{ id: 'r1', name_ar: 'خط الجامعة', stops_count: 12, price_new: 15, url: '/transit/city/aleppo?route=r1' }],
                },
                crossings: [
                    { n: 2, slug: 'al-salama', name: 'منفذ السلامة الحدودي', category: 'crossing', country: 'تركيا', op_type: 'مسافرين وتجاري', opening_soon: false, url: '/crossings/al-salama' },
                ],
                places: {
                    total: 4,
                    categories: [{ key: 'historical', label: 'تاريخي', count: 2 }],
                    notable: [{ id: 8, name: 'قلعة حلب', category: 'historical', category_label: 'تاريخي', description: 'معلم أثري', url: '/mishwar?place=8' }],
                },
                phonebook: [
                    { id: '10', name_ar: 'إدارة الأمن العام (عمليات حلب)', category_ar: 'وزارة الداخلية', number: '2241300', is_whatsapp: false, source_url: null },
                ],
                otherGovernorates: [
                    { id: 'damascus', name_ar: 'دمشق', centre_ar: 'دمشق', icon_path: null },
                ],
                iconCredit: { name_ar: 'ولاء', x_url: 'https://x.com/walaa_akdesign', instagram_url: 'https://www.instagram.com/walaa_akdesign/' },
            },
            '/governorates/aleppo',
        );

        const cleanFull = fullHtml.replace(/<!-- -->/g, '');
        expect(cleanFull.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanFull.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanFull).toContain('محافظة حلب');
        expect(cleanFull).toContain('عزام محمد الغريب');
        expect(cleanFull).toContain('5,876,543');
        expect(cleanFull).toContain('عدد السكان (تقدير أيلول 2026)');
        expect(cleanFull).toContain('فواز هلال');
        expect(cleanFull).toContain('21 كانون الأول 2024');
        expect(cleanFull).toContain('24 تشرين الثاني 2026');
        expect(cleanFull).not.toMatch(/>[^<]*\d{4}-\d{2}-\d{2}/);
        expect(cleanFull).toContain('05:15');
        expect(cleanFull).toContain('/muslim/ramadan/aleppo');
        expect(cleanFull).toContain('خط الجامعة');
        expect(cleanFull).toContain('منفذ السلامة الحدودي');
        expect(cleanFull).toContain('قلعة حلب');
        expect(cleanFull).toContain('2241300');
        expect(cleanFull).toContain('href="/governorates/damascus"');

        // Sparse page: empty sections must be omitted, never rendered as empty placeholders
        const sparseHtml = await renderOnServer(
            'Governorates/Show',
            {
                governorate: {
                    id: 'quneitra',
                    name_ar: 'القنيطرة',
                    name_en: 'Quneitra',
                    pcode: 'SY14',
                    lat: 33.125,
                    lng: 35.825,
                    centre_ar: 'القنيطرة',
                    area_sqkm: 1718,
                    icon_path: null,
                    landmark_ar: null,
                },
                population: null,
                officials: { governor: null, deputies: [], jard_credit: null },
                prayer: null,
                transit: null,
                crossings: [],
                places: null,
                phonebook: [],
                otherGovernorates: [],
                iconCredit: { name_ar: 'ولاء', x_url: 'https://x.com/walaa_akdesign', instagram_url: 'https://www.instagram.com/walaa_akdesign/' },
            },
            '/governorates/quneitra',
        );

        const cleanSparse = sparseHtml.replace(/<!-- -->/g, '');
        expect(cleanSparse.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanSparse).not.toContain('id="officials"');
        expect(cleanSparse).not.toContain('id="prayer"');
        expect(cleanSparse).not.toContain('id="transit"');
        expect(cleanSparse).not.toContain('id="crossings"');
        expect(cleanSparse).not.toContain('id="places"');
        expect(cleanSparse).not.toContain('id="phonebook"');
    });

    it('renders /syid/logo with H1, emblem image, 4K/SVG/PDF downloads, variants, symbolism and usage rules', async () => {
        const html = await renderOnServer('SyId/Logo', {}, '/syid/logo');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('شعار الجمهورية العربية السورية الجديد');
        expect(html).toContain('/syid-assets/downloads/syrian-arab-republic-eagle-emblem-4k.png');
        expect(html).toContain('/syid-assets/downloads/syrian-arab-republic-eagle-emblem.pdf');
        expect(html).toContain('/syid-assets/materials/logo.ai.svg');
        expect(html).toContain('download="شعار-الجمهورية-العربية-السورية-4K.png"');
        expect(html).toContain('النسخة السوداء الأحادية');
        expect(html).toContain('النسخة البيضاء الأحادية');
        expect(html).toContain('دلالات الشعار ورمزية العقاب الذهبي');
        expect(html).toContain('ضوابط الاستخدام الرسمي للشعار');
        expect(html).toContain('href="/syid"');
        expect(html).toContain('href="/syid/flag"');
    });

    it('renders /syid/flag with H1, copy emoji button, all download sizes, proportions, wallpapers, guide and FAQ', async () => {
        const html = await renderOnServer('SyId/Flag', {}, '/syid/flag');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        expect(html).toContain('علم الجمهورية العربية السورية الجديد');
        expect(html).toContain('نسخ 🇸🇾');
        expect(html).toContain('aria-live="polite"');
        expect(html).toContain('/syid-assets/downloads/syrian-flag.svg');
        expect(html).toContain('/syid-assets/downloads/syrian-flag-640.png');
        expect(html).toContain('/syid-assets/downloads/syrian-flag-1280.png');
        expect(html).toContain('/syid-assets/downloads/syrian-flag-1920.png');
        expect(html).toContain('/syid-assets/downloads/syrian-flag-3840.png');
        expect(html).toContain('download="علم-سوريا-الجديد-4K-3840.png"');
        expect(html).toContain('/syid-assets/materials/syrian-identity-wallpaper-desktop.png');
        expect(html).toContain('/syid-assets/materials/syrian-identity-wallpaper-mobile.png');
        expect(html).toContain('الدليل الإرشادي للعلم السوري');
        expect(html).toContain('الأسئلة الشائعة');
        expect(html).toContain('href="/syid/logo"');
    });

    it('keeps /syid as a complete hub with all existing sections plus links to /syid/logo and /syid/flag', async () => {
        const html = await renderOnServer('SyId/Index', {}, '/syid');

        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        // New hub cards & deep links
        expect(html).toContain('href="/syid/logo"');
        expect(html).toContain('href="/syid/flag"');
        expect(html).toContain('صفحة العلم الكاملة');
        expect(html).toContain('صفحة الشعار الكاملة');
        // Every existing hub section and asset remains intact
        for (const section of [
            'عناصر الهوية البصرية السورية',
            'لوحة الألوان',
            'الخطوط',
            'خط قمرة',
            'خط حيّاكم الله',
            'العلم السوري ونسبه',
            'المواد والدليل الإرشادي',
            'الدليل الإرشادي للعلم السوري',
            'شعار الهوية والمواد الرسمية',
            'أيقونات المحافظات السورية',
            'نظام التصميم للخدمات الرقمية (معيار)',
            'https://meayar.sy',
            'https://meayar.sy/volunteers',
            'عبيدة أمين',
            'خريطة سوريا الرقمية',
            'https://syrianidentity.sy',
            '/syid-assets/materials/syrian-flag.dwg',
            '/syid-assets/materials/logo.ai.svg',
        ]) {
            expect(html).toContain(section);
        }
    });

    it('renders the ministries hub with the current cabinet and four-era timeline in SSR markup', async () => {
        const raw = JSON.parse(
            readFileSync(resolve(process.cwd(), 'resources/data/government/ministries.json'), 'utf8'),
        );
        const bySlug = Object.fromEntries(raw.ministries.map((m: { slug: string }) => [m.slug, m]));
        const toSummary = (m: Record<string, unknown>) => ({
            ...m,
            entity_image: null,
            entity_description_ar: null,
            predecessors: ((m.predecessors as string[]) ?? []).map((s) => ({
                slug: s,
                name_ar: bySlug[s]?.name_ar ?? s,
                status: bySlug[s]?.status ?? 'current',
                kind: bySlug[s]?.kind ?? 'ministry',
            })),
            successors: ((m.successors as string[]) ?? []).map((s) => ({
                slug: s,
                name_ar: bySlug[s]?.name_ar ?? s,
                status: bySlug[s]?.status ?? 'current',
                kind: bySlug[s]?.kind ?? 'ministry',
            })),
            holders: (m.holders as Array<Record<string, unknown>>).map((h) => ({
                ...h,
                govtcvs_url: h.govtcvs_slug ? `/govtcvs/${h.govtcvs_slug}` : null,
                portrait_url: null,
                bio_summary_ar: null,
                office_status: null,
                cv_completeness: null,
            })),
            deputies: [],
            current_holder:
                (m.holders as Array<Record<string, unknown>>).find((h) => h.is_current)
                    ? {
                          ...(m.holders as Array<Record<string, unknown>>).find((h) => h.is_current),
                          govtcvs_url: (m.holders as Array<Record<string, unknown>>).find((h) => h.is_current)
                              ?.govtcvs_slug
                              ? `/govtcvs/${
                                    (m.holders as Array<Record<string, unknown>>).find((h) => h.is_current)
                                        ?.govtcvs_slug
                                }`
                              : null,
                          portrait_url: null,
                          bio_summary_ar: null,
                          office_status: null,
                          cv_completeness: null,
                      }
                    : null,
        });

        const all = raw.ministries.map(toSummary);
        const currentCabinet = all.filter(
            (m: { kind: string; status: string }) => m.kind === 'ministry' && m.status === 'current',
        );
        const historical = all.filter(
            (m: { kind: string; status: string }) => m.kind === 'ministry' && m.status !== 'current',
        );
        const sovereign = all.filter((m: { kind: string }) => m.kind === 'sovereign');

        const html = await renderOnServer(
            'Ministries/Index',
            {
                meta: raw.meta,
                eras: raw.eras,
                restructurings: raw.restructurings.map((r: Record<string, unknown>) => ({
                    ...r,
                    from_ministries: ((r.from_slugs as string[]) ?? []).map((s) => ({
                        slug: s,
                        name_ar: bySlug[s]?.name_ar ?? s,
                        status: bySlug[s]?.status ?? 'merged',
                        kind: bySlug[s]?.kind ?? 'ministry',
                    })),
                    to_ministries: ((r.to_slugs as string[]) ?? []).map((s) => ({
                        slug: s,
                        name_ar: bySlug[s]?.name_ar ?? s,
                        status: bySlug[s]?.status ?? 'current',
                        kind: bySlug[s]?.kind ?? 'ministry',
                    })),
                })),
                all_ministries: all,
                stats: {
                    current_ministries: currentCabinet.length,
                    historical_ministries: historical.length,
                    sovereign_bodies: sovereign.length,
                    eras_count: raw.eras.length,
                },
            },
            '/ministries',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('وزارات سوريا والحكومة السورية');
        expect(cleanHtml).toContain('التشكيل الحالي');
        expect(cleanHtml).toContain('مجلس الوزراء');
        expect(cleanHtml).toContain('السجل التفصيلي للحكومة السورية عبر المراحل الأربع');
        expect(cleanHtml).toContain('<ol');
        expect(cleanHtml).toContain('<time dateTime="2025-03-29"');
        for (const era of raw.eras) {
            expect(cleanHtml).toContain(era.label_ar);
        }
        expect(cleanHtml).toContain('href="/ministries/energy"');
        expect(cleanHtml).toContain('href="/ministries/foreign-affairs"');
        expect(cleanHtml).toContain('href="/ministries/economy"');
        expect(cleanHtml).toContain('href="/ministries/industry-and-internal-trade"');
        expect(cleanHtml).toContain('محمد البشير');
        expect(cleanHtml).toContain('أسعد حسن الشيباني');
    });

    it('renders a ministry detail page with holder timeline, merger history, accounts, apps, and promises in SSR markup', async () => {
        const html = await renderOnServer(
            'Ministries/Show',
            {
                meta: {
                    updated_at: '2026-11-24T17:47:38+00:00',
                    source_name_ar: 'جَرد — هيكلية الحكومة السورية',
                    source_url: 'https://jard.chat/government',
                    source_json_url: 'https://jard.chat/government.json',
                },
                eras: [
                    {
                        id: 'al_bashir',
                        label_ar: 'حكومة تسيير الأعمال (محمد البشير)',
                        short_label_ar: 'تسيير الأعمال (البشير)',
                        period_ar: 'كانون الأول 2024 – آذار 2025',
                        start_date: '2024-12-10',
                        end_date: '2025-03-29',
                        summary_ar: '',
                        source_url: 'https://jard.chat/government',
                    },
                    {
                        id: 'transitional_2025',
                        label_ar: 'الحكومة الانتقالية المباشرة',
                        short_label_ar: 'الحكومة الانتقالية',
                        period_ar: 'آذار 2025 – أيار 2026',
                        start_date: '2025-03-29',
                        end_date: '2026-05-09',
                        summary_ar: '',
                        source_url: 'https://jard.chat/government',
                    },
                ],
                ministry: {
                    slug: 'energy',
                    kind: 'ministry',
                    name_ar: 'وزارة الطاقة',
                    name_en: 'Ministry of Energy',
                    status: 'current',
                    sort_order: 4,
                    official_entity_id: 'min-energy',
                    entity_image: null,
                    entity_description_ar: null,
                    predecessors: [
                        { slug: 'electricity', name_ar: 'وزارة الكهرباء', status: 'merged', kind: 'ministry' },
                    ],
                    successors: [],
                    lineage_summary_ar: 'استُحدثت بدمج ثلاث وزارات بتاريخ 29 آذار 2025.',
                    lineage_events: [
                        {
                            date: '2025-03-29',
                            kind: 'merge',
                            label_ar: 'دمج وزارات الكهرباء والنفط والموارد المائية في وزارة الطاقة',
                            related_ministries: [
                                { slug: 'electricity', name_ar: 'وزارة الكهرباء', status: 'merged', kind: 'ministry' },
                            ],
                            source_url: 'https://jard.chat/government/ministry-of-energy',
                        },
                    ],
                    jard_url: 'https://jard.chat/government/ministry-of-energy',
                    current_holder: {
                        name: 'محمد البشير',
                        title: 'وزير الطاقة',
                        era: 'transitional_2025',
                        start_date: '2025-03-29',
                        end_date: null,
                        is_current: true,
                        decree: null,
                        notes: 'وزارة مُستحدثة',
                        source_url: 'https://jard.chat/government/ministry-of-energy',
                        source_label: 'جَرد — وزارة الطاقة',
                        govtcvs_slug: 'mohammed-al-bashir',
                        govtcvs_url: '/govtcvs/mohammed-al-bashir',
                        portrait_url: null,
                        bio_summary_ar: null,
                        office_status: 'in_office',
                        cv_completeness: 'full_cv',
                    },
                    holders: [
                        {
                            name: 'محمد البشير',
                            title: 'وزير الطاقة',
                            era: 'transitional_2025',
                            start_date: '2025-03-29',
                            end_date: null,
                            is_current: true,
                            decree: null,
                            notes: 'وزارة مُستحدثة',
                            source_url: 'https://jard.chat/government/ministry-of-energy',
                            source_label: 'جَرد — وزارة الطاقة',
                            govtcvs_slug: 'mohammed-al-bashir',
                            govtcvs_url: '/govtcvs/mohammed-al-bashir',
                            portrait_url: null,
                            bio_summary_ar: null,
                            office_status: 'in_office',
                            cv_completeness: 'full_cv',
                        },
                    ],
                    deputies: [],
                },
                official_accounts: {
                    primary: {
                        id: 'min-energy',
                        name_ar: 'وزارة الطاقة السورية',
                        name_en: 'Ministry of Energy',
                        description_ar: null,
                        image: null,
                        socials: { website: 'https://moe.gov.sy' },
                        syofficial_url: '/syofficial',
                    },
                    affiliated: [],
                },
                gov_apps: [
                    {
                        id: 'seg',
                        name_ar: 'بوابة الطاقة السورية',
                        description_ar: 'خدمات الطاقة',
                        icon: null,
                        has_guide: true,
                        url: '/govapps/seg',
                        website: null,
                    },
                ],
                promises: [
                    {
                        id: 'p1',
                        number: 12,
                        title: 'تحسين التغذية الكهربائية',
                        status: 'in_progress',
                        display_state: 'in_progress',
                        statement_date: '2025-06-01',
                        deadline_date: null,
                        speaker_name: 'محمد البشير',
                        speaker_slug: 'mohammed-al-bashir',
                        is_current_minister: true,
                        url: '/promises/12',
                    },
                ],
                sources: [
                    { label_ar: 'جَرد — وزارة الطاقة', url: 'https://jard.chat/government/ministry-of-energy' },
                ],
                siblings: [{ slug: 'finance', name_ar: 'وزارة المالية', status: 'current', kind: 'ministry' }],
            },
            '/ministries/energy',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('وزارة الطاقة');
        expect(cleanHtml).toContain('محمد البشير');
        expect(cleanHtml).toContain('href="/govtcvs/mohammed-al-bashir"');
        expect(cleanHtml).toContain('href="/ministries/electricity"');
        expect(cleanHtml).toContain('https://moe.gov.sy');
        expect(cleanHtml).toContain('href="/govapps/seg"');
        expect(cleanHtml).toContain('href="/promises/12"');
        expect(cleanHtml).toContain('<time dateTime="2025-03-29"');
    });

    it('renders /currency with Western digits only and updated former-regime wording', async () => {
        const html = await renderOnServer(
            'Currency/Index',
            { currency: CURRENCY_FACTS },
            '/currency',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/);
        expect(cleanHtml).toContain('10,000');
        expect(cleanHtml).toContain('يظهر عليها الهارب المخلوع بشار الأسد');
        expect(cleanHtml).toContain('علم النظام المخلوع');
        expect(cleanHtml).toContain('دار الأوبرا في دمشق');
        expect(cleanHtml).not.toContain('دار الأسد للثقافة والفنون');
        expect(cleanHtml).not.toContain('العلم السوري السابق');
    });

    it('renders a Mishwar place page with H1, breadcrumb, photo alts, nearby list, locator, and map CTA on SSR', async () => {
        const html = await renderOnServer(
            'Places/Show',
            {
                place: {
                    id: 1,
                    name: 'الجامع الأموي الكبير',
                    category: 'religious',
                    description: 'الجامع الأموي الكبير في قلب دمشق القديمة من أقدم وأعرق المساجد التاريخية في العالم الإسلامي.',
                    lat: 33.5119,
                    lng: 36.3065,
                    thumb_url: 'https://media.syrian.zone/places/1/a_thumb.webp?v=1',
                    saves_count: 12,
                    url: '/mishwar/1-%D8%A7%D9%84%D8%AC%D8%A7%D9%85%D8%B9-%D8%A7%D9%84%D8%A3%D9%85%D9%88%D9%8A-%D8%A7%D9%84%D9%83%D8%A8%D9%8A%D8%B1',
                    status: 'approved',
                    user: {
                        id: 7,
                        name: 'سامي الدمشقي',
                        avatar_url: null,
                        level: 5,
                        points: 520,
                    },
                    photos: [
                        {
                            id: 101,
                            thumb_url: 'https://media.syrian.zone/places/1/a_thumb.webp?v=1',
                            display_url: 'https://media.syrian.zone/places/1/a_display.webp?v=1',
                            sort: 0,
                        },
                        {
                            id: 102,
                            thumb_url: 'https://media.syrian.zone/places/1/b_thumb.webp?v=1',
                            display_url: 'https://media.syrian.zone/places/1/b_display.webp?v=1',
                            sort: 1,
                        },
                    ],
                    saved_by_me: false,
                    created_at: '2026-01-01T00:00:00Z',
                },
                governorate: { id: 'damascus', name_ar: 'دمشق' },
                isThin: false,
                isOwner: false,
                locator: {
                    viewBox: '23.5 368.6 96 72',
                    fullViewBox: '0 0 600 544',
                    width: 600,
                    height: 544,
                    shapes: [
                        { id: 'damascus', name_ar: 'دمشق', path: 'M65 399L78 399L78 410Z', label_x: 71.3, label_y: 404.6 },
                        { id: 'quneitra', name_ar: 'القنيطرة', path: 'M20 420L48 420L48 450Z', label_x: 36, label_y: 418 },
                        { id: 'rural-damascus', name_ar: 'ريف دمشق', path: 'M0 350L200 350L200 450Z', label_x: 72, label_y: 405 },
                    ],
                    pin: { x: 71.5, y: 404.5 },
                },
                nearby: [
                    {
                        id: 2,
                        name: 'سوق الحميدية',
                        category: 'market',
                        description: 'سوق تاريخي مسقوف.',
                        lat: 33.511,
                        lng: 36.302,
                        thumb_url: 'https://media.syrian.zone/places/2/cover_thumb.webp?v=1',
                        saves_count: 8,
                        url: '/mishwar/2-%D8%B3%D9%88%D9%82-%D8%A7%D9%84%D8%AD%D9%85%D9%8A%D8%AF%D9%8A%D8%A9',
                        distance_m: 450,
                    },
                ],
            },
            '/mishwar/1-%D8%A7%D9%84%D8%AC%D8%A7%D9%85%D8%B9-%D8%A7%D9%84%D8%A3%D9%85%D9%88%D9%8A-%D8%A7%D9%84%D9%83%D8%A8%D9%8A%D8%B1',
        );

        const cleanHtml = html.replace(/<!-- -->/g, '');
        expect(cleanHtml.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHtml.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHtml).toContain('الجامع الأموي الكبير');
        expect(cleanHtml).toContain('href="/mishwar"');
        expect(cleanHtml).toContain('href="/mishwar/damascus"');
        expect(cleanHtml).toContain('href="/governorates/damascus"');
        expect(cleanHtml).toContain('href="/mishwar?place=1"');
        expect(cleanHtml).toContain('افتحه على خريطة مشوار');
        expect(cleanHtml).toContain('الاتجاهات في خرائط Google');
        expect(cleanHtml).toContain('>الاتجاهات<');
        expect(cleanHtml).toContain('إبلاغ عن المكان');
        expect(cleanHtml).toContain('aria-roledescription="carousel"');
        expect(cleanHtml).toContain('1 / 2');
        expect(cleanHtml).toContain('صورة 1 من 2');
        expect(cleanHtml).toContain('صورة 2 من 2');
        expect(cleanHtml).toContain('alt="الجامع الأموي الكبير في دمشق — صورة 1"');
        expect(cleanHtml).toContain('alt="الجامع الأموي الكبير في دمشق — صورة 2"');
        expect(cleanHtml).toContain('loading="eager"');
        expect(cleanHtml).toContain('fetchPriority="high"');
        expect(cleanHtml).toContain('loading="lazy"');
        expect(cleanHtml).toContain('vector-effect="non-scaling-stroke"');
        expect(cleanHtml).toContain('القنيطرة');
        // Rural Damascus label placed right on top of the pin is dropped to avoid overlap
        expect(cleanHtml).not.toContain('ريف دمشق');
        expect(cleanHtml).toContain('33.51190, 36.30650');
        expect(cleanHtml).toContain('href="/mishwar?guide=7"');
        expect(cleanHtml).toContain('أماكن قريبة');
        expect(cleanHtml).toContain('سوق الحميدية');
        expect(cleanHtml).toContain('href="/mishwar/2-%D8%B3%D9%88%D9%82-%D8%A7%D9%84%D8%AD%D9%85%D9%8A%D8%AF%D9%8A%D8%A9"');
        expect(cleanHtml).toContain('0.5');
        expect(cleanHtml).toContain('المزيد في دمشق');
        expect(cleanHtml).not.toContain('ما تزال مختصرة');

        // Multi-photo (7 photos) renders all 7 images on SSR, hides 4..7 on md+, and shows +4 صور overlay
        const sevenPhotosHtml = await renderOnServer(
            'Places/Show',
            {
                place: {
                    id: 1,
                    name: 'الجامع الأموي الكبير',
                    category: 'religious',
                    description: 'الجامع الأموي الكبير في قلب دمشق القديمة.',
                    lat: 33.5119,
                    lng: 36.3065,
                    thumb_url: 'https://media.syrian.zone/places/1/0_thumb.webp?v=1',
                    saves_count: 12,
                    url: '/mishwar/1',
                    status: 'approved',
                    user: { id: 7, name: 'سامي', avatar_url: null, level: 5, points: 520 },
                    photos: Array.from({ length: 7 }, (_, i) => ({
                        id: 200 + i,
                        thumb_url: `https://media.syrian.zone/places/1/${i}_thumb.webp?v=1`,
                        display_url: `https://media.syrian.zone/places/1/${i}_display.webp?v=1`,
                        sort: i,
                    })),
                    saved_by_me: false,
                    created_at: '2026-01-01T00:00:00Z',
                },
                governorate: { id: 'damascus', name_ar: 'دمشق' },
                isThin: false,
                isOwner: false,
                locator: null,
                nearby: [],
            },
            '/mishwar/1',
        );
        const cleanSeven = sevenPhotosHtml.replace(/<!-- -->/g, '');
        expect(cleanSeven).toContain('1 / 7');
        expect(cleanSeven).toContain('>+4</span><span>صور<');
        expect(cleanSeven).toContain('md:hidden');
        for (let i = 0; i < 7; i++) {
            expect(cleanSeven).toContain(`0_display.webp`);
            expect(cleanSeven).toContain(`${i}_display.webp`);
            expect(cleanSeven).toContain(`صورة ${i + 1} من 7`);
        }

        // Thin place page renders the muted helper note
        const thinHtml = await renderOnServer(
            'Places/Show',
            {
                place: {
                    id: 6,
                    name: 'التكية السليمانية',
                    category: 'historical',
                    description: 'معلم تاريخي في دمشق.',
                    lat: 33.512,
                    lng: 36.292,
                    thumb_url: null,
                    saves_count: 1,
                    url: '/mishwar/6-%D8%A7%D9%84%D8%AA%D9%83%D9%8A%D8%A9-%D8%A7%D9%84%D8%B3%D9%84%D9%8A%D9%85%D8%A7%D9%86%D9%8A%D8%A9',
                    status: 'approved',
                    user: { id: 7, name: 'سامي', avatar_url: null, level: 2, points: 20 },
                    photos: [],
                    saved_by_me: false,
                    created_at: '2026-01-01T00:00:00Z',
                },
                governorate: { id: 'damascus', name_ar: 'دمشق' },
                isThin: true,
                isOwner: false,
                locator: null,
                nearby: [],
            },
            '/mishwar/6-%D8%A7%D9%84%D8%AA%D9%83%D9%8A%D8%A9-%D8%A7%D9%84%D8%B3%D9%84%D9%8A%D9%85%D8%A7%D9%86%D9%8A%D8%A9',
        );
        expect(thinHtml.replace(/<!-- -->/g, '')).toContain('ما تزال مختصرة');
    });

    it('renders Mishwar governorate and category hubs with H1, chips, place links, lazy thumbs and CTA in SSR markup', async () => {
        const places = Array.from({ length: 4 }, (_, idx) => ({
            id: idx + 1,
            name: `معلم حماة ${idx + 1}`,
            category: 'historical',
            category_label: 'تاريخي',
            description: `وصف مختصر للمعلم رقم ${idx + 1}`,
            thumb_url: `/storage/places/${idx + 1}/cover_thumb.webp?v=1`,
            photos_count: idx + 1,
            saves_count: 10 - idx,
            url: `/mishwar/${idx + 1}-place`,
        }));

        const govHtml = await renderOnServer(
            'Places/Hub',
            {
                governorate: { id: 'hama', name_ar: 'حماة' },
                category: null,
                h1: 'أماكن سياحية في حماة',
                intro: '4 أماكن في حماة أضافها زوار مشوار، مع الصور والموقع.',
                total: 4,
                mapUrl: '/mishwar?gov=hama',
                governorateUrl: '/governorates/hama',
                hubUrl: '/mishwar/hama',
                categories: [
                    { key: 'historical', label: 'تاريخي', count: 5, url: '/mishwar/hama/historical' },
                    { key: 'natural', label: 'طبيعي', count: 2, url: null },
                ],
                places,
                otherHubs: [{ id: 'aleppo', name_ar: 'حلب', count: 6, url: '/mishwar/aleppo' }],
            },
            '/mishwar/hama',
        );

        const cleanGov = govHtml.replace(/<!-- -->/g, '');
        expect(cleanGov.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanGov.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanGov).toContain('أماكن سياحية في حماة');
        expect(cleanGov).toContain('4 أماكن في حماة أضافها زوار مشوار، مع الصور والموقع.');
        expect(cleanGov).toContain('افتح حماة على خريطة مشوار');
        expect(cleanGov).toContain('href="/mishwar?gov=hama"');
        expect(cleanGov).toContain('href="/mishwar/hama/historical"');
        expect(cleanGov).not.toContain('href="/mishwar/hama/natural"');
        expect(cleanGov).toContain('طبيعي');
        expect(cleanGov).toContain('href="/mishwar/1-place"');
        expect(cleanGov).toContain('href="/mishwar/4-place"');
        const gridHtml = (cleanGov.split('id="places-grid-heading"')[1] ?? '').split('crosslinks-heading')[0] ?? '';
        expect(gridHtml.match(/loading="eager"/g)).toHaveLength(2);
        expect(gridHtml.match(/loading="lazy"/g)).toHaveLength(2);
        expect(gridHtml).toContain('width="96"');
        expect(gridHtml).toContain('height="96"');
        expect(cleanGov).toContain('href="/governorates/hama"');
        expect(cleanGov).toContain('href="/mishwar/aleppo"');

        const catHtml = await renderOnServer(
            'Places/Hub',
            {
                governorate: { id: 'hama', name_ar: 'حماة' },
                category: { key: 'historical', label: 'تاريخي', hub_title: 'أماكن أثرية وتاريخية' },
                h1: 'أماكن أثرية وتاريخية في حماة',
                intro: '4 أماكن من فئة تاريخي في حماة أضافها زوار مشوار، مع الصور والموقع.',
                total: 4,
                mapUrl: '/mishwar?gov=hama',
                governorateUrl: '/governorates/hama',
                hubUrl: '/mishwar/hama',
                categories: [],
                places,
                otherHubs: [],
            },
            '/mishwar/hama/historical',
        );

        const cleanCat = catHtml.replace(/<!-- -->/g, '');
        expect(cleanCat.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanCat.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanCat).toContain('أماكن أثرية وتاريخية في حماة');
        expect(cleanCat).toContain('href="/mishwar/hama"');
        expect(cleanCat).toContain('href="/mishwar/1-place"');
    });

    it('renders the gallery, not the map, for a shared gallery link', async () => {
        const pressed = (html: string) => html.match(/aria-pressed="true"[^>]*>.*?<\/svg>([^<]+)/s)?.[1];
        expect(pressed(await renderOnServer('Places/Index', {}, '/mishwar'))).toBe('خريطة');
        expect(pressed(await renderOnServer('Places/Index', {}, '/mishwar?view=grid'))).toBe('معرض');
    });

    it('renders the wildlife guide and a species page with headings, crawlable links, citations and sources', async () => {
        // The props WildlifeData builds on the server; full records satisfy the card type.
        const wildlife = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/wildlife.json'), 'utf8')) as {
            meta: { sources: Array<{ title: string; url: string }> };
            species: Array<{ slug: string; iucn: { category: string } }>;
        };
        const all = wildlife.species;
        const hub = await renderOnServer(
            'Wild/Index',
            {
                species: all,
                stats: {
                    total: all.length,
                    threatened: all.filter((s) => ['CR', 'EN', 'VU'].includes(s.iucn.category)).length,
                    sources: 1,
                },
                sources: wildlife.meta.sources,
            },
            '/wild',
        );
        expect(hub.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(hub.match(/<main[\s>]/g)).toHaveLength(1);
        expect(hub).toContain('الحياة البرية في سوريا');
        expect(hub).toContain('href="/wild/golden-hamster"');
        expect(hub).toContain('href="/wild/northern-bald-ibis"');

        const ibis = all.find((s) => s.slug === 'northern-bald-ibis');
        const page = await renderOnServer(
            'Wild/Show',
            { species: ibis, related: all.filter((s) => s.slug !== 'northern-bald-ibis').slice(0, 3) },
            '/wild/northern-bald-ibis',
        );
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        expect(page).toContain('أبو منجل الأصلع الشمالي');
        expect(page).toContain('href="#src-1"');
        expect(page).toContain('id="src-1"');
        expect(page).toContain('https://doi.org/10.1017/S003060530400016X');
        expect(page).toContain('href="/governorates/homs"');
        expect(page).toContain('Charles J. Sharp');
    });

    it('renders the ghars hub, home-planting advisor and a plant page with headings, citations and sources', async () => {
        const ghars = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/ghars.json'), 'utf8')) as {
            meta: { sources: Array<{ title: string; url: string }>; partners: Array<{ id: string; nameAr: string; url: string }> };
            plants: Array<{ slug: string; originInSyria: string; family: string; care: { plantingMonths: number[] } }>;
        };
        const all = ghars.plants;
        const hub = await renderOnServer(
            'Ghars/Index',
            {
                plants: all,
                stats: {
                    total: all.length,
                    native: all.filter((p) => p.originInSyria === 'native').length,
                    plantNow: all.filter((p) => p.care.plantingMonths.includes(12)).length,
                    families: new Set(all.map((p) => p.family)).size,
                    sources: 5,
                },
                sources: ghars.meta.sources,
                partners: ghars.meta.partners,
            },
            '/ghars',
        );
        expect(hub.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(hub.match(/<main[\s>]/g)).toHaveLength(1);
        expect(hub).toContain('غرس — نباتات سوريا المنزلية');
        expect(hub).toContain('href="/ghars/advisor"');
        expect(hub).toContain('href="/ghars/syrian-oregano"');

        const advisor = await renderOnServer('Ghars/Advisor', { plants: all, month: 12 }, '/ghars/advisor');
        expect(advisor.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(advisor.match(/<main[\s>]/g)).toHaveLength(1);
        expect(advisor).toContain('محرك الزراعة المنزلية');

        // A shared results link renders its results on the server, so hydration matches.
        const shared = await renderOnServer(
            'Ghars/Advisor',
            { plants: all, month: 12 },
            '/ghars/advisor?gov=latakia&space=balcony&sun=full&care=beginner&water=moderate',
        );
        expect(shared).toContain('مشاركة نتائجي');
        expect(shared).toContain('href="/ghars/damask-rose"');

        const campaignsFile = JSON.parse(
            readFileSync(resolve(process.cwd(), 'resources/data/ghars-campaigns.json'), 'utf8'),
        ) as {
            meta: { lastReviewed: string };
            campaigns: Array<{ title: string }>;
        };
        const campaignsPage = await renderOnServer(
            'Ghars/Campaigns',
            {
                campaigns: campaignsFile.campaigns,
                stats: { total: campaignsFile.campaigns.length, active: 8, totalSeedlings: 3109300, governorates: 6 },
                lastReviewed: campaignsFile.meta.lastReviewed,
            },
            '/ghars/campaigns',
        );
        expect(campaignsPage.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(campaignsPage.match(/<main[\s>]/g)).toHaveLength(1);
        expect(campaignsPage).toContain('الحملات الوطنية للتشجير والغرس');
        expect(campaignsPage).toContain('معاً لنعيد إدلب خضراء 2');

        const vegetationPage = await renderOnServer('Atlas/Vegetation', {}, '/atlas/vegetation');
        expect(vegetationPage.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(vegetationPage.match(/<main[\s>]/g)).toHaveLength(1);
        expect(vegetationPage).toContain('الغطاء النباتي في سوريا');
        expect(vegetationPage).toContain('/assets/atlas/vegetation/syria-landcover-2024.png');
        expect(vegetationPage).toContain('اللاذقية');
        expect(vegetationPage).toContain('430');

        const rose = all.find((p) => p.slug === 'damask-rose');
        const page = await renderOnServer(
            'Ghars/Show',
            { plant: rose, related: all.filter((p) => p.slug !== 'damask-rose').slice(0, 3) },
            '/ghars/damask-rose',
        );
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        expect(page).toContain('الورد الجوري الدمشقي');
        expect(page).toContain('href="#src-1"');
        expect(page).toContain('id="src-1"');
        expect(page).toContain('H. Zell');
    });
    it('renders the abroad directory with one h1, crawlable country links and every resource link', async () => {
        // The props AbroadDirectory builds on the server, from the committed seed.
        const abroad = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/abroad.json'), 'utf8')) as {
            meta: { missions_source_url: string; verified_at: string };
            countries: Array<{ slug: string; iso2: string; name_ar: string; name_en: string }>;
            resources: Array<Record<string, unknown> & { country: string | null; kind: string; url: string }>;
        };
        const countries = abroad.countries.map((c) => ({
            ...c,
            resource_count: abroad.resources.filter((r) => r.country === c.slug).length,
            mission_count: abroad.resources.filter((r) => r.country === c.slug && r.kind === 'mission').length,
        }));
        const hub = await renderOnServer(
            'Abroad/Index',
            {
                countries,
                globalResources: abroad.resources.filter((r) => r.country === null),
                verifiedAt: abroad.meta.verified_at,
                missionsSourceUrl: abroad.meta.missions_source_url,
            },
            '/abroad',
        );
        expect(hub.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(hub.match(/<main[\s>]/g)).toHaveLength(1);
        for (const c of countries) expect(hub).toContain(`href="/abroad/${c.slug}"`);
        expect(hub).toContain('href="https://mofaex.gov.sy/diplomatic-missions"');

        const germany = countries.find((c) => c.slug === 'germany')!;
        const page = await renderOnServer(
            'Abroad/Show',
            {
                country: germany,
                resources: abroad.resources.filter((r) => r.country === 'germany'),
                countries,
                missionsSourceUrl: abroad.meta.missions_source_url,
                missionsCheckedAt: abroad.meta.verified_at,
            },
            '/abroad/germany',
        );
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        expect(page).toContain('السوريون في ألمانيا');
        for (const r of abroad.resources.filter((r) => r.country === 'germany')) {
            expect(page).toContain(`href="${r.url.replace(/&/g, '&amp;')}"`);
        }
    });

    it('renders the martyrs memorial with one h1, every panel and every name of ردع العدوان', async () => {
        const added = [{ slug: 'added-x', name: 'اسم أضافه زائر', role: null, governorate: 'homs', died_on: '2012', bio: null, source_url: null }];
        const page = await renderOnServer('Martyrs/Index', { added }, '/martyrs');
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        const { leaders, register, deterrence } = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/martyrs.json'), 'utf8')) as {
            leaders: { name: string }[];
            register: { name: string }[];
            deterrence: { names: string[] };
        };
        for (const { name } of [...leaders, ...register, ...added]) expect(page).toContain(name);
        for (const name of deterrence.names) expect(page).toContain(name);
    });

    it('tells the whole story of the liberation in words, with its sources, before the map loads', async () => {
        const page = await renderOnServer('Liberation/Index', {}, '/liberation');
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        const { chapters, beats, sources } = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/liberation.json'), 'utf8')) as {
            chapters: { title: string }[];
            beats: { text: string }[];
            sources: { url: string }[];
        };
        for (const { title } of chapters) expect(page).toContain(title);
        for (const { text } of beats) expect(page).toContain(text.replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
        for (const { url } of sources) expect(page).toContain(`href="${url.replace(/&/g, '&amp;')}"`);
        // The martyrs' number opens their names only while the site lists that section.
        const modules = readFileSync(resolve(process.cwd(), 'resources/data/site-modules.json'), 'utf8');
        expect(page.includes('href="/martyrs#deterrence"')).toBe(/"href": "\/martyrs"/.test(modules));
        expect(page).toContain('liberation-poster');
    });

    it('renders the jobs page with one h1 and a link to every announcement on its first page', async () => {
        const { jobs, read_at: readAt } = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/jobs.json'), 'utf8')) as {
            read_at: string;
            jobs: Array<{ url: string }>;
        };
        const portals = [{ name: 'بوابة الوظائف', org_type: 'government', url: 'https://example.gov.sy/jobs' }];
        const page = await renderOnServer('Jobs/Index', { jobs, portals, today: readAt.slice(0, 10), checkedAt: readAt }, '/jobs');
        expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(page.match(/<main[\s>]/g)).toHaveLength(1);
        for (const job of jobs.slice(0, 24)) expect(page).toContain(`href="${job.url.replace(/&/g, '&amp;')}"`);
        expect(page).toContain('href="https://example.gov.sy/jobs"');
        // On phones the map starts folded, so the search and the jobs come first.
        expect(page).toMatch(/aria-expanded="false" aria-controls="jobs-map-panel"/);
        expect(page).toMatch(/id="jobs-map-panel" class="max-lg:hidden"/);
        expect(page).toContain('href="/sites"');
    });

    it('renders every /aman page and /aman/fakenews cleanly on SSR with one h1, one main, and meaningful Arabic copy', async () => {
        const amanHub = await renderOnServer('Aman/Index', {}, '/aman');
        const cleanHub = amanHub.replace(/<!-- -->/g, '');
        expect(cleanHub.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanHub.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanHub).toContain('أمان — دليلك للأمان الرقمي في سوريا');
        expect(cleanHub).toContain('ريلز الأمان');
        expect(cleanHub).toContain('يوم بلا احتيال');
        expect(cleanHub).toContain('فحص أمانك في 3 دقائق');
        expect(cleanHub).not.toContain('href="/aman/first-aid"');
        expect(cleanHub).toContain('href="/govapps"');
        expect(cleanHub).toContain('href="/aman/fakenews"');

        const amanReels = await renderOnServer('Aman/Reels', { initialStats: null }, '/aman/reels');
        const cleanReels = amanReels.replace(/<!-- -->/g, '');
        expect(cleanReels.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanReels.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanReels).toContain('ريلز الأمان');
        expect(cleanReels).toContain(AMAN_REELS[0].hookTitle);
        expect(cleanReels).not.toContain('جاري تحميل');

        // Deep-linked reel renders directly on SSR without hydration flash
        const deepReel = await renderOnServer(
            'Aman/Reels',
            { initialStats: null, initialReelId: 'r06' },
            '/aman/reels?reel=r06',
        );
        expect(deepReel.replace(/<!-- -->/g, '')).toContain('حساب المتجر الذي أنشأه لك صاحب المحل');

        // Conflicting track/reel pair lets the requested reel win on SSR too (matching hydration)
        const conflictingReel = await renderOnServer(
            'Aman/Reels',
            { initialStats: null, initialTrack: 'fintech', initialReelId: 'r06' },
            '/aman/reels?track=fintech&reel=r06',
        );
        expect(conflictingReel.replace(/<!-- -->/g, '')).toContain('حساب المتجر الذي أنشأه لك صاحب المحل');

        // r07 (VPN browser ad) renders as a web page mock, whereas r13 renders as account password settings
        const vpnReel = await renderOnServer(
            'Aman/Reels',
            { initialStats: null, initialReelId: 'r07' },
            '/aman/reels?reel=r07',
        );
        expect(vpnReel.replace(/<!-- -->/g, '')).toContain('محاكاة صفحة ويب من تطبيق «Turbo Free VPN»');
        const passwordReel = await renderOnServer(
            'Aman/Reels',
            { initialStats: null, initialReelId: 'r13' },
            '/aman/reels?reel=r13',
        );
        expect(passwordReel.replace(/<!-- -->/g, '')).toContain('محاكاة إعدادات الحساب من نموذج إنشاء كلمة مرور');

        const amanSimulator = await renderOnServer('Aman/Simulator', { initialStats: null }, '/aman/simulator');
        const cleanSimulator = amanSimulator.replace(/<!-- -->/g, '');
        expect(cleanSimulator.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanSimulator.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanSimulator).toContain('يوم بلا احتيال');
        expect(cleanSimulator).toContain('محفظتك');
        expect(cleanSimulator).toContain('حساباتك');
        expect(cleanSimulator).toContain('خصوصيتك');
        expect(cleanSimulator).toContain('ابدأ يوم بلا احتيال');

        const amanFirstAid = await renderOnServer('Aman/FirstAid', {}, '/aman/first-aid');
        const cleanFirstAid = amanFirstAid.replace(/<!-- -->/g, '');
        expect(cleanFirstAid.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanFirstAid.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanFirstAid).toContain('طوارئ الحساب والإنقاذ الفوري');
        expect(cleanFirstAid).toContain(AMAN_FIRST_AID[0].calmReassurance);
        expect(cleanFirstAid).toContain(AMAN_FIRST_AID[0].title);
        for (const step of AMAN_FIRST_AID[0].immediateSteps) {
            expect(cleanFirstAid).toContain(step.title);
        }

        const amanChecklist = await renderOnServer('Aman/Checklist', {}, '/aman/checklist');
        const cleanChecklist = amanChecklist.replace(/<!-- -->/g, '');
        const checklistText = cleanChecklist.replace(/<\/?bdi[^>]*>/g, '');
        expect(cleanChecklist.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanChecklist.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanChecklist).toContain('فحص أمانك في 3 دقائق');
        expect(cleanChecklist).toContain(AMAN_CHECKLISTS[0].title);
        for (const item of AMAN_CHECKLISTS[0].items) {
            expect(checklistText).toContain(item.title);
        }

        // Deep-linked checklist renders the requested tab on SSR
        const deepChecklist = await renderOnServer(
            'Aman/Checklist',
            { initialListId: 'wallet_card_safety' },
            '/aman/checklist?list=wallet_card_safety',
        );
        expect(deepChecklist.replace(/<!-- -->/g, '')).toContain('حماية شام كاش والبطاقات');

        const fakeNews = await renderOnServer('FakeNewsTest/Index', { initialStats: null }, '/aman/fakenews');
        const cleanFakeNews = fakeNews.replace(/<!-- -->/g, '');
        expect(cleanFakeNews.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanFakeNews.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanFakeNews).toContain('هل تميّزها؟');
        expect(cleanFakeNews).toContain('href="/aman"');

        const amanLinks = await renderOnServer('Aman/Links', {}, '/aman/links');
        const cleanLinks = amanLinks.replace(/<!-- -->/g, '');
        expect(cleanLinks.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanLinks.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanLinks).toContain('فحص الروابط');
        expect(cleanLinks).toContain('كيف يعمل فحص الروابط؟');
        expect(cleanLinks).toContain('href="/aman"');
        expect(cleanLinks).toContain('href="/aman/qr"');

        const amanQr = await renderOnServer('Aman/Qr', {}, '/aman/qr');
        const cleanQr = amanQr.replace(/<!-- -->/g, '');
        expect(cleanQr.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(cleanQr.match(/<main[\s>]/g)).toHaveLength(1);
        expect(cleanQr).toContain('فحص رمز QR');
        expect(cleanQr).toContain('كيف يعمل فحص رمز QR؟');
        expect(cleanQr).toContain('href="/aman"');
        expect(cleanQr).toContain('href="/aman/links"');
    });
});

describe('/atlas/my-town on the server', () => {
    it('carries the question, the search and the sources before any script runs', async () => {
        const html = await renderOnServer('Atlas/MyTown', {}, '/atlas/my-town');
        expect(html.match(/<h1/g)).toHaveLength(1);
        expect(html).toContain('بلدتي اليوم');
        expect(html).toContain('role="search"');
        for (const source of ['المنظمة الدولية للهجرة', 'NASA Black Marble', 'أوتشا']) expect(html).toContain(source);
    });
});

describe('/atlas/telecom on the server', () => {
    it('carries the ranked list, every figure, the cables, and the sources', async () => {
        const html = await renderOnServer('Atlas/Telecom', {}, '/atlas/telecom');
        expect(html.match(/<h1/g)).toHaveLength(1);
        expect(html).toContain('خريطة الاتصالات في سوريا');
        // The list: every governorate, fastest first.
        const list = html.slice(html.indexOf('aria-label="المحافظات والمناطق"'), html.indexOf('البلد في ستة أرقام'));
        const { units, values } = telecom as { units: { id: string; level: string; name_ar: string }[]; values: Record<string, Record<string, number>> };
        const governorates = units.filter((unit) => unit.level === 'governorate');
        const listed = governorates
            .map((unit) => ({ at: list.indexOf(`>${unit.name_ar}<`), speed: values.mobile_download[unit.id] }))
            .sort((a, b) => a.at - b.at);
        expect(listed[0].at).toBeGreaterThan(-1);
        expect(listed.map((row) => row.speed)).toEqual(listed.map((row) => row.speed).sort((a, b) => b - a));
        // The table: every unit, and every figure on a phone too.
        const table = html.slice(html.indexOf('id="data"'), html.indexOf('id="sources"'));
        for (const unit of units) expect(table, unit.id).toContain(`>${unit.name_ar}<`);
        const phoneRow = table.match(/<li[^>]*>(?:(?!<\/li>).)*>القامشلي<.*?<\/li>/s)?.[0] ?? '';
        for (const label of ['التنزيل', 'الرفع', 'زمن الاستجابة', 'عدد الاختبارات']) expect(phoneRow).toContain(label);
        for (const text of ['أليتار: طرطوس – الإسكندرية', 'زين سوريا', 'CC BY-NC-SA 4.0']) expect(html).toContain(text);
        // Every citation has its entry on the page.
        const cited = new Set([...html.matchAll(/href="#(source-[\w-]+)"/g)].map((match) => match[1]));
        expect(cited.size).toBeGreaterThan(20);
        for (const id of cited) expect(html, id).toContain(`id="${id}"`);
    });
});

describe('/museum on the server', () => {
    it('carries every era and piece before any script runs', async () => {
        const html = await renderOnServer('Museum/Index', {}, '/museum');
        expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
        expect(html.match(/<main[\s>]/g)).toHaveLength(1);
        const { eras, pieces } = JSON.parse(readFileSync(resolve(process.cwd(), 'resources/data/museum.json'), 'utf8')) as {
            eras: { id: string; name: string; text: string }[];
            pieces: { id: string; name: string }[];
        };
        for (const { id, name, text } of eras) for (const words of [`id="${id}"`, `href="#${id}"`, name, text]) expect(html).toContain(words);
        for (const { id, name } of pieces) {
            expect(html).toContain(`id="${id}"`);
            expect(html).toContain(name);
        }
    });
});

describe('/on-this-day on the server', () => {
    const event = (date: string, title: string) => ({
        date,
        title,
        body: `نص ${title}`,
        sources: [{ name: `مصدر ${title}`, url: 'https://example.org/' }],
    });
    const events = [event('2024-12-08', 'حدث ثالث'), event('1963-03-08', 'حدث ثان'), event('1920-03-08', 'حدث أول')];
    const render = async (today: string) => {
        const html = await renderOnServer('OnThisDay/Index', { today, events }, '/on-this-day');
        const [todayHtml, monthsHtml] = html.split('الانتقال إلى شهر');
        return { todayHtml, monthsHtml };
    };

    it('shows the anniversaries of the day, oldest first, then every event by month', async () => {
        const { todayHtml, monthsHtml } = await render('2027-03-08');
        expect(todayHtml.indexOf('حدث أول')).toBeGreaterThan(-1);
        expect(todayHtml.indexOf('حدث ثان')).toBeGreaterThan(todayHtml.indexOf('حدث أول'));
        expect(todayHtml).not.toContain('حدث ثالث');
        for (const { title, body } of events) {
            for (const text of [title, body, `مصدر ${title}`]) expect(monthsHtml).toContain(text);
        }
        expect(monthsHtml.indexOf('حدث ثالث')).toBeGreaterThan(monthsHtml.indexOf('حدث ثان'));
    });

    it('says so on a day without events', async () => {
        const { todayHtml, monthsHtml } = await render('2027-03-09');
        expect(todayHtml).toContain('لا يوجد حدث مسجّل في مثل هذا اليوم.');
        expect(monthsHtml).toContain('حدث أول');
    });
});
