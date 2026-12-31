import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { loadMute, setMute, wakeOnGesture } from '../_lib/gameAudio';
import { playSound } from '../_lib/gameSounds';
import HeaderButton from './HeaderButton';

/** What makes its own sound when it is pressed. */
const SPEAKS = '.sz-tbl__hand, .sz-lanes, .sz-tbl__bid, .sz-dbl__cards, .sz-board, .sz-die, .sz-race__shells, .sz-tin, .sz-chess-board, .sz-bus__sounds, .sz-tawla__board, .sz-tawla__throw, .sz-tawla__choices, .sz-kah__sounds';

/** Everything else that can be pressed on a game's page, its dialogs too. */
function tapped({ target }: MouseEvent): void {
  if (target instanceof Element && target.closest('button, a[href], [role="switch"]') && !target.closest(SPEAKS)) playSound('tap');
}

/** The sound button in a game's header: one choice for every game, kept on this device. */
export default function SoundToggle(): React.ReactElement {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(loadMute());
    const sleep = wakeOnGesture();
    document.addEventListener('click', tapped, true);
    return () => {
      sleep();
      document.removeEventListener('click', tapped, true);
    };
  }, []);
  return (
    <HeaderButton
      icon={muted ? VolumeX : Volume2}
      aria-label="أصوات اللعبة"
      aria-pressed={!muted}
      title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
      onClick={() => {
        setMute(!muted);
        setMuted(!muted);
        if (muted) playSound('named');
      }}
    />
  );
}
