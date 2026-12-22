import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import IconButton from "@/components/ui/IconButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import Section from "@/components/ui/Section";
import Skeleton from "@/components/ui/Skeleton";
import { Radius, Spacing } from "@/constants/theme";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import {
  type FinishedSetPatch,
  useDeleteFinishedSet,
  useDeleteFinishedWorkout,
  useEditFinishedSet,
  useMoveFinishedWorkout,
  useWorkout,
  useWorkoutExercises,
} from "@/hooks/api/workouts";
import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { isWorkoutAlreadyMoved } from "@/lib/errors";
import { capitalize } from "@/lib/text";
import { daysBetween, workoutDay } from "@/lib/workoutDay";
import { summarizeWorkout } from "@/lib/workoutSummary";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";
import { formatWorkoutDate } from "@/views/History/utils/formatHistory";
import WorkoutStats from "@/views/WorkoutSummary/components/WorkoutStats";
import MoveDateSheet from "./components/MoveDateSheet";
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

/**
 * One finished workout of the history: its numbers and every set that was logged.
 * In edit mode the weight and reps of each set can be corrected, a set or the
 * whole workout deleted, and the workout moved to another day (tapping its
 * date); nothing can be added (the database refuses it).
 */
const WorkoutDetailScreen = ({ now: nowProp }: WorkoutDetailScreenProps) => {
  const { id: workoutId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { t, language, dateLocale } = useT();
  const now = nowProp ?? new Date();
  const dialog = useDialog();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);

  const workout = useWorkout(workoutId);
  // get_workout_exercises reads finished workouts too: every set, done or not.
  const exercises = useWorkoutExercises(workoutId, language);
  // The numbers follow the Progress rules, as in the summary after finishing.
  const progress = useProgressSessions(language);
  const { data: routines } = useRoutines(language);
  const editSet = useEditFinishedSet(workoutId, language);
  const deleteSet = useDeleteFinishedSet(workoutId, language);
  const deleteWorkout = useDeleteFinishedWorkout();
  const moveWorkout = useMoveFinishedWorkout(workoutId, language);

  const row = workout.data;
  const sessions = progress.data;
  const finishedAt = row?.finished_at ?? null;
  // When each checked set was checked: the day the workout counts on and where its duration ends.
  const completedTimes = useMemo(
    () =>
      (exercises.data ?? []).flatMap((exercise) =>
        exercise.sets.filter((set) => set.completed).map((set) => set.completed_at)
      ),
    [exercises.data]
  );
  const summary = useMemo(
    () =>
      row && finishedAt && sessions
        ? summarizeWorkout(sessions, { ...row, finished_at: finishedAt, completed_times: completedTimes })
        : null,
    [row, finishedAt, sessions, completedTimes]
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

  const showSaveError = () => toast.show(t("workout.toast.saveError"), { tone: "error" });

  const handleChangeSet = (setId: string, patch: FinishedSetPatch) =>
    editSet.mutate({ setId, patch }, { onError: showSaveError });

  // Nothing can be added to a finished workout, so a deleted set cannot come back.
  const confirmDeleteSet = (set: WorkoutSet, label: string) =>
    dialog.show({
      title: t("history.detail.deleteSetTitle", { label }),
      message: t("history.detail.deleteSetMessage"),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("history.detail.deleteSet"),
          variant: "destructive",
          onPress: () => deleteSet.mutate(set.id, { onError: showSaveError }),
        },
      ],
    });

  const confirmDeleteWorkout = () =>
    dialog.show({
      title: t("history.detail.deleteWorkoutTitle"),
      message: t("history.detail.deleteWorkoutMessage"),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("history.detail.deleteWorkout"),
          variant: "destructive",
          onPress: () =>
            deleteWorkout.mutate(workoutId, {
              onSuccess: () => {
                toast.show(t("history.detail.deleted"));
                router.dismissTo("/history");
              },
              onError: () => toast.show(t("history.detail.deleteError"), { tone: "error" }),
            }),
        },
      ],
    });

  // The day it counts on: the day most of its checked sets were checked, as in the history.
  const day = useMemo(() => row && workoutDay(row.started_at, completedTimes), [row, completedTimes]);
  const title =
    day && finishedAt ? formatWorkoutDate(day.toISOString(), dateLocale, now) : t("history.title");

  // A move is sent once: not again until the one on its way is settled. The ref
  // stops a second confirm in the same moment; the state disables the date.
  const moveSent = useRef(false);
  const [moveSending, setMoveSending] = useState(false);
  // While a move is being saved the date can't be opened, so no second move is dropped.
  const moveBusy = moveSending || moveWorkout.isPending;

  // The whole workout moves by the days from the day it shows to the chosen one,
  // so it shows on that day afterwards. It sends the start it saw, so a repeat
  // of a move already saved is refused instead of moving it twice.
  const handleMove = (chosen: Date) => {
    if (!day || !row || moveSent.current || moveWorkout.isPending) return;
    moveSent.current = true;
    setMoveSending(true);
    const move = { days: daysBetween(day, chosen), expectedStartedAt: row.started_at };
    moveWorkout.mutate(move, {
      onSettled: () => {
        moveSent.current = false;
        setMoveSending(false);
      },
      onSuccess: () =>
        toast.show(
          t("history.detail.moved", {
            date: chosen.toLocaleDateString(dateLocale, { day: "numeric", month: "long" }),
          })
        ),
      onError: (error) => {
        if (isWorkoutAlreadyMoved(error)) {
          // Where the workout really is: the hook reads it again too, once settled.
          workout.refetch();
          exercises.refetch();
          toast.show(t("history.detail.alreadyMoved"));
          return;
        }
        toast.show(t("history.detail.moveError"), { tone: "error" });
      },
    });
  };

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
              <WorkoutSetList
                sets={exercise.sets}
                editing={editing}
                onChangeSet={handleChangeSet}
                onDeleteSet={confirmDeleteSet}
              />
            </Section>
          ))
        )}

        {editing && (
          <Button
            label={t("history.detail.deleteWorkout")}
            variant="danger"
            leftIcon="trash-can-outline"
            onPress={confirmDeleteWorkout}
          />
        )}
      </ScrollView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]} testID="screen-workout-detail">
      <ScreenHeader
        title={title}
        overline={routineName ?? (row && finishedAt ? t("history.deletedRoutine") : undefined)}
        onBack={() => router.back()}
        size="headline"
        {...(editing && summary && day
          ? {
              onTitlePress: () => {
                if (!moveBusy) setMoving(true);
              },
              titleBusy: moveBusy,
              titleAccessibilityLabel: t("history.detail.dateA11y", { date: title }),
              titleAccessibilityHint: t("history.detail.dateHint"),
            }
          : {})}
        right={
          !summary ? undefined : editing ? (
            <Button label={t("history.detail.done")} size="sm" onPress={() => setEditing(false)} />
          ) : (
            <IconButton
              icon="pencil-outline"
              onPress={() => setEditing(true)}
              accessibilityLabel={t("history.detail.edit")}
            />
          )
        }
      />
      {renderBody()}
      {moving && day && (
        <MoveDateSheet currentDay={day} today={now} onConfirm={handleMove} onClose={() => setMoving(false)} />
      )}
    </ScreenContainer>
  );
};

export default WorkoutDetailScreen;
