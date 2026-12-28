import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Scene } from '../_map/core';
import { readAddress, writeAddress } from '@/Domain/newsMap/address';
import { aroundTown, loadMapTowns, type MapTown, type Where } from '@/Domain/newsMap/places';
import { isInTime, knownStories, newestAt, periodWithNews, selectStories, widerPeriod, type View } from '@/Domain/newsMap/select';
import { postId } from '@/Domain/newsMap/story';
import { readTales } from '@/Domain/newsMap/tales';
import { endOf, everything, lastDays, movedOn, presetOf, presets, readingAt, startOf, type Period } from '@/Domain/newsMap/time';
import type { TopicId } from '@/Domain/newsMap/topics';
import type { Mark, Story, TotalKind } from '@/Domain/newsMap/types';
import { notify } from '@/Lib/notify';
import { useAddress } from './useAddress';
import { useStories } from './useStories';

type Towns = Awaited<ReturnType<typeof loadMapTowns>>;

const PAGE = 60;

const without = (view: View): View => ({ ...view, mark: null, total: null, added: [] });

/** Everything the page holds: what the reader chose, what follows from it, and what the presses do. */
export function useNewsMap(initial: { stories: Story[]; readAt: string; from: string; search: string }) {
  const data = useStories(initial);
  const { stories, reading, loadedFrom, failed, loadAll } = data;

  const [link] = useState(() => readAddress(initial.search, readingAt(initial.readAt)));
  const [view, setView] = useState<View>({ where: link.where, period: link.period, topics: link.topics, mark: link.mark, total: link.total, added: [] });
  const [openLink, setOpenLink] = useState<string | null>(null);
  const [moment, setMoment] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  /** The time grows until the chosen place has news. */
  const [widening, setWidening] = useState(false);
  /** A shared link names a town and a story before their lists have arrived. */
  const [awaitedTown, setAwaitedTown] = useState(link.town);
  const [awaitedStory, setAwaitedStory] = useState(link.story);
  const [towns, setTowns] = useState<Towns | null>(null);

  /* ---------- what follows ---------- */

  const { period } = view;
  const known = useMemo(() => knownStories(stories, period, reading), [stories, period, reading]);
  const loading = widening || startOf(period, reading) < loadedFrom;
  const chosen = useMemo(() => (loading ? [] : selectStories(known, view, reading)), [known, view, reading, loading]);
  const tales = useMemo(() => readTales(stories), [stories]);
  const open = useMemo(() => (openLink ? tales.asTold(openLink) : null), [tales, openLink]);
  const scene = useMemo<Scene>(
    () => ({ view, reading, stories: chosen, moment: moment ?? endOf(period, reading), open }),
    [view, reading, chosen, moment, period, open],
  );

  /* ---------- what moves by itself ---------- */

  const [read, setRead] = useState(reading);
  if (read !== reading) {
    setRead(reading);
    setView((before) => ({ ...before, period: movedOn(before.period, read, reading) }));
  }

  if (widening) {
    const span = periodWithNews(stories, view, reading);
    if (span !== null || loadedFrom === 0) {
      setWidening(false);
      const abroad = view.where.kind === 'abroad' && selectStories(stories, { ...view, period: everything(reading) }, reading).length > 0;
      if (span !== null) setView({ ...view, period: lastDays(span, reading) });
      else if (abroad) setView({ ...view, period: everything(reading) });
    }
  }
  /** Older news is asked for when it is shown, when nothing newer is left to offer, and when the open story has earlier chapters. */
  const wantsOlder = loading || (open !== null && !tales.isWhole(open)) || (chosen.length === 0 && widerPeriod(stories, view, reading, loadedFrom) === null);
  useEffect(() => {
    if (wantsOlder) loadAll();
  }, [wantsOlder, loadAll]);

  const [townsAsked, setTownsAsked] = useState(0);
  const [townsFailed, setTownsFailed] = useState(false);
  useEffect(() => {
    let left = false;
    setTownsFailed(false);
    loadMapTowns().then((list) => { if (!left) setTowns(list); }).catch((error: unknown) => {
      console.error('[news map] towns', error);
      if (!left) setTownsFailed(true);
    });
    return () => { left = true; };
  }, [townsAsked]);
  /** The search asks again when the first try did not reach the list. */
  const askTowns = useCallback(() => setTownsAsked((times) => times + 1), []);

  if (awaitedTown && towns) {
    const town = towns.onMap.find((entry) => entry.code === awaitedTown);
    setAwaitedTown(null);
    if (town) setView({ ...view, where: aroundTown(town) });
  }

  /** A shared story opens even when it is older than the days shown: the days widen to hold it. */
  useEffect(() => {
    if (!awaitedStory || awaitedTown) return;
    const told = stories.flatMap((story) => story.steps).find((step) => postId(step.link) === awaitedStory);
    if (!told) {
      if (loadedFrom > 0 && !failed) loadAll();
      else {
        setAwaitedStory(null);
        notify.error(failed ? 'تعذّر تحميل هذا الخبر' : 'لم يعد هذا الخبر موجوداً');
      }
      return;
    }
    const story = tales.asTold(told.link)!;
    setAwaitedStory(null);
    setOpenLink(told.link);
    setView((before) => {
      if (isInTime(story, before.period, reading)) return before;
      const preset = presets(reading).find(({ span }) => newestAt(story) >= startOf(lastDays(span, reading), reading));
      return { ...before, period: lastDays(preset?.span ?? reading.days, reading) };
    });
  }, [awaitedStory, awaitedTown, stories, tales, reading, loadedFrom, failed, loadAll]);

  const awaited = awaitedTown !== null || awaitedStory !== null;
  const address = writeAddress(view, open ? postId(open.link) : null, reading);
  useAddress(awaited ? null : address, open !== null, (search) => {
    const story = new URLSearchParams(search).get('p');
    if (story) setAwaitedStory(story);
    else setOpenLink(null);
  });

  /* ---------- the reader's hand ---------- */

  /** Every change of what is shown closes the open story: the list it stood in is another one now. */
  const change = useCallback((next: (before: View) => View) => {
    setView(next);
    setOpenLink(null);
    setMoment(null);
    setLimit(PAGE);
  }, []);

  const choosePlace = useCallback((where: Where) => {
    setWidening(presetOf(period, reading) !== null);
    change((before) => ({ ...without(before), where }));
  }, [change, period, reading]);

  const choosePeriod = useCallback((next: Period) => {
    setWidening(false);
    change((before) => ({ ...before, period: next }));
  }, [change]);

  const toggleTopic = useCallback((topic: TopicId | null) => change((before) => ({
    ...before,
    total: null,
    topics: topic === null ? [] : before.topics.includes(topic) ? before.topics.filter((id) => id !== topic) : [...before.topics, topic],
  })), [change]);

  const chooseMark = useCallback((mark: Mark | null) => change((before) => ({ ...before, total: null, mark: before.mark === mark ? null : mark })), [change]);
  const chooseTotal = useCallback((total: TotalKind) => change((before) => ({ ...before, mark: null, total: before.total === total ? null : total })), [change]);

  const addStories = useCallback((more: readonly Story[]) => {
    setView((before) => ({ ...before, added: [...before.added, ...more.map((story) => story.link)] }));
    setLimit((before) => Math.max(before, chosen.length + more.length));
  }, [chosen.length]);

  const chooseTown = useCallback((town: MapTown) => choosePlace(aroundTown(town)), [choosePlace]);

  const openStory = useCallback((story: { link: string }) => {
    setMoment(null);
    setOpenLink(story.link);
  }, []);
  const closeStory = useCallback(() => setOpenLink(null), []);

  return {
    data, view, reading, known, chosen, tales, open, scene, loading, moment, towns, townsFailed, address,
    limit,
    showMore: useCallback(() => setLimit((before) => before + PAGE), []),
    askTowns, choosePlace, choosePeriod, toggleTopic, chooseMark, chooseTotal, addStories, chooseTown, openStory, closeStory, setMoment,
  };
}

export type NewsMap = ReturnType<typeof useNewsMap>;
