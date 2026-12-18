import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView } from "react-native";

import ActiveWorkoutBanner from "@/components/ui/ActiveWorkoutBanner";
import Button from "@/components/ui/Button";
import IconButton from "@/components/ui/IconButton";
import EmptyState from "@/components/ui/EmptyState";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import { Spacing } from "@/constants/theme";
import { useExerciseMuscles, useProgressSessions } from "@/hooks/api/progress";
import { useActiveSplit, useActiveSplitRoutines } from "@/hooks/api/splits";
import { useActiveWorkout, useLastWorkouts } from "@/hooks/api/workouts";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { useT } from "@/i18n";
import {
  defaultExercise,
  exerciseHistory,
  metricSeries,
  metricsFor,
  personalRecords,
  recentRecords,
  trainedExercises,
  workoutDates,
  type Metric,
  type PersonalRecord,
  type Range,
} from "@/lib/progress";
import { loadExerciseIds, muscleLoad } from "@/lib/muscleLoad";
import { suggestRoutine } from "@/lib/suggestRoutine";
import {
  addWeeks,
  startOfWeek,
  weekDays,
  weekStreak,
  weeklyCounts,
  weeklyGoal,
  weeksBetween,
} from "@/lib/weeks";
import ExercisePickerSheet from "./components/ExercisePickerSheet";
import ExerciseProgressCard from "./components/ExerciseProgressCard";
import HistoryLink from "./components/HistoryLink";
import MuscleLoadCard from "./components/MuscleLoadCard";
import ProgressSkeleton from "./components/ProgressSkeleton";
import RecentRecords from "./components/RecentRecords";
import WeekCard from "./components/WeekCard";
import WeeklyChartCard from "./components/WeeklyChartCard";

const WEEKS_SHOWN = 12;

const makeStyles = () => ({
  scroll: {
    flex: 1,
  },
  content: {
    gap: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
});

interface ProgressScreenProps {
  /** For tests: the moment the dashboard counts from. It is the present when left out. */
  now?: Date;
}

const ProgressScreen = ({ now: nowProp }: ProgressScreenProps) => {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { t, language } = useT();
  const now = nowProp ?? new Date();

  const sessionsQuery = useProgressSessions(language);
  const { activeSplit } = useActiveSplit();
  const { data: routines } = useActiveSplitRoutines(language);
  const { data: finishedWorkouts } = useLastWorkouts();
  const { data: activeWorkout } = useActiveWorkout();
  const { start, isStarting } = useStartRoutineWorkout();

  // null until the person chooses: then the dashboard shows what suits the data.
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [chosenMetric, setChosenMetric] = useState<Metric | null>(null);
  const [range, setRange] = useState<Range>("3m");
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Muscle load: how many calendar weeks back from the current one (0 is this week).
  const [loadWeeksBack, setLoadWeeksBack] = useState(0);

  const data = sessionsQuery.data;
  const trained = useMemo(() => trainedExercises(data ?? []), [data]);
  const records = useMemo(() => personalRecords(data ?? []), [data]);
  const dates = useMemo(() => workoutDates(data ?? []), [data]);
  // Muscle load goes back to the week of the first workout, and forward to the current week.
  const oldestWeekBack = dates.length > 0 ? Math.max(0, weeksBetween(dates[0], now)) : 0;
  const weeksBack = Math.min(loadWeeksBack, oldestWeekBack);
  const loadWeek = addWeeks(startOfWeek(now), -weeksBack);
  // Only the muscles of what was trained in the weeks muscle load looks at.
  const loadIds = loadExerciseIds(data ?? [], now, loadWeek);
  const { data: fetchedMuscles } = useExerciseMuscles(loadIds);
  // With nothing to ask for the query stays idle: there are no muscles to wait for.
  const exerciseMuscles = loadIds.length === 0 ? {} : fetchedMuscles;

  const activeId =
    exerciseId && trained.some((exercise) => exercise.exerciseId === exerciseId)
      ? exerciseId
      : defaultExercise(data ?? [], now);
  const history = useMemo(
    () => (activeId ? exerciseHistory(data ?? [], activeId) : []),
    [data, activeId]
  );
  const metrics = metricsFor(history);
  const metric = chosenMetric && metrics.includes(chosenMetric) ? chosenMetric : metrics[0];

  // The routine that is due; with a workout open the banner already says what to do.
  const suggested =
    routines && finishedWorkouts && !activeWorkout ? suggestRoutine(routines, finishedWorkouts) : null;

  const chooseExercise = (id: string) => {
    setExerciseId(id);
    setSelectedWorkoutId(null);
  };

  // A record may be older than the period on screen: widen it so the record is on the chart.
  const showRecord = (record: PersonalRecord) => {
    const visible = metricSeries(
      exerciseHistory(data ?? [], record.exerciseId),
      record.metric,
      range,
      now
    ).some((item) => item.point.workoutId === record.workoutId);
    if (!visible) setRange("all");
    setExerciseId(record.exerciseId);
    setChosenMetric(record.metric);
    setSelectedWorkoutId(record.workoutId);
  };

  const renderBody = () => {
    if (sessionsQuery.isLoading) return <ProgressSkeleton />;

    if (sessionsQuery.isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("progress.loadError")}
          actionLabel={t("common.retry")}
          onAction={() => sessionsQuery.refetch()}
        />
      );
    }

    if (!data || data.length === 0 || !activeId) {
      return (
        <>
          {activeWorkout && <ActiveWorkoutBanner />}
          <EmptyState
            icon="chart-line"
            title={t("progress.empty.title")}
            description={t("progress.empty.description")}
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
        </>
      );
    }

    const counts = weeklyCounts(dates, now, WEEKS_SHOWN);
    const goal = activeSplit && routines ? weeklyGoal(routines) || null : null;
    const exerciseName = trained.find((exercise) => exercise.exerciseId === activeId)?.name ?? "";
    // null until the muscles arrive. This week's card waits for them; it is also left out when
    // there is nothing to show this week and no week before it to go to.
    const loads = exerciseMuscles ? muscleLoad(data, exerciseMuscles, now, loadWeek).muscles : null;
    const showLoad =
      weeksBack > 0 || (loads !== null && (loads.length > 0 || oldestWeekBack > 0));

    return (
      <>
        <WeekCard
          days={weekDays(dates, now)}
          count={counts[counts.length - 1].count}
          goal={goal}
          streak={weekStreak(dates, now)}
        >
          {activeWorkout ? (
            <ActiveWorkoutBanner />
          ) : (
            suggested && (
              <Button
                label={t("progress.week.train", { name: suggested.name })}
                onPress={() => start(suggested)}
                disabled={isStarting}
              />
            )
          )}
        </WeekCard>

        <HistoryLink onPress={() => router.push("/history")} />

        <ExerciseProgressCard
          name={exerciseName}
          history={history}
          metrics={metrics}
          metric={metric}
          onMetricChange={setChosenMetric}
          range={range}
          onRangeChange={setRange}
          selectedWorkoutId={selectedWorkoutId}
          onSelectWorkout={setSelectedWorkoutId}
          onPickExercise={() => setPickerOpen(true)}
          now={now}
        />

        <RecentRecords records={recentRecords(records, now)} onSelect={showRecord} />

        <WeeklyChartCard counts={counts} />

        {showLoad && (
          <MuscleLoadCard
            loads={loads}
            weekStart={loadWeek}
            isCurrentWeek={weeksBack === 0}
            canGoBack={weeksBack < oldestWeekBack}
            onPrevious={() => setLoadWeeksBack(Math.min(weeksBack + 1, oldestWeekBack))}
            onNext={() => setLoadWeeksBack(Math.max(weeksBack - 1, 0))}
            now={now}
          />
        )}
      </>
    );
  };

  return (
    <ScreenContainer testID="screen-progress">
      <ScreenHeader
        // Tab titles are written in capitals, like RUTINAS or PERFIL.
        title={t("progress.title").toLocaleUpperCase(language)}
        right={
          <IconButton
            icon="history"
            onPress={() => router.push("/history")}
            accessibilityLabel={t("history.open")}
          />
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {renderBody()}
      </ScrollView>

      {pickerOpen && activeId && (
        <ExercisePickerSheet
          exercises={trained}
          selectedId={activeId}
          onSelect={chooseExercise}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </ScreenContainer>
  );
};

export default ProgressScreen;
