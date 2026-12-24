import { useEffect, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { EMPTY_PLAN, decodePlan, encodePlan, isEmpty, type Plan } from './plan';

const SAVED_PLAN_KEY = 'sz-priorities-plan';
const RESET_TOAST = { id: 'sz-priorities-reset' };

function readSaved(): Plan | null {
  try {
    return decodePlan(localStorage.getItem(SAVED_PLAN_KEY) ?? '');
  } catch {
    return null; // Storage can be blocked: the visit starts empty.
  }
}

function save(plan: Plan): void {
  try {
    if (isEmpty(plan)) localStorage.removeItem(SAVED_PLAN_KEY);
    else localStorage.setItem(SAVED_PLAN_KEY, encodePlan(plan));
  } catch {
    // Storage can be blocked: the plan lasts for this visit.
  }
}

interface PlanState {
  /** The plan on screen: the visitor's own, or the shared one until they start theirs. */
  plan: Plan;
  /** The plan in the link they opened, if there is one and it is not their own. */
  shared: Plan | null;
  viewingShared: boolean;
  canRestore: boolean;
  change: (next: (plan: Plan) => Plan) => void;
  reset: () => Promise<void>;
  restore: () => void;
  startOwn: () => void;
}

/** The visitor's plan, kept on this device, beside the one in the link they opened. */
export function usePlan(): PlanState {
  const { url } = usePage();
  const [shared, setShared] = useState(() => decodePlan(new URLSearchParams(url.split('?')[1]).get('state') ?? ''));
  const [viewingShared, setViewingShared] = useState(shared !== null);
  const [own, setOwn] = useState(EMPTY_PLAN);
  const [cleared, setCleared] = useState<Plan | null>(null);
  const touched = useRef(false);

  useEffect(() => {
    const saved = readSaved();
    if (!saved) return;
    setOwn(saved);
    // Their own link, on the device they made it on.
    if (shared && encodePlan(saved) === encodePlan(shared)) {
      setShared(null);
      setViewingShared(false);
    }
  }, [shared]);

  useEffect(() => {
    if (touched.current) save(own);
  }, [own]);

  const change = (next: (plan: Plan) => Plan) => {
    touched.current = true;
    setCleared(null);
    setOwn(next);
  };

  return {
    plan: viewingShared && shared ? shared : own,
    shared,
    viewingShared,
    canRestore: cleared !== null,
    change,
    reset: async () => {
      if (isEmpty(own)) return;
      const confirmed = await confirmDialog({
        title: 'إعادة تعيين خطتك؟',
        description: 'ستُمسح كل نقاطك وخياراتك. يمكنك التراجع ما دمت في الصفحة وقبل أي تغيير جديد.',
        confirmText: 'إعادة التعيين',
        destructive: true,
      });
      if (!confirmed) return;
      change(() => EMPTY_PLAN);
      setCleared(own);
      notify.success('أُعيد تعيين كل النقاط والخيارات.', RESET_TOAST);
    },
    restore: () => {
      if (!cleared) return;
      change(() => cleared);
      notify.success('عادت نقاطك وخياراتك كما كانت.', RESET_TOAST);
    },
    startOwn: () => setViewingShared(false),
  };
}
