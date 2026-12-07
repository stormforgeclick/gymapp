import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Section from "@/components/ui/Section";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { formatVolume } from "@/lib/numbers";
import { capitalize } from "@/lib/text";
import type { ExerciseSummary, WorkoutSummary } from "@/lib/workoutSummary";
import { formatDelta, formatMetric, formatSet } from "@/views/Progress/utils/formatMetric";

const makeStyles = (c: ThemeColors) => ({
  container: {
    gap: Spacing.four,
  },
  stats: {
    flexDirection: "row" as const,
    gap: Spacing.two,
  },
  stat: {
    flex: 1,
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.tight,
    minHeight: 48,
  },
  texts: {
    flex: 1,
  },
  trophy: {
    width: 32,
    height: 32,
    borderRadius: Radius.pill,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.surfaceInput,
  },
});

interface WorkoutStatsProps {
  summary: WorkoutSummary;
}

/**
 * The numbers of one finished workout: duration, volume and sets, the change
 * against the workout before of the same routine, and the records it beat.
 * Shared by the summary after finishing and the workout detail of the history.
 */
const WorkoutStats = ({ summary }: WorkoutStatsProps) => {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, dateLocale } = useT();

  const stat = (label: string, value: string) => (
    <View
      style={styles.stat}
      accessible
      accessibilityLabel={t("summary.statA11y", { label, value })}
    >
      <ThemedText type="overline" tone="secondary">
        {label}
      </ThemedText>
      <ThemedText type="title" tabular>
        {value}
      </ThemedText>
    </View>
  );

  const renderRecord = (exercise: ExerciseSummary) => {
    const name = capitalize(exercise.name);
    const set = formatSet(exercise.bestSet, dateLocale);
    const amount = formatMetric(exercise.metric, exercise.value ?? 0, dateLocale, t);
    const value = exercise.metric === "e1rm" ? t("progress.records.e1rm", { value: amount }) : amount;

    return (
      <View
        key={exercise.gymbroExerciseId}
        style={styles.row}
        accessible
        accessibilityLabel={t("summary.recordA11y", { name, set, value })}
      >
        <View style={styles.trophy}>
          <MaterialCommunityIcons name="trophy" size={IconSize.md} color={theme.accentText} />
        </View>
        <View style={styles.texts}>
          <ThemedText type="bodyStrong" numberOfLines={1}>
            {name}
          </ThemedText>
          <ThemedText type="caption" tone="secondary" tabular>
            {set} · {value}
          </ThemedText>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.stats}>
        {stat(t("summary.duration"), t("summary.minutes", { minutes: summary.durationMinutes }))}
        {stat(t("summary.volume"), formatVolume(summary.volume, dateLocale))}
        {stat(t("summary.sets"), String(summary.sets))}
      </View>

      {summary.previous && (
        <ThemedText tone="secondary" tabular>
          {t("summary.vsLast", {
            count: Math.abs(summary.previous.setsDelta),
            volume: formatDelta("volume", summary.previous.volumeDelta, dateLocale, t),
            sets: signed(summary.previous.setsDelta),
          })}
        </ThemedText>
      )}

      {summary.records.length > 0 && (
        <Section title={t("summary.records")}>{summary.records.map(renderRecord)}</Section>
      )}
    </View>
  );
};

/** A count with its sign: "+1", "−2" (a real minus sign), "0". */
function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return "0";
}

export default WorkoutStats;
