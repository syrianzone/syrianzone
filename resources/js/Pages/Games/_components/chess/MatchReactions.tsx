import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellOff, Smile } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { chessApi } from '@/Domain/chess/api';
import type { ChessGame, ChessReaction, ChessReactionId, ChessSide } from '@/Domain/chess/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { clockSkew, nameOf } from '../../_lib/chessOnline';
import { other } from '../../_lib/chess';
import { REACTIONS, reactionWindow } from '../../_lib/chessReactions';
import { playSound } from '../../_lib/gameSounds';
import { useGameWorld } from '../gameWorld';

const MUTE_KEY = 'sz-chess-hide-reactions';

function readMute() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

interface Props {
  game: ChessGame;
  me: ChessSide | null;
  orientation: ChessSide;
}

/** Spectators and archived games never mount the private feed. */
export default function MatchReactions({ game, me, orientation }: Props) {
  const remaining = reactionWindow(game);
  if (!me || !remaining) return null;
  return (
    <Picker key={game.code} code={game.code} me={me} orientation={orientation}
      opponent={nameOf(game, other(me))} serverNow={game.server_now} remaining={remaining} />
  );
}

interface PickerProps {
  code: string;
  me: ChessSide;
  orientation: ChessSide;
  opponent: string;
  serverNow: string;
  remaining: number;
}

const Picker = React.memo(function Picker({ code, me, orientation, opponent, serverNow, remaining }: PickerProps) {
  const world = useGameWorld();
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(readMute);
  const [expired, setExpired] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [incoming, setIncoming] = useState<ChessReaction | null>(null);
  const [outgoing, setOutgoing] = useState<ChessReaction | null>(null);
  const lastId = useRef<string | null>(null);
  const skew = useRef(0);

  useEffect(() => {
    skew.current = clockSkew({ server_now: serverNow }, Date.now());
    if (remaining === Infinity) return;
    const timer = window.setTimeout(() => setExpired(true), remaining);
    return () => window.clearTimeout(timer);
  }, [remaining, serverNow]);

  useEffect(() => {
    if (muted || expired) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    let loading = false;
    const load = async () => {
      if (loading || document.hidden) return;
      window.clearTimeout(timer);
      loading = true;
      let delay = 2000;
      try {
        const batch = await chessApi.reactions(code, signal);
        if (signal.aborted) return;
        setUnavailable(false);
        const reaction = batch.find((item) => item.side !== me);
        if (reaction && reaction.id !== lastId.current && Date.parse(reaction.expires_at) > Date.now() + skew.current) {
          lastId.current = reaction.id;
          setIncoming(reaction);
          playSound('message');
        }
      } catch {
        if (!signal.aborted) setUnavailable(true);
        delay = 8000;
      } finally {
        loading = false;
        if (!signal.aborted) timer = window.setTimeout(load, delay);
      }
    };
    void load();
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [code, me, muted, expired]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  function toggleMute() {
    setMuted(!muted);
    setIncoming(null);
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
    } catch {
      // The preference still works for this game.
    }
  }

  async function send(id: ChessReactionId) {
    if (sending || cooldown || expired) return;
    setSending(true);
    setOpen(false);
    try {
      const sent = await chessApi.react(code, id);
      setOutgoing(sent);
      setCooldown(4);
    } catch (error) {
      notify.error(apiErrorMessage(error, 'تعذّر إرسال التفاعل.'));
    } finally {
      setSending(false);
    }
  }

  if (expired) return null;
  const finished = remaining !== Infinity;
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="sz-duel__key" aria-label={muted ? 'تفاعلات المباراة، تفاعلات الخصم مكتومة' : 'تفاعلات المباراة'}>
            <Smile className="size-5" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent dir="rtl" side="top" sideOffset={8} collisionPadding={10} aria-label="تفاعلات المباراة"
          className={cn(world, 'w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border-border p-2 text-foreground')}>
          <div className="grid grid-cols-3 gap-1">
            {(Object.keys(REACTIONS) as ChessReactionId[]).map((id) => (
              <button key={id} type="button" disabled={sending || cooldown > 0} onClick={() => void send(id)}
                className="flex flex-col items-center gap-1 rounded-lg bg-card p-2 text-xs font-bold hover:bg-accent disabled:opacity-50">
                <span aria-hidden className="text-2xl">{REACTIONS[id][0]}</span>
                {REACTIONS[id][1]}
              </button>
            ))}
          </div>
          {cooldown > 0 && <p className="mt-2 text-center text-xs text-muted-foreground">التفاعل التالي بعد {cooldown} ث</p>}
          {unavailable && !muted && <p role="status" className="mt-2 text-xs text-destructive">تعذّر استلام التفاعلات. نعيد المحاولة…</p>}
          <button type="button" aria-pressed={muted} onClick={toggleMute}
            className="mt-1 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-bold hover:bg-accent aria-pressed:text-primary">
            {muted ? <BellOff className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
            كتم تفاعلات الخصم
          </button>
        </PopoverContent>
      </Popover>
      {[outgoing, incoming].map((reaction) => reaction && (
        <Bubble key={reaction.id} reaction={reaction} name={reaction.side === me ? 'أنت' : opponent}
          orientation={orientation} finished={finished} skew={skew.current} />
      ))}
    </>
  );
});

function Bubble({ reaction, name, orientation, finished, skew }: {
  reaction: ChessReaction;
  name: string;
  orientation: ChessSide;
  finished: boolean;
  skew: number;
}) {
  const [target, setTarget] = useState<Element | null>(null);
  const world = useGameWorld();
  useEffect(() => {
    const left = Date.parse(reaction.expires_at) - Date.now() - skew;
    if (left <= 0) {
      setTarget(null);
      return;
    }
    // The avatar anchors each reaction. At game end, lift the bubble above
    // the result dialog so a quick handshake is visible to both players.
    setTarget(finished ? document.body : document.querySelector(`[data-seat="${reaction.side}"]`));
    const timer = window.setTimeout(() => setTarget(null), left);
    return () => window.clearTimeout(timer);
  }, [reaction, orientation, finished, skew]);
  if (!target) return null;
  const [emoji, label] = REACTIONS[reaction.reaction];
  return createPortal(
    <div role="status" className={finished
      ? cn(world, 'pointer-events-none fixed inset-x-0 z-[60] mx-auto flex w-fit items-center gap-2 rounded-full px-4 py-1 text-foreground shadow-xl')
      : 'sz-duel__reaction'}
      style={finished ? { top: reaction.side === orientation ? '4rem' : '1rem' } : undefined}>
      <span aria-hidden className="text-2xl motion-safe:animate-in motion-safe:zoom-in">{emoji}</span>
      <span className={finished ? 'text-sm font-bold' : 'sr-only'}><bdi>{name}</bdi> · {label}</span>
    </div>,
    target,
  );
}
