import { useRouter } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";

import EmptyState from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Skeleton from "@/components/ui/Skeleton";
import { Radius, Spacing } from "@/constants/theme";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import { useActiveSplitRoutines } from "@/hooks/api/splits";
import { useActiveWorkout, useLastWorkouts, useWorkoutHistory } from "@/hooks/api/workouts";
import type { HistoryWorkout } from "@/hooks/api/workouts/queries";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { useT } from "@/i18n";
import { suggestRoutine } from "@/lib/suggestRoutine";
import { workoutDay } from "@/lib/workoutDay";
import { NO_TOTALS, durationMinutes, totalsByWorkout } from "@/lib/workoutHistory";
import HistoryRow from "./components/HistoryRow";
import { formatWorkoutDate } from "./utils/formatHistory";

const makeStyles = () => ({
  list: {
    flex: 1,
  },
  content: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  skeleton: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  skeletonRow: {
    height: 88,
    borderRadius: Radius.lg,
  },
});

interface HistoryScreenProps {
  /** For tests: the moment dates are written from. It is the present when left out. */
  now?: Date;
}

/**
 * The finished workouts, latest first (by when they were finished); each one
 * opens its detail. Each shows the day it counts on: the day most of its sets
 * were checked (`workoutDay`).
 */
const HistoryScreen = ({ now: nowProp }: HistoryScreenProps) => {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { t, language, dateLocale } = useT();
  const now = nowProp ?? new Date();

  const history = useWorkoutHistory();
  // Sets and volume follow the Progress rules, so they come from its data.
  const progress = useProgressSessions(language);
  const { data: routines } = useRoutines(language);
  // Only for the empty state: the routine that is due, as on Progress.
  const { data: splitRoutines } = useActiveSplitRoutines(language);
  const { data: finishedWorkouts } = useLastWorkouts();
  const { data: activeWorkout } = useActiveWorkout();
  const { start } = useStartRoutineWorkout();

  const workouts = useMemo(() => history.data?.pages.flat() ?? [], [history.data]);
  const totals = useMemo(() => totalsByWorkout(progress.data ?? []), [progress.data]);

  const isLoading = history.isLoading || progress.isLoading;
  const isError = history.isError || progress.isError;

  const retry = () => {
    history.refetch();
    progress.refetch();
  };

  const loadMore = () => {
    if (history.hasNextPage && !history.isFetchingNextPage) history.fetchNextPage();
  };

  const renderSkeleton = (rows: number, testID?: string) => (
    <View style={styles.skeleton} testID={testID}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} variant="card" style={styles.skeletonRow} />
      ))}
    </View>
  );

  const renderWorkout = ({ item }: { item: HistoryWorkout }) => {
    const routine = routines?.find((candidate) => candidate.id === item.routine_id) ?? null;
    // The history only reads finished workouts.
    const finishedAt = item.finished_at ?? item.started_at;

    return (
      <HistoryRow
        date={formatWorkoutDate(
          workoutDay(item.started_at, item.completed_times).toISOString(),
          dateLocale,
          now
        )}
        routine={routine}
        durationMinutes={durationMinutes(item.started_at, finishedAt, item.completed_times)}
        totals={totals.get(item.id) ?? NO_TOTALS}
        onPress={() => router.push({ pathname: "/history/[id]", params: { id: item.id } })}
      />
    );
  };

  const renderBody = () => {
    if (isLoading) return renderSkeleton(5, "history-skeleton");

    if (isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("history.loadError")}
          actionLabel={t("common.retry")}
          onAction={retry}
        />
      );
    }

    if (workouts.length === 0) {
      // With a workout open there is nothing to start: finishing it fills the history.
      const suggested =
        splitRoutines && finishedWorkouts && !activeWorkout
          ? suggestRoutine(splitRoutines, finishedWorkouts)
          : null;

      return (
        <EmptyState
          icon="history"
          title={t("history.empty.title")}
          description={t("history.empty.description")}
          actionVariant="primary"
          actionLabel={
            activeWorkout
              ? undefined
              : suggested
                ? t("progress.empty.start", { name: suggested.name })
                : t("progress.empty.create")
          }
          onAction={
            activeWorkout
              ? undefined
              : () => (suggested ? start(suggested) : router.push("/(tabs)/routines"))
          }
        />
      );
    }

    return (
      <FlatList
        testID="history-list"
        data={workouts}
        keyExtractor={(item) => item.id}
        renderItem={renderWorkout}
        style={styles.list}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={history.isFetchingNextPage ? renderSkeleton(2) : null}
      />
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]} testID="screen-history">
      <ScreenHeader title={t("history.title")} onBack={() => router.back()} />
      {renderBody()}
    </ScreenContainer>
  );
};

export default HistoryScreen;
