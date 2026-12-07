import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Section from "@/components/ui/Section";
import Skeleton from "@/components/ui/Skeleton";
import { IconSize, Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useWorkout } from "@/hooks/api/workouts";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { formatVolume } from "@/lib/numbers";
import { capitalize } from "@/lib/text";
import { summarizeWorkout, type ExerciseSummary } from "@/lib/workoutSummary";
import { deltaDirection, formatDelta, formatMetric, formatSet } from "@/views/Progress/utils/formatMetric";

const DELTA_ICON = { up: "arrow-up", down: "arrow-down", flat: "minus" } as const;

const makeStyles = (c: ThemeColors) => ({
  scroll: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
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
  delta: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
  skeleton: {
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
  skeletonStats: {
    height: 88,
    borderRadius: Radius.lg,
  },
  skeletonList: {
    height: 200,
    borderRadius: Radius.lg,
  },
  footer: {
    paddingVertical: Spacing.two,
  },
});

/** What the person did in the workout they just finished, against the times before. */
const WorkoutSummaryScreen = () => {
  const { id: workoutId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, language, dateLocale } = useT();

  const workout = useWorkout(workoutId);
  // Finishing marks this data as stale, so it arrives with the workout just saved.
  const progress = useProgressSessions(language);
  const { data: routines } = useRoutines(language);

  const row = workout.data;
  const sessions = progress.data;
  const finishedAt = row?.finished_at ?? null;
  const summary = useMemo(
    () =>
      row && finishedAt && sessions
        ? summarizeWorkout(sessions, { ...row, finished_at: finishedAt })
        : null,
    [row, finishedAt, sessions]
  );
  const routineName = routines?.find((routine) => routine.id === row?.routine_id)?.name;

  // Old data still being refreshed would show the workout as empty: wait for the new one.
  const refreshing =
    progress.isFetching && !sessions?.some((session) => session.workout_id === workoutId);
  const isLoading = workout.isLoading || progress.isLoading || refreshing;
  // A workout that is missing or still open has no summary to show.
  const isError = workout.isError || progress.isError || (!isLoading && !summary);

  const goHome = () => router.dismissTo("/(tabs)");

  const retry = () => {
    workout.refetch();
    progress.refetch();
  };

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

  const renderExercise = (exercise: ExerciseSummary) => {
    const name = capitalize(exercise.name);
    const direction = exercise.delta === null ? null : deltaDirection(exercise.delta);

    return (
      <View key={exercise.gymbroExerciseId} style={styles.row}>
        <View style={styles.texts}>
          <ThemedText type="bodyStrong" numberOfLines={1}>
            {name}
          </ThemedText>
          <ThemedText type="caption" tone="secondary" tabular>
            {t("summary.exerciseSets", {
              count: exercise.sets,
              set: formatSet(exercise.bestSet, dateLocale),
            })}
          </ThemedText>
        </View>
        {exercise.delta !== null && direction !== null && (
          <View
            style={styles.delta}
            accessible
            accessibilityLabel={t(`summary.delta.${direction}`, {
              value: formatMetric(exercise.metric, Math.abs(exercise.delta), dateLocale, t),
            })}
          >
            <MaterialCommunityIcons
              name={DELTA_ICON[direction]}
              size={IconSize.sm}
              color={direction === "up" ? theme.accentText : theme.textSecondary}
            />
            <ThemedText type="label" tone={direction === "up" ? "accent" : "secondary"} tabular>
              {formatDelta(exercise.metric, exercise.delta, dateLocale, t)}
            </ThemedText>
          </View>
        )}
      </View>
    );
  };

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

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.skeleton} testID="summary-skeleton">
          <Skeleton variant="card" style={styles.skeletonStats} />
          <Skeleton variant="card" style={styles.skeletonList} />
        </View>
      );
    }

    if (isError || !summary) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("summary.loadError")}
          actionLabel={t("common.retry")}
          onAction={retry}
        />
      );
    }

    const duration = t("summary.minutes", { minutes: summary.durationMinutes });

    if (summary.exercises.length === 0) {
      return (
        <EmptyState
          icon="dumbbell"
          title={t("summary.empty")}
          description={t("summary.statA11y", { label: t("summary.duration"), value: duration })}
        />
      );
    }

    return (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.stats}>
          {stat(t("summary.duration"), duration)}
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

        <Section title={t("summary.exercises")}>{summary.exercises.map(renderExercise)}</Section>
      </ScrollView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("summary.title")} overline={routineName} />
      {renderBody()}
      <View style={styles.footer}>
        <Button label={t("summary.done")} onPress={goHome} />
      </View>
    </ScreenContainer>
  );
};

/** A count with its sign: "+1", "−2" (a real minus sign), "0". */
function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return "0";
}

export default WorkoutSummaryScreen;
