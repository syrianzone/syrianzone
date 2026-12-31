import React from 'react';
import { Eye } from 'lucide-react';
import { cardTablePath } from '@/Domain/cards/api';
import type { CardTable } from '@/Domain/cards/types';
import { googleLoginHref } from '@/Lib/authRedirect';

/** Under a running table: that the viewer is only watching, and that the page has lost the server. */
export default function OnlineFoot({ table, signedIn, syncError }: { table: CardTable; signedIn: boolean; syncError: boolean }): React.ReactElement {
  return (
    <>
      {table.my_seat === null && (
        <p className="flex shrink-0 items-center justify-center gap-2 pb-3 pt-1 text-sm font-bold">
          <Eye className="size-4" aria-hidden />
          تشاهد الطاولة
          {!signedIn && (
            <a href={googleLoginHref(cardTablePath(table.game, table.code))} className="text-primary underline underline-offset-4">
              سجّل الدخول
            </a>
          )}
        </p>
      )}
      {syncError && (
        <p role="status" className="shrink-0 pb-3 text-center text-sm font-bold">
          تعذّر تحديث الطاولة، نعيد المحاولة تلقائياً…
        </p>
      )}
    </>
  );
}
