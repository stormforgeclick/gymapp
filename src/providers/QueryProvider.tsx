import type { DehydrateOptions, Query, QueryClient } from "@tanstack/react-query";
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
 * Home's lists: the routines (one per language) and the splits. Kept on the phone
 * so the app opened offline still shows the routines it last saw.
 */
const isHomeQuery = ({ queryKey, state }: Query) =>
  state.status === "success" &&
  ((queryKey[0] === "routines" && queryKey.length === 2) ||
    (queryKey[0] === "splits" && queryKey.length === 1));

/** What is saved on the phone: the workout's (see `workoutDehydrateOptions`) and Home's lists. */
const appDehydrateOptions = (client: QueryClient): DehydrateOptions => {
  const workout = workoutDehydrateOptions(client);
  return {
    ...workout,
    shouldDehydrateQuery: (query) =>
      isHomeQuery(query) || (workout.shouldDehydrateQuery?.(query) ?? false),
  };
};

/** Home's lists stay in memory as long as the save, so the next save still has them. */
const registerHomeOffline = (client: QueryClient, { gcTime }: { gcTime: number }) => {
  client.setQueryDefaults(["routines"], { gcTime });
  client.setQueryDefaults(["splits"], { gcTime });
};

/**
 * The React Query client, with the open workout and its changes not yet saved
 * kept on the phone: they come back when the app opens again, and the changes
 * are sent once there is a connection. Home's routines and splits are kept too,
 * so Home is not empty when the app opens offline.
 */
export function QueryProvider({ children, client = queryClient, persister = queryPersister }: Props) {
  // Before the saved cache is read back, so its changes find their functions.
  useState(() => {
    registerWorkoutOffline(client, { gcTime: PERSIST_MAX_AGE });
    registerHomeOffline(client, { gcTime: PERSIST_MAX_AGE });
  });

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: PERSIST_MAX_AGE,
        buster: PERSIST_BUSTER,
        dehydrateOptions: appDehydrateOptions(client),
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
