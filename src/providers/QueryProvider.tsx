import type { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider, type Persister } from "@tanstack/react-query-persist-client";
import { useState, type ReactNode } from "react";

import {
  registerWorkoutOffline,
  resumeWorkoutMutations,
  workoutDehydrateOptions,
} from "@/hooks/api/workouts/offline";
import { PERSIST_BUSTER, PERSIST_MAX_AGE, queryPersister } from "@/lib/persist";
import { queryClient } from "@/lib/queryClient";

type Props = {
  children: ReactNode;
  /** The app's client; tests pass their own. */
  client?: QueryClient;
  persister?: Persister;
};

/**
 * The React Query client, with the open workout and its changes not yet saved
 * kept on the phone: they come back when the app opens again, and the changes
 * are sent once there is a connection.
 */
export function QueryProvider({ children, client = queryClient, persister = queryPersister }: Props) {
  // Before the saved cache is read back, so its changes find their functions.
  useState(() => registerWorkoutOffline(client, { gcTime: PERSIST_MAX_AGE }));

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: PERSIST_MAX_AGE,
        buster: PERSIST_BUSTER,
        dehydrateOptions: workoutDehydrateOptions(client),
      }}
      // Not awaited: offline the changes wait, and the app must not wait with them.
      onSuccess={() => {
        void resumeWorkoutMutations(client);
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
