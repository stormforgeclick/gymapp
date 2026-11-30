import { useState } from "react";

import BarChart from "@/components/charts/BarChart";
import { ThemedText } from "@/components/themed-text";
import { useT } from "@/i18n";
import type { WeekCount } from "@/lib/weeks";
import { formatShortDate } from "../utils/formatMetric";
import Card from "./Card";

interface WeeklyChartCardProps {
  /** Oldest week first, the current one last. */
  counts: WeekCount[];
}

/** Workouts per week over the last weeks; the current week is selected until another is pressed. */
const WeeklyChartCard = ({ counts }: WeeklyChartCardProps) => {
  const { t, dateLocale } = useT();
  const [selected, setSelected] = useState<number | null>(null);

  const selectedIndex = selected ?? counts.length - 1;
  const bars = counts.map((week) => ({
    value: week.count,
    label: t("progress.weekly.bar", {
      date: formatShortDate(week.weekStart, dateLocale),
      count: week.count,
    }),
  }));

  return (
    <Card>
      <ThemedText type="overline" tone="secondary" accessibilityRole="header">
        {t("progress.weekly.title")}
      </ThemedText>
      <ThemedText type="label" tabular>
        {bars[selectedIndex]?.label}
      </ThemedText>
      <BarChart
        bars={bars}
        selectedIndex={selectedIndex}
        onSelect={setSelected}
        accessibilityLabel={t("progress.weekly.title")}
      />
    </Card>
  );
};

export default WeeklyChartCard;
