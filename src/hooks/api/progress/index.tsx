import { useQuery } from "@tanstack/react-query";
import { getProgressSessions } from "./queries";
import type { Language } from "@/i18n";

/** The language is part of the key because exercise names arrive translated. */
export const useProgressSessions = (language: Language = "es") =>
  useQuery({
    queryKey: ["progress", language],
    queryFn: () => getProgressSessions(language),
  });
