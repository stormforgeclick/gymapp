import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import EmptyState from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Section from "@/components/ui/Section";
import Skeleton from "@/components/ui/Skeleton";
import { Radius, Spacing } from "@/constants/theme";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useWorkout, useWorkoutExercises } from "@/hooks/api/workouts";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { capitalize } from "@/lib/text";
import { summarizeWorkout } from "@/lib/workoutSummary";
import { formatWorkoutDate } from "@/views/History/utils/formatHistory";
import WorkoutStats from "@/views/WorkoutSummary/components/WorkoutStats";
import WorkoutSetList from "./components/WorkoutSetList";

const makeStyles = () => ({
  scroll: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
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
});

interface WorkoutDetailScreenProps {
  /** For tests: the moment the date is written from. It is the present when left out. */
  now?: Date;
}

/** One finished workout of the history: its numbers and every set that was logged. */
const WorkoutDetailScreen = ({ now: nowProp }: WorkoutDetailScreenProps) => {
  const { id: workoutId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { t, language, dateLocale } = useT();
  const now = nowProp ?? new Date();

  const workout = useWorkout(workoutId);
  // get_workout_exercises reads finished workouts too: every set, done or not, warm-ups included.
  const exercises = useWorkoutExercises(workoutId, language);
  // The numbers follow the Progress rules, as in the summary after finishing.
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

  const isLoading = workout.isLoading || exercises.isLoading || progress.isLoading;
  const isError = workout.isError || exercises.isError || progress.isError;
  // A missing workout, or one still open, is not part of the history.
  const notFound = !isLoading && !isError && (!row || !finishedAt);

  const retry = () => {
    workout.refetch();
    exercises.refetch();
    progress.refetch();
  };

  const title = row && finishedAt ? formatWorkoutDate(row.started_at, dateLocale, now) : t("history.title");

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.skeleton} testID="workout-detail-skeleton">
          <Skeleton variant="card" style={styles.skeletonStats} />
          <Skeleton variant="card" style={styles.skeletonList} />
        </View>
      );
    }

    if (isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("history.detail.loadError")}
          actionLabel={t("common.retry")}
          onAction={retry}
        />
      );
    }

    if (notFound || !summary) {
      return (
        <EmptyState
          icon="file-search-outline"
          title={t("history.detail.notFound")}
          description={t("history.detail.notFoundDescription")}
        />
      );
    }

    const logged = exercises.data ?? [];

    return (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <WorkoutStats summary={summary} />

        {logged.length === 0 ? (
          <ThemedText tone="secondary">{t("history.detail.noExercises")}</ThemedText>
        ) : (
          logged.map((exercise) => (
            <Section key={exercise.id} title={capitalize(exercise.name)}>
              <WorkoutSetList sets={exercise.sets} />
            </Section>
          ))
        )}
      </ScrollView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]} testID="screen-workout-detail">
      <ScreenHeader
        title={title}
        overline={routineName ?? (row && finishedAt ? t("history.freeWorkout") : undefined)}
        onBack={() => router.back()}
        size="headline"
      />
      {renderBody()}
    </ScreenContainer>
  );
};

export default WorkoutDetailScreen;
