import { useEffect } from "react";
import { Toaster, toast } from "@/components/ui/toast";
import { notify, type NotificationPayload } from "@/core/notifications/notificationService";

/**
 * Bridges imperative notificationService events into the shadcn/Base UI Toaster primitive.
 */
export function NotificationToastContainer() {
  useEffect(() => {
    const unsubscribe = notify.subscribe((payload: NotificationPayload) => {
      toast.add({
        title: payload.message,
        description: payload.description,
        type: payload.type,
        timeout: payload.duration ?? 4000,
      });
    });

    return unsubscribe;
  }, []);

  return <Toaster />;
}

export default NotificationToastContainer;
