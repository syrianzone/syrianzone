import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { loadMute, playChessSound, setMute, unlockChessAudio } from '../../_lib/chessSounds';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';

export default function SoundToggle() {
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    setMuted(loadMute());
    document.addEventListener('pointerdown', unlockChessAudio, true);
    document.addEventListener('keydown', unlockChessAudio, true);
    return () => {
      document.removeEventListener('pointerdown', unlockChessAudio, true);
      document.removeEventListener('keydown', unlockChessAudio, true);
    };
  }, []);
  return (
    <HeaderPortal>
      <HeaderButton icon={muted ? VolumeX : Volume2} aria-label="أصوات اللعبة" aria-pressed={!muted}
        title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
        onClick={() => {
          setMute(!muted);
          setMuted(!muted);
          if (muted) playChessSound('move');
        }}
      />
    </HeaderPortal>
  );
}
