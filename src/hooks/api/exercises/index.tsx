import {
  getExercise,
  getExercises,
  getExercisesFilters,
} from "@/hooks/api/exercises/queries";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { Language } from "@/i18n";

export function useExercises(
  selectedFilters: Record<string, string | undefined>,
  search: string,
  language: Language = "es",
  {
    keepPreviousResults = false,
  }: {
    /**
     * Keep showing the results of the last search or filter while the next ones load
     * (`isPlaceholderData` says so), instead of none: the list keeps its height.
     */
    keepPreviousResults?: boolean;
  } = {}
) {
  return useInfiniteQuery({
    queryKey: ["exercises", selectedFilters, search, language],

    placeholderData: keepPreviousResults ? keepPreviousData : undefined,

    queryFn: ({ pageParam }) => {
      return getExercises(selectedFilters, search, language, pageParam);
    },

    initialPageParam: 0,

    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.length < 20) {
        return undefined;
      }

      return allPages.length * 20;
    },
  });
}

export const useExercisesFilters = (language: Language = "es") => {
  return useQuery({
    queryKey: ["exercisesFilters", language],
    queryFn: () => getExercisesFilters(language),
    staleTime: Infinity,
  });
};

export const useExercise = (id: string, language: Language = "es") => {
  return useQuery({
    queryKey: ["exercise", id, language],
    queryFn: () => getExercise(id, language),
  });
};
