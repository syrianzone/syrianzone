import { useState } from 'react';
import { ChevronLeft, ChevronRight, Images } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/Components/ui/dialog';
import { Button } from '@/Components/ui/button';
import { album } from './bulletins';

export default function Album() {
  const [index, setIndex] = useState(0);
  const [scene, title, caption] = album[index];
  return (
    <Dialog>
      <DialogTrigger className="flex items-center gap-1">
        <Images size={16} aria-hidden /> الميمات
      </DialogTrigger>
      <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>ألبوم القصر</DialogTitle>
          <DialogDescription>بطاقات ساخرة من وحي الجولانية السياسية</DialogDescription>
        </DialogHeader>
        <figure aria-live="polite">
          <div className={`palace-art palace-art--${scene} rounded-xl`} aria-hidden />
          <figcaption className="mt-3 min-h-24 text-center">
            <h3 className="mb-1 text-xl font-bold">{title}</h3>
            {caption}
          </figcaption>
        </figure>
        <div className="flex items-center justify-between">
          <Button variant="outline" onClick={() => setIndex((index + album.length - 1) % album.length)}>
            <ChevronRight aria-hidden /> السابقة
          </Button>
          <bdi dir="ltr" className="text-sm tabular-nums">{index + 1} / {album.length}</bdi>
          <Button onClick={() => setIndex((index + 1) % album.length)}>
            التالية <ChevronLeft aria-hidden />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
