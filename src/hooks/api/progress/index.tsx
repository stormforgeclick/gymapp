import { useQuery } from "@tanstack/react-query";
import { getExerciseMuscles, getProgressSessions } from "./queries";
import type { Language } from "@/i18n";

/** The language is part of the key because exercise names arrive translated. */
export const useProgressSessions = (language: Language = "es") =>
  useQuery({
    queryKey: ["progress", language],
    queryFn: () => getProgressSessions(language),
  });

// The catalog barely changes: its muscles are read once a day at most.
const CATALOG_STALE_MS = 24 * 60 * 60 * 1000;

/** The muscles of the given exercises (muscle load in Progress). Idle with none. */
export const useExerciseMuscles = (ids: readonly string[]) => {
  const sorted = [...ids].sort();
  return useQuery({
    queryKey: ["exerciseMuscles", sorted],
    queryFn: () => getExerciseMuscles(sorted),
    enabled: sorted.length > 0,
    staleTime: CATALOG_STALE_MS,
  });
};
