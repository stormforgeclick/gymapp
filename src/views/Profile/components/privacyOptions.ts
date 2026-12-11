import type { SegmentedOption } from "@/components/ui/SegmentedControl";
import type { useT } from "@/i18n";

export type PrivacyLevel = "private" | "gymbros" | "public";

/**
 * The choices of every privacy selector, from the least to the most open, with the
 * same labels the app uses wherever it names a privacy level.
 */
export const privacyOptions = (
  t: ReturnType<typeof useT>["t"]
): SegmentedOption<PrivacyLevel>[] => [
  { value: "private", label: t("splits.visibility.private") },
  { value: "gymbros", label: t("splits.visibility.gymbros") },
  { value: "public", label: t("splits.visibility.public") },
];
