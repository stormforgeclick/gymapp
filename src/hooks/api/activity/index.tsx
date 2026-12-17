import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/providers/AuthProvider";
import { countUnreadActivity, getActivity, markActivityRead } from "./queries";

const ACTIVITY_KEY = ["activity"] as const;

/** The user's Activity inbox, the newest first. */
export const useActivity = () => {
  const { session } = useAuth();
  const userId = session?.user.id;

  return useQuery({
    queryKey: [...ACTIVITY_KEY, "list", userId],
    queryFn: getActivity,
    enabled: !!userId,
  });
};

/** Unread items, for the bell on Home. Polled like the gymbro requests badge. */
export const useUnreadActivityCount = () => {
  const { session } = useAuth();
  const userId = session?.user.id;

  return useQuery({
    queryKey: [...ACTIVITY_KEY, "unread", userId],
    queryFn: countUnreadActivity,
    enabled: !!userId,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
};

export const useMarkActivityRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => markActivityRead(ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...ACTIVITY_KEY, "unread"] }),
  });
};
