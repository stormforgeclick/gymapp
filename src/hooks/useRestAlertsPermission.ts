import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useT } from "@/i18n";
import {
  enableRestAlerts,
  getRestAlertsPermission,
  type RestAlertsPermission,
} from "@/lib/restNotifications";

export type UseRestAlertsPermissionResult = {
  /** `null` until the first check resolves. */
  permission: RestAlertsPermission | null;
  /** Asks for the permission if the OS still can, otherwise opens the system settings. */
  enable: () => Promise<void>;
};

/**
 * Tracks whether rest-complete alerts can ring, re-checking when the app returns to the
 * foreground (the user may come back from the system settings).
 */
export function useRestAlertsPermission(): UseRestAlertsPermissionResult {
  const { t } = useT();
  const channelName = t("workout.rest.channelName");
  const [permission, setPermission] = useState<RestAlertsPermission | null>(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    const next = await getRestAlertsPermission();
    if (mountedRef.current) setPermission(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
    };
  }, [refresh]);

  const enable = useCallback(async () => {
    const next = await enableRestAlerts(channelName);
    if (mountedRef.current) setPermission(next);
  }, [channelName]);

  return { permission, enable };
}
