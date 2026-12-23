import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AMAN_CHECKLIST_IDS,
  AMAN_CHECKLIST_ITEM_IDS,
  AMAN_CHECKLISTS,
  AMAN_FIRST_AID,
  AMAN_REEL_IDS,
  AMAN_REELS,
  AMAN_SHARE_URLS,
  AMAN_SIMULATOR_ROUND_SIZE,
  AMAN_SIMULATOR_SCENARIOS,
  AMAN_TRACKS,
  ARABIC_COUNTS,
  buildReelFamilyShareText,
  buildReelsScoreShareText,
  buildSimulatorShareText,
  buildWhatsAppShareUrl,
  clearSimulatorRun,
  COMFORT_MODE_KEY,
  findSafeReelChoice,
  formatArabicCount,
  getAmanChecklistById,
  getAmanFirstAidById,
  getAmanReelById,
  getAmanReelsByTrack,
  getAmanSimulatorScenarioById,
  getAmanTrack,
  getChecklistRank,
  getItemTrapPercentage,
  getSimulatorRank,
  isResumableSimulatorRun,
  readChecklistState,
  readComfortMode,
  readReelsProgress,
  readSimulatorRun,
  resolveSimulatorResumeTarget,
  saveReelsProgress,
  saveSimulatorRun,
  writeChecklistState,
  writeComfortMode,
} from './content';
import type {
  AmanReel,
  AmanSavedSimulatorRun,
  AmanSimulatorAnswerRecord,
  AmanStats,
  AmanTrackId,
} from './types';

function stubLocalStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  return store;
}

const EASTERN_ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;
const ARABIC_SCRIPT = /[\u0600-\u06FF]/;

function expectCleanArabicText(value: string): void {
  expect(value.trim().length).toBeGreaterThan(0);
  expect(ARABIC_SCRIPT.test(value)).toBe(true);
  expect(EASTERN_ARABIC_DIGITS.test(value)).toBe(false);
}

describe('aman domain datasets and helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines all 6 Syrian digital safety tracks', () => {
    expect(AMAN_TRACKS).toHaveLength(6);
    const ids = new Set(AMAN_TRACKS.map((t) => t.id));
    expect(ids).toEqual(
      new Set<AmanTrackId>([
        'fintech',
        'post_sanctions',
        'social',
        'privacy',
        'misinfo',
        'first_aid',
      ]),
    );

    for (const track of AMAN_TRACKS) {
      expectCleanArabicText(track.title);
      expectCleanArabicText(track.shortTitle);
      expectCleanArabicText(track.description);
      expect(getAmanTrack(track.id)).toEqual(track);
    }
  });

  it('loads 20 valid reels r01..r20 balanced across all 6 tracks', () => {
    expect(AMAN_REELS).toHaveLength(20);
    const expectedIds = Array.from({ length: 20 }, (_, i) => `r${String(i + 1).padStart(2, '0')}`);
    expect(AMAN_REELS.map((r) => r.id)).toEqual(expectedIds);
    expect(new Set(AMAN_REELS.map((r) => r.id)).size).toBe(20);

    const validTracks = new Set(AMAN_TRACKS.map((t) => t.id));
    const perTrack = new Map<AmanTrackId, number>();

    for (const reel of AMAN_REELS) {
      expect(validTracks.has(reel.track)).toBe(true);
      perTrack.set(reel.track, (perTrack.get(reel.track) ?? 0) + 1);
      expect(reel.audioUrl).toBeNull();

      expectCleanArabicText(reel.sender);
      expect(EASTERN_ARABIC_DIGITS.test(reel.senderMeta)).toBe(false);
      expectCleanArabicText(reel.hookTitle);
      expectCleanArabicText(reel.scenarioText);
      expectCleanArabicText(reel.suspiciousBadge);
      expectCleanArabicText(reel.clueHighlight);
      expectCleanArabicText(reel.explanation);
      expectCleanArabicText(reel.goldenRule);
      expectCleanArabicText(reel.familyShareText);

      expect(reel.choices).toHaveLength(2);
      expect(reel.choices.map((c) => c.id)).toEqual(['a', 'b']);
      const safeCount = reel.choices.filter((c) => c.isSafe).length;
      expect(safeCount).toBe(1);
      for (const choice of reel.choices) {
        expectCleanArabicText(choice.label);
      }

      if (reel.relatedLink) {
        expectCleanArabicText(reel.relatedLink.label);
        expect(reel.relatedLink.href.startsWith('/')).toBe(true);
      }

      expect(getAmanReelById(reel.id)).toEqual(reel);
      expect(findSafeReelChoice(reel).isSafe).toBe(true);
    }

    for (const track of AMAN_TRACKS) {
      expect(perTrack.get(track.id) ?? 0).toBeGreaterThanOrEqual(2);
      expect(getAmanReelsByTrack(track.id)).toHaveLength(perTrack.get(track.id) ?? 0);
    }
    expect(getAmanReelsByTrack('all')).toHaveLength(20);
  });

  it('loads 8 simulator scenarios sim01..sim08 with valid action and red_flags modes', () => {
    expect(AMAN_SIMULATOR_ROUND_SIZE).toBe(8);
    expect(AMAN_SIMULATOR_SCENARIOS).toHaveLength(8);

    const expectedIds = Array.from({ length: 8 }, (_, i) => `sim${String(i + 1).padStart(2, '0')}`);
    expect(AMAN_SIMULATOR_SCENARIOS.map((s) => s.id)).toEqual(expectedIds);
    expect(AMAN_SIMULATOR_SCENARIOS.map((s) => s.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    const validTracks = new Set(AMAN_TRACKS.map((t) => t.id));
    let actionCount = 0;
    let redFlagsCount = 0;

    for (const scenario of AMAN_SIMULATOR_SCENARIOS) {
      expect(validTracks.has(scenario.track)).toBe(true);
      expect(scenario.audioUrl).toBeNull();
      expectCleanArabicText(scenario.timeLabel);
      expectCleanArabicText(scenario.title);
      expectCleanArabicText(scenario.prompt);
      expectCleanArabicText(scenario.mockData.headerTitle);
      expectCleanArabicText(scenario.mockData.headerSubtitle);
      expectCleanArabicText(scenario.safeFeedback);
      expectCleanArabicText(scenario.trappedFeedback);
      expectCleanArabicText(scenario.takeaway);

      if (scenario.mode === 'action') {
        actionCount += 1;
        expect(scenario.choices).toBeDefined();
        expect(scenario.choices).toHaveLength(3);
        const safeChoices = scenario.choices!.filter((c) => c.isSafe);
        expect(safeChoices).toHaveLength(1);
        expect(safeChoices[0].riskImpact).toBe(0);
        for (const choice of scenario.choices!) {
          expectCleanArabicText(choice.label);
          expectCleanArabicText(choice.feedback);
          if (!choice.isSafe) {
            expect(choice.riskImpact).toBeGreaterThan(0);
          }
        }
      } else {
        redFlagsCount += 1;
        const elements = scenario.mockData.mockElements ?? [];
        expect(elements.length).toBeGreaterThanOrEqual(4);
        const flags = elements.filter((el) => el.isRedFlag);
        const benign = elements.filter((el) => !el.isRedFlag);
        expect(flags.length).toBeGreaterThanOrEqual(2);
        expect(benign.length).toBeGreaterThanOrEqual(1);
        expect(scenario.redFlagsRequired).toBe(flags.length);

        for (const flag of flags) {
          expectCleanArabicText(flag.label);
          expect(EASTERN_ARABIC_DIGITS.test(flag.value)).toBe(false);
          expectCleanArabicText(flag.flagExplanation ?? '');
        }
        for (const el of benign) {
          expectCleanArabicText(el.label);
          expectCleanArabicText(el.benignNote ?? '');
        }
      }

      expect(getAmanSimulatorScenarioById(scenario.id)).toEqual(scenario);
    }

    expect(actionCount).toBe(5);
    expect(redFlagsCount).toBe(3);
  });

  it('loads 6 first-aid protocols with steps, doNotDo warnings, and verified contacts', () => {
    expect(AMAN_FIRST_AID).toHaveLength(6);
    expect(AMAN_FIRST_AID.map((f) => f.id)).toEqual([
      'otp_shared',
      'suspicious_link_apk',
      'whatsapp_hijacked',
      'money_sent',
      'card_exposed',
      'extortion',
    ]);

    for (const item of AMAN_FIRST_AID) {
      expectCleanArabicText(item.title);
      expectCleanArabicText(item.subtitle);
      expectCleanArabicText(item.calmReassurance);
      expect(item.immediateSteps.length).toBeGreaterThanOrEqual(4);
      for (const step of item.immediateSteps) {
        expectCleanArabicText(step.title);
        expectCleanArabicText(step.detail);
      }
      expect(item.doNotDo.length).toBeGreaterThanOrEqual(2);
      for (const warning of item.doNotDo) {
        expectCleanArabicText(warning);
      }
      expect(item.contacts.length).toBeGreaterThanOrEqual(2);
      for (const contact of item.contacts) {
        expectCleanArabicText(contact.label);
        expect(EASTERN_ARABIC_DIGITS.test(contact.value)).toBe(false);
      }
      expect(getAmanFirstAidById(item.id)).toEqual(item);
    }
  });

  it('loads 4 practical checklists with 5-6 items each', () => {
    expect(AMAN_CHECKLISTS).toHaveLength(4);
    expect(AMAN_CHECKLISTS.map((c) => c.id)).toEqual([
      'post_sanctions_cleanup',
      'whatsapp_lockdown',
      'wallet_card_safety',
      'parents_phone_setup',
    ]);

    const itemIds = new Set<string>();
    for (const checklist of AMAN_CHECKLISTS) {
      expectCleanArabicText(checklist.title);
      expectCleanArabicText(checklist.subtitle);
      expectCleanArabicText(checklist.audienceHint);
      expect(checklist.estimatedMinutes).toBeGreaterThanOrEqual(2);
      expect(checklist.items.length).toBeGreaterThanOrEqual(5);
      for (const item of checklist.items) {
        expect(itemIds.has(item.id)).toBe(false);
        itemIds.add(item.id);
        expectCleanArabicText(item.title);
        expectCleanArabicText(item.howTo);
        expectCleanArabicText(item.whyItMatters);
      }
      expect(getAmanChecklistById(checklist.id)).toEqual(checklist);
    }
  });

  it('computes simulator and checklist rank tiers across all boundary scores', () => {
    expect(getSimulatorRank(8, 8).id).toBe('digital-shield');
    expect(getSimulatorRank(6, 8).id).toBe('sharp-protector');
    expect(getSimulatorRank(7, 8).id).toBe('sharp-protector');
    expect(getSimulatorRank(4, 8).id).toBe('aware-user');
    expect(getSimulatorRank(5, 8).id).toBe('aware-user');
    expect(getSimulatorRank(3, 8).id).toBe('needs-practice');
    expect(getSimulatorRank(0, 8).id).toBe('needs-practice');
    expect(getSimulatorRank(0, 0).id).toBe('needs-practice');

    expect(getChecklistRank(21, 21).id).toBe('digital-shield');
    expect(getChecklistRank(16, 21).id).toBe('sharp-protector');
    expect(getChecklistRank(9, 21).id).toBe('aware-user');
    expect(getChecklistRank(3, 21).id).toBe('needs-practice');
    expect(getChecklistRank(0, 0).id).toBe('needs-practice');
  });

  it('computes community trap percentage from AmanStats safely', () => {
    const stats: AmanStats = {
      items: {
        r01: { safe: 3, trapped: 7 },
        r02: { safe: 0, trapped: 0 },
      },
      simulator_scores: { '7': 4 },
      total_runs: 4,
      average_score: 6.5,
    };

    expect(getItemTrapPercentage(stats, 'r01')).toBe(70);
    expect(getItemTrapPercentage(stats, 'r02')).toBeNull();
    expect(getItemTrapPercentage(stats, 'missing')).toBeNull();
    expect(getItemTrapPercentage(null, 'r01')).toBeNull();
  });

  it('builds family and simulator WhatsApp share text and URLs', () => {
    const reel = getAmanReelById('r01')!;
    const reelText = buildReelFamilyShareText(reel);
    expect(reelText).toContain(reel.hookTitle);
    expect(reelText).toContain(reel.goldenRule);
    expect(reelText).toContain(AMAN_SHARE_URLS.reels);

    const simText = buildSimulatorShareText(7, 8);
    expect(simText).toContain('7/8');
    expect(simText).toContain('88%');
    expect(simText).toContain(AMAN_SHARE_URLS.simulator);

    const reelsScoreText = buildReelsScoreShareText(18, 20);
    expect(reelsScoreText).toContain('18/20');
    expect(reelsScoreText).toContain('90%');
    expect(reelsScoreText).toContain(AMAN_SHARE_URLS.reels);

    const reelsTrackScoreText = buildReelsScoreShareText(4, 4, 'المال والمحافظ');
    expect(reelsTrackScoreText).toContain('4/4');
    expect(reelsTrackScoreText).toContain('المال والمحافظ');

    const waUrl = buildWhatsAppShareUrl(reelText);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('handles SSR (undefined window) and localStorage safely without throwing', () => {
    expect(readComfortMode()).toBe(false);
    expect(() => writeComfortMode(true)).not.toThrow();
    expect(readChecklistState()).toEqual({});
    expect(() => writeChecklistState({ psc_1: true })).not.toThrow();
    expect(readSimulatorRun()).toBeNull();
    expect(() =>
      saveSimulatorRun({ currentIndex: 1, answers: [], phase: 'playing' }),
    ).not.toThrow();
    expect(() => clearSimulatorRun()).not.toThrow();
    expect(readReelsProgress()).toEqual({ answered: {}, activeTrack: 'all' });
    expect(() => saveReelsProgress({ answered: {}, activeTrack: 'fintech' })).not.toThrow();

    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });

    writeComfortMode(true);
    expect(store.get(COMFORT_MODE_KEY)).toBe('1');
    expect(readComfortMode()).toBe(true);

    writeChecklistState({ psc_1: true, wa_1: false });
    expect(readChecklistState()).toEqual({ psc_1: true, wa_1: false });

    saveSimulatorRun({
      currentIndex: 2,
      answers: [{ scenarioId: 'sim01', isSafe: true, riskImpact: 0, choiceId: 'c2' }],
      phase: 'feedback',
    });
    expect(readSimulatorRun()).toEqual({
      currentIndex: 2,
      answers: [{ scenarioId: 'sim01', isSafe: true, riskImpact: 0, choiceId: 'c2' }],
      phase: 'feedback',
      resultSubmitted: false,
    });
    clearSimulatorRun();
    expect(readSimulatorRun()).toBeNull();

    saveReelsProgress({
      answered: { r01: { choiceId: 'b', isSafe: true } },
      activeTrack: 'fintech',
    });
    expect(readReelsProgress()).toEqual({
      answered: { r01: { choiceId: 'b', isSafe: true } },
      activeTrack: 'fintech',
    });

    // Throwing / corrupted localStorage fallback
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('quota');
        },
        removeItem: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(readComfortMode()).toBe(false);
    expect(() => writeComfortMode(false)).not.toThrow();
    expect(readChecklistState()).toEqual({});
    expect(readSimulatorRun()).toBeNull();
    expect(readReelsProgress()).toEqual({ answered: {}, activeTrack: 'all' });
  });

  it('recovers cleanly from corrupt JSON and malformed shapes in localStorage', () => {
    // 1. Completely invalid JSON strings across all keys
    stubLocalStorage({
      [COMFORT_MODE_KEY]: '{not-valid-json',
      'sz-aman-checklist-v1': '{broken-json',
      'sz-aman-simulator-run-v1': '<<<corrupt>>>',
      'sz-aman-reels-v1': 'undefined',
    });

    expect(readComfortMode()).toBe(false);
    expect(readChecklistState()).toEqual({});
    expect(readSimulatorRun()).toBeNull();
    expect(readReelsProgress()).toEqual({ answered: {}, activeTrack: 'all' });

    // 2. Valid JSON with wrong types / array / null / partial corruption
    stubLocalStorage({
      [COMFORT_MODE_KEY]: 'true',
      'sz-aman-checklist-v1': JSON.stringify(['psc_1', 'wa_1']),
      'sz-aman-simulator-run-v1': JSON.stringify({
        currentIndex: 999,
        phase: 'bogus_phase',
        answers: 'not-an-array',
      }),
      'sz-aman-reels-v1': JSON.stringify({
        activeTrack: 'non_existent_track',
        answered: {
          r01: { choiceId: 'z', isSafe: true },
          r02: { choiceId: 'a', isSafe: 'yes' },
          unknown_reel: { choiceId: 'a', isSafe: true },
          r03: { choiceId: 'a', isSafe: true },
        },
      }),
    });

    expect(readComfortMode()).toBe(false);
    expect(readChecklistState()).toEqual({});
    expect(readSimulatorRun()).toBeNull();
    expect(readReelsProgress()).toEqual({
      answered: { r03: { choiceId: 'a', isSafe: true } },
      activeTrack: 'all',
    });

    // 3. Checklist object containing mixed non-boolean values keeps only booleans
    stubLocalStorage({
      'sz-aman-checklist-v1': JSON.stringify({
        psc_1: true,
        wa_1: false,
        wa_2: 'true',
        wa_3: 1,
        wa_4: null,
      }),
    });
    expect(readChecklistState()).toEqual({ psc_1: true, wa_1: false });
  });

  it('persists checklist round-trips and validates simulator resume state', () => {
    stubLocalStorage();

    // Checklist round-trip: write, update, toggle off, reset subset
    writeChecklistState({ psc_1: true, psc_2: false });
    expect(readChecklistState()).toEqual({ psc_1: true, psc_2: false });
    writeChecklistState({ psc_1: true, psc_2: true, wa_1: true });
    expect(readChecklistState()).toEqual({ psc_1: true, psc_2: true, wa_1: true });
    writeChecklistState({ wa_1: true });
    expect(readChecklistState()).toEqual({ wa_1: true });

    // Simulator resume state: clamps out-of-range index, sanitizes invalid entries, defaults phase
    stubLocalStorage({
      'sz-aman-simulator-run-v1': JSON.stringify({
        currentIndex: -5,
        phase: 'unknown',
        resultSubmitted: true,
        answers: [
          { scenarioId: 'sim01', isSafe: true, riskImpact: 0, choiceId: 'c2' },
          { scenarioId: 'sim_invalid', isSafe: true, riskImpact: 0 },
          { scenarioId: 'sim02', isSafe: 'yes', riskImpact: 20 },
          null,
        ],
      }),
    });
    expect(readSimulatorRun()).toEqual({
      currentIndex: 0,
      answers: [{ scenarioId: 'sim01', isSafe: true, riskImpact: 0, choiceId: 'c2' }],
      phase: 'playing',
      resultSubmitted: true,
    });

    stubLocalStorage({
      'sz-aman-simulator-run-v1': JSON.stringify({
        currentIndex: 42,
        phase: 'results',
        answers: [{ scenarioId: 'sim02', isSafe: false, riskImpact: 20, foundFlags: ['el_url'] }],
      }),
    });
    expect(readSimulatorRun()).toEqual({
      currentIndex: AMAN_SIMULATOR_SCENARIOS.length - 1,
      answers: [{ scenarioId: 'sim02', isSafe: false, riskImpact: 20, foundFlags: ['el_url'] }],
      phase: 'results',
      resultSubmitted: false,
    });
  });

  it('handles getItemTrapPercentage edge cases and encodes Arabic WhatsApp share URLs safely', () => {
    expect(getItemTrapPercentage(null, 'r01')).toBeNull();
    expect(getItemTrapPercentage(undefined, 'r01')).toBeNull();

    const stats: AmanStats = {
      items: {
        zeroed: { safe: 0, trapped: 0 },
        all_safe: { safe: 10, trapped: 0 },
        all_trapped: { safe: 0, trapped: 5 },
        rounded: { safe: 2, trapped: 1 },
        negative_guarded: { safe: -5, trapped: 4 },
      },
      simulator_scores: {},
      total_runs: 0,
      average_score: null,
    };

    expect(getItemTrapPercentage(stats, 'missing_id')).toBeNull();
    expect(getItemTrapPercentage(stats, 'zeroed')).toBeNull();
    expect(getItemTrapPercentage(stats, 'all_safe')).toBe(0);
    expect(getItemTrapPercentage(stats, 'all_trapped')).toBe(100);
    expect(getItemTrapPercentage(stats, 'rounded')).toBe(33);
    expect(getItemTrapPercentage(stats, 'negative_guarded')).toBe(100);

    const arabicPayload = 'تنبيه أمان: لا تشارك رمز التحقق (OTP)!\nتحقّق من الرابط؟ &ref=100%';
    const waUrl = buildWhatsAppShareUrl(arabicPayload);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    const encodedQuery = waUrl.slice('https://wa.me/?text='.length);
    expect(encodedQuery).not.toMatch(/[\u0600-\u06FF\s]/);
    expect(decodeURIComponent(encodedQuery)).toBe(arabicPayload);
  });

  it('finds the safe reel choice regardless of slot and falls back safely', () => {
    const firstSafe = getAmanReelById('r02')!;
    expect(firstSafe.choices[0].isSafe).toBe(true);
    expect(findSafeReelChoice(firstSafe)).toEqual(firstSafe.choices[0]);

    const secondSafe = getAmanReelById('r01')!;
    expect(secondSafe.choices[1].isSafe).toBe(true);
    expect(findSafeReelChoice(secondSafe)).toEqual(secondSafe.choices[1]);

    const fallbackReel: AmanReel = {
      ...firstSafe,
      choices: [
        { ...firstSafe.choices[0], isSafe: false },
        { ...firstSafe.choices[1], isSafe: false },
      ],
    };
    expect(findSafeReelChoice(fallbackReel)).toEqual(fallbackReel.choices[0]);
  });

  it('keeps every relatedLink.href across all 4 aman datasets valid and free of stale /games/fakenews links', () => {
    const collectedHrefs: string[] = [];

    for (const reel of AMAN_REELS) {
      if (reel.relatedLink) collectedHrefs.push(reel.relatedLink.href);
    }
    for (const scenario of AMAN_SIMULATOR_SCENARIOS) {
      if (scenario.relatedLink) collectedHrefs.push(scenario.relatedLink.href);
    }
    for (const checklist of AMAN_CHECKLISTS) {
      for (const item of checklist.items) {
        if (item.relatedLink) collectedHrefs.push(item.relatedLink.href);
      }
    }
    for (const firstAid of AMAN_FIRST_AID) {
      for (const contact of firstAid.contacts) {
        if (contact.kind === 'link') {
          expect(contact.href).toBeDefined();
          if (contact.href) collectedHrefs.push(contact.href);
        }
      }
    }

    expect(collectedHrefs.length).toBeGreaterThan(0);
    for (const href of collectedHrefs) {
      expect(href.startsWith('/') || href.startsWith('https://')).toBe(true);
      expect(href).not.toContain('/games/fakenews');
    }
  });

  it('deduplicates repeated scenario answers when reading a saved simulator run', () => {
    stubLocalStorage({
      'sz-aman-simulator-run-v1': JSON.stringify({
        currentIndex: 1,
        phase: 'feedback',
        resultSubmitted: false,
        answers: [
          { scenarioId: 'sim01', isSafe: false, riskImpact: 25, choiceId: 'c1' },
          { scenarioId: 'sim01', isSafe: true, riskImpact: 0, choiceId: 'c2' },
        ],
      }),
    });

    expect(readSimulatorRun()?.answers).toEqual([
      { scenarioId: 'sim01', isSafe: false, riskImpact: 25, choiceId: 'c1' },
    ]);
  });

  it('treats saved final-episode feedback as resumable until the final result is shown/submitted', () => {
    const makeAnswers = (count: number): AmanSimulatorAnswerRecord[] =>
      AMAN_SIMULATOR_SCENARIOS.slice(0, count).map((scenario) => ({
        scenarioId: scenario.id,
        isSafe: true,
        riskImpact: 0,
      }));

    expect(isResumableSimulatorRun(null)).toBe(false);
    expect(
      isResumableSimulatorRun({
        currentIndex: 0,
        answers: [],
        phase: 'playing',
        resultSubmitted: false,
      }),
    ).toBe(false);

    const midRun: AmanSavedSimulatorRun = {
      currentIndex: 3,
      answers: makeAnswers(3),
      phase: 'playing',
      resultSubmitted: false,
    };
    expect(isResumableSimulatorRun(midRun)).toBe(true);
    expect(resolveSimulatorResumeTarget(midRun)).toEqual({ index: 3, phase: 'app' });

    const finalFeedback: AmanSavedSimulatorRun = {
      currentIndex: AMAN_SIMULATOR_ROUND_SIZE - 1,
      answers: makeAnswers(AMAN_SIMULATOR_ROUND_SIZE),
      phase: 'feedback',
      resultSubmitted: false,
    };
    expect(isResumableSimulatorRun(finalFeedback)).toBe(true);
    expect(resolveSimulatorResumeTarget(finalFeedback)).toEqual({
      index: AMAN_SIMULATOR_ROUND_SIZE - 1,
      phase: 'feedback',
    });

    expect(
      isResumableSimulatorRun({
        ...finalFeedback,
        resultSubmitted: true,
      }),
    ).toBe(false);
    expect(
      isResumableSimulatorRun({
        ...finalFeedback,
        phase: 'results',
      }),
    ).toBe(false);

    // Even if storage says playing after all answers are recorded, offer resume and reopen final feedback.
    const completedPlayingRun: AmanSavedSimulatorRun = {
      ...finalFeedback,
      phase: 'playing',
    };
    expect(isResumableSimulatorRun(completedPlayingRun)).toBe(true);
    expect(resolveSimulatorResumeTarget(completedPlayingRun)).toEqual({
      index: AMAN_SIMULATOR_ROUND_SIZE - 1,
      phase: 'feedback',
    });
  });

  it('keeps lightweight ID indexes in sync with the JSON datasets and formats Arabic counts properly', () => {
    expect(AMAN_REEL_IDS).toEqual(AMAN_REELS.map((reel) => reel.id));
    expect(AMAN_CHECKLIST_IDS).toEqual(AMAN_CHECKLISTS.map((list) => list.id));
    expect(AMAN_CHECKLIST_ITEM_IDS).toEqual(
      AMAN_CHECKLISTS.flatMap((list) => list.items.map((item) => item.id)),
    );

    expect(formatArabicCount(1, ARABIC_COUNTS.card)).toBe('بطاقة واحدة');
    expect(formatArabicCount(2, ARABIC_COUNTS.card)).toBe('بطاقتان');
    expect(formatArabicCount(5, ARABIC_COUNTS.card)).toBe('5 بطاقات');
    expect(formatArabicCount(10, ARABIC_COUNTS.card)).toBe('10 بطاقات');
    expect(formatArabicCount(11, ARABIC_COUNTS.card)).toBe('11 بطاقة');
    expect(formatArabicCount(20, ARABIC_COUNTS.card)).toBe('20 بطاقة');
    expect(formatArabicCount(0, ARABIC_COUNTS.card)).toBe('0 بطاقة');
    // Last-two-digit Arabic agreement for counts above 100 (matches docs/modules/promises.md).
    expect(formatArabicCount(100, ARABIC_COUNTS.round)).toBe('100 جولة');
    expect(formatArabicCount(101, ARABIC_COUNTS.round)).toBe('101 جولة');
    expect(formatArabicCount(103, ARABIC_COUNTS.round)).toBe('103 جولات');
    expect(formatArabicCount(110, ARABIC_COUNTS.round)).toBe('110 جولات');
    expect(formatArabicCount(111, ARABIC_COUNTS.round)).toBe('111 جولة');
    expect(formatArabicCount(0, ARABIC_COUNTS.safeSituation)).toBe('0 موقف آمن');
    expect(formatArabicCount(100, ARABIC_COUNTS.safeSituation)).toBe('100 موقف آمن');
  });
});
