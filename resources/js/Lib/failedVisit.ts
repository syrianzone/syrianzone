import { router } from '@inertiajs/react';
import { notify } from '@/Lib/notify';

/** A visit, as Inertia's events describe it. */
export interface StartedVisit {
    url: URL;
    method: string;
    only: string[];
    except: string[];
}

export type FailedVisit = { open: string } | { say: string };

/**
 * What to do with a visit the server answered with a failure page. Opening a
 * page: open that address for real, so the failure page (resources/views/errors)
 * has working links. A form or a partial reload: say it, and leave what the
 * reader typed on screen.
 */
export function afterFailedVisit(visit: StartedVisit | null, status: number): FailedVisit {
    if (visit && visit.method === 'get' && visit.only.length === 0 && visit.except.length === 0) {
        return { open: visit.url.href };
    }
    if (status === 419) return { say: 'انتهت صلاحية الصفحة. أعد تحميلها ثم حاول مجدداً.' };
    if (status === 429) return { say: 'طلبات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مجدداً.' };
    return { say: 'تعذّر تنفيذ الطلب. حاول مجدداً بعد قليل.' };
}

/** Replaces Inertia's own window for failures, where links cannot leave the frame. */
export function watchFailedVisits(): void {
    let pressed: StartedVisit | null = null;
    let failedStatus: number | null = null;
    const answer = (visit: StartedVisit | null) => {
        if (failedStatus === null) return;
        const next = afterFailedVisit(visit, failedStatus);
        failedStatus = null;
        if ('open' in next) window.location.assign(next.open);
        else notify.error(next.say);
    };

    router.on('before', (event) => {
        if (!event.detail.visit.prefetch) pressed = event.detail.visit;
    });
    router.on('httpException', (event) => {
        const { status, headers } = event.detail.response;
        // The not-found page is a normal Inertia page: let it open.
        if (headers['x-inertia']) return;
        event.preventDefault();
        failedStatus = status;
        // A page that was loaded ahead has no request of its own left to finish:
        // then the failure belongs to the link that was just pressed.
        setTimeout(() => answer(pressed));
    });
    // The failure itself does not say which visit it was, but that visit
    // finishes right after it, before anything else can run.
    router.on('finish', (event) => answer(event.detail.visit));
}
