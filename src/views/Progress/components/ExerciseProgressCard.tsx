import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import LineChart from "@/components/charts/LineChart";
import { ThemedText } from "@/components/themed-text";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { IconSize, Opacity, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { formatWeight } from "@/lib/numbers";
import {
  metricSeries,
  rangeDelta,
  type HistoryPoint,
  type Metric,
  type Range,
} from "@/lib/progress";
import { capitalize } from "@/lib/text";
import {
  deltaDirection,
  formatDelta,
  formatMetric,
  formatSet,
  formatShortDate,
} from "../utils/formatMetric";
import Card from "./Card";

interface ExerciseProgressCardProps {
  name: string;
  /** Every session of the exercise, oldest first. */
  history: HistoryPoint[];
  metrics: Metric[];
  metric: Metric;
  onMetricChange: (metric: Metric) => void;
  range: Range;
  onRangeChange: (range: Range) => void;
  /** The session shown in the readout; the latest one when null or out of the range. */
  selectedWorkoutId: string | null;
  onSelectWorkout: (workoutId: string) => void;
  onPickExercise: () => void;
  now: Date;
}

const RANGES: Range[] = ["1m", "3m", "1y", "all"];
const RANGE_KEY = { "1m": "m1", "3m": "m3", "1y": "y1", all: "all" } as const satisfies Record<Range, string>;
const DELTA_ICON = { up: "arrow-up", down: "arrow-down", flat: "minus" } as const;
const RECENT_SESSIONS = 3;

const makeStyles = (c: ThemeColors) => ({
  picker: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    minHeight: 48,
    paddingHorizontal: Spacing.tight,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surfaceInput,
  },
  pickerName: {
    flex: 1,
  },
  readout: {
    gap: Spacing.half,
  },
  delta: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  recent: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  recentRow: {
    flexDirection: "row" as const,
    gap: Spacing.tight,
  },
  recentDate: {
    width: 56,
  },
  recentSets: {
    flex: 1,
  },
});

/** One exercise over time: pick it, pick what to measure and for how long, and read the trend. */
const ExerciseProgressCard = ({
  name,
  history,
  metrics,
  metric,
  onMetricChange,
  range,
  onRangeChange,
  selectedWorkoutId,
  onSelectWorkout,
  onPickExercise,
  now,
}: ExerciseProgressCardProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  const series = metricSeries(history, metric, range, now);
  const found = series.findIndex((item) => item.point.workoutId === selectedWorkoutId);
  const selectedIndex = found >= 0 ? found : series.length - 1;
  const selected = series[selectedIndex];
  const delta = rangeDelta(series);

  const exerciseName = capitalize(name);
  const metricLabel = t(`progress.exercise.metric.${metric}`);
  const period = t(`progress.exercise.period.${RANGE_KEY[range]}`);
  const amount = (value: number) => formatMetric(metric, value, dateLocale, t);

  const chartLabel =
    series.length > 1
      ? t("progress.exercise.chartA11y", {
          metric: metricLabel,
          name: exerciseName,
          from: amount(series[0].value),
          to: amount(series[series.length - 1].value),
          period,
        })
      : t("progress.exercise.chartA11ySingle", {
          metric: metricLabel,
          name: exerciseName,
          to: selected ? amount(selected.value) : "",
        });

  const recent = history.slice(-RECENT_SESSIONS).reverse();
  const direction = delta === null ? null : deltaDirection(delta);

  return (
    <Card>
      <ThemedText type="overline" tone="secondary" accessibilityRole="header">
        {t("progress.exercise.title")}
      </ThemedText>

      <Pressable
        onPress={onPickExercise}
        accessibilityRole="button"
        accessibilityLabel={t("progress.exercise.pickA11y", { name: exerciseName })}
        style={({ pressed }) => [styles.picker, pressed && { opacity: Opacity.pressed }]}
      >
        <ThemedText type="bodyStrong" numberOfLines={1} style={styles.pickerName}>
          {exerciseName}
        </ThemedText>
        <MaterialCommunityIcons name="chevron-down" size={IconSize.lg} color={theme.textSecondary} />
      </Pressable>

      <SegmentedControl
        options={metrics.map((value) => ({ value, label: t(`progress.exercise.metric.${value}`) }))}
        value={metric}
        onChange={onMetricChange}
        accessibilityLabel={t("progress.exercise.metricA11y")}
      />
      <SegmentedControl
        options={RANGES.map((value) => ({ value, label: t(`progress.exercise.range.${RANGE_KEY[value]}`) }))}
        value={range}
        onChange={onRangeChange}
        accessibilityLabel={t("progress.exercise.rangeA11y")}
      />

      {selected ? (
        <>
          <View style={styles.readout}>
            <ThemedText type="headline">{amount(selected.value)}</ThemedText>
            <ThemedText type="caption" tone="secondary" tabular>
              {formatShortDate(selected.date, dateLocale)} ·{" "}
              {t("progress.exercise.bestSet", { set: formatSet(selected.point.bestSet, dateLocale) })}
            </ThemedText>
          </View>

          {delta !== null && direction !== null && (
            <View
              style={styles.delta}
              accessible
              accessibilityLabel={t(`progress.exercise.delta.${direction}`, {
                value: amount(Math.abs(delta)),
                period,
              })}
            >
              <MaterialCommunityIcons
                name={DELTA_ICON[direction]}
                size={IconSize.sm}
                color={direction === "up" ? theme.accentText : theme.textSecondary}
              />
              <ThemedText type="label" tone={direction === "up" ? "accent" : "secondary"} tabular>
                {formatDelta(metric, delta, dateLocale, t)}
              </ThemedText>
              <ThemedText type="label" tone="secondary">
                {period}
              </ThemedText>
            </View>
          )}

          <LineChart
            points={series.map((item) => ({ date: item.date, value: item.value }))}
            selectedIndex={selectedIndex}
            onSelect={(index) => onSelectWorkout(series[index].point.workoutId)}
            formatValue={(value) => formatWeight(value, dateLocale)}
            formatDate={(date) => formatShortDate(date, dateLocale)}
            accessibilityLabel={chartLabel}
          />

          {series.length === 1 && (
            <ThemedText type="label" tone="secondary">
              {t("progress.exercise.single")}
            </ThemedText>
          )}
        </>
      ) : (
        <ThemedText tone="secondary">{t("progress.exercise.noneInRange")}</ThemedText>
      )}

      <View style={styles.recent}>
        <ThemedText type="overline" tone="secondary" accessibilityRole="header">
          {t("progress.exercise.recent")}
        </ThemedText>
        {recent.map((point) => {
          const date = formatShortDate(point.date, dateLocale);
          const sets = point.sets.map((set) => formatSet(set, dateLocale)).join(" · ");
          return (
            <View
              key={point.workoutId}
              style={styles.recentRow}
              accessible
              accessibilityLabel={t("progress.exercise.recentA11y", { date, sets })}
            >
              <ThemedText type="label" tone="secondary" tabular style={styles.recentDate}>
                {date}
              </ThemedText>
              <ThemedText tabular numberOfLines={2} style={styles.recentSets}>
                {sets}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </Card>
  );
};

export default ExerciseProgressCard;
