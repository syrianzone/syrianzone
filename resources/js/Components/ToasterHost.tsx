import * as React from 'react';
import { Toaster, toast } from '@/Components/ui/sonner';
import { registerToastDispatcher, type PendingToast } from '@/Lib/notify';

function dispatchToast({ kind, message, options }: PendingToast): void {
  switch (kind) {
    case 'success':
      toast.success(message, options);
      break;
    case 'error':
      toast.error(message, options);
      break;
    case 'info':
      toast.info(message, options);
      break;
    case 'warning':
      toast.warning(message, options);
      break;
    case 'message':
      toast(message, options);
      break;
  }
}

/**
 * Lazy-loaded toast host mounted once in MainLayout on the first `notify.*` call.
 * Keeping `sonner` behind this dynamic chunk removes it from the initial entry
 * bundle while draining any toast queued before the chunk finished loading.
 */
export default function ToasterHost() {
  React.useEffect(() => {
    registerToastDispatcher(dispatchToast);
    return () => registerToastDispatcher(null);
  }, []);

  return <Toaster />;
}
