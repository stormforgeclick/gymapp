import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import CustomImage from "@/components/ui/CustomImage";
import EmptyState from "@/components/ui/EmptyState";
import IconButton from "@/components/ui/IconButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import Skeleton from "@/components/ui/Skeleton";
import {
  Radius,
  RoutineColors,
  Spacing,
  type ThemeColors,
} from "@/constants/theme";
import { useProgressSessions } from "@/hooks/api/progress";
import { useRoutines } from "@/hooks/api/routines";
import {
  useActiveWorkout,
  useAddWorkoutExercise,
  useAddWorkoutSet,
  useDeleteWorkoutSet,
  useDiscardWorkout,
  useFinishWorkout,
  useRestoreWorkoutSet,
  useSwapWorkoutExercise,
  useUpdateWorkoutSet,
  useWorkoutExercises,
  useWorkoutSync,
} from "@/hooks/api/workouts";
import type {
  WorkoutExercise,
  WorkoutSetPatch,
} from "@/hooks/api/workouts/queries";
import { useRestTimer, type RestNextSet } from "@/hooks/useRestTimer";
import { useRoutineColor, useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { success, tapLight } from "@/lib/haptics";
import { capitalize } from "@/lib/text";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";
import ExercisePickerSheet from "@/views/RoutineDetails/components/ExercisePickerSheet";
import ExerciseTabs from "./components/ExerciseTabs";
import ProgressBar from "./components/ProgressBar";
import RestTimerCard from "./components/RestTimerCard";
import SetsTable from "./components/SetsTable";
import SyncStatus from "./components/SyncStatus";
import { getResumeIndex } from "./utils/getResumeIndex";
import { lastSessionSets } from "./utils/lastTime";
import {
  buildCompleteSetPatch,
  countSets,
  getActiveSetIndex,
  isExerciseComplete,
  nextSetDefaults,
  resolveSetPlaceholders,
  type SetDraft,
} from "./utils/workoutSets";

const GIF_SIZE = 180;

const makeStyles = (c: ThemeColors) => ({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    marginTop: Spacing.two,
    marginBottom: Spacing.tight,
  },
  headerTitles: {
    flex: 1,
    alignItems: "center" as const,
  },
  centerText: {
    textAlign: "center" as const,
  },
  body: {
    flex: 1,
    gap: Spacing.tight,
    paddingTop: Spacing.tight,
  },
  scrollContent: {
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  gifCard: {
    alignItems: "center" as const,
    paddingVertical: Spacing.three,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  gif: {
    width: GIF_SIZE,
    aspectRatio: 1,
    borderRadius: Radius.md,
  },
  gifFallback: {
    width: GIF_SIZE,
    aspectRatio: 1,
    borderRadius: Radius.md,
    backgroundColor: c.surfaceInput,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  exerciseHeading: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: Spacing.two,
  },
  exerciseTitles: {
    flex: 1,
    gap: Spacing.one,
  },
  skeletonTabs: {
    flexDirection: "row" as const,
    gap: Spacing.two,
  },
  skeletonTab: {
    width: 88,
    height: 40,
  },
  skeletonGif: {
    height: GIF_SIZE + Spacing.three * 2,
    borderRadius: Radius.lg,
  },
  skeletonTitle: {
    width: "60%" as const,
    height: 36,
  },
  skeletonCard: {
    height: 220,
    borderRadius: Radius.lg,
  },
});

const WorkoutScreen = () => {
  const { id: workoutId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, language } = useT();
  const toast = useToast();
  const dialog = useDialog();
  const reduceMotion = useReducedMotion();

  const { data: activeWorkout } = useActiveWorkout();
  const { data: routines } = useRoutines(language);
  // "Last time" comes from the Progress cache; while it loads or if it fails, rows show "—".
  const { data: progressSessions } = useProgressSessions(language);
  const {
    data: exerciseData,
    isLoading,
    isError,
    refetch,
  } = useWorkoutExercises(workoutId, language);

  // Changes are shown at once and, offline, wait on the phone until there is a connection.
  const updateSet = useUpdateWorkoutSet(workoutId);
  const addSet = useAddWorkoutSet(workoutId);
  const deleteSet = useDeleteWorkoutSet(workoutId);
  const restoreSet = useRestoreWorkoutSet(workoutId);
  // Waits behind this workout's changes not yet saved.
  const finishWorkout = useFinishWorkout(workoutId);
  const discardWorkout = useDiscardWorkout();
  const addExercise = useAddWorkoutExercise(workoutId);
  const swapExercise = useSwapWorkoutExercise(workoutId);
  // A refused change was put back and the workout is read again; say so, even for
  // a change sent after a restart that no screen started.
  const sync = useWorkoutSync(workoutId, () =>
    toast.show(t("workout.toast.syncRefused"), { tone: "error" })
  );

  // The exercise picker: closed, adding to this workout, or choosing a swap for one of its rows.
  const [picker, setPicker] = useState<
    { mode: "add" } | { mode: "swap"; workoutExerciseId: string } | null
  >(null);
  // An exercise just added, to show once it is in the list.
  const [pendingSelectId, setPendingSelectId] = useState<string | null>(null);

  const exercises = useMemo(() => exerciseData ?? [], [exerciseData]);
  // null until the data arrives, so the workout opens where it was left off.
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const setDraftsRef = useRef<Record<string, Required<SetDraft>>>({});
  // The rest lives above the navigator: it keeps counting, and its alert stays, after leaving.
  const restTimer = useRestTimer({ workoutId, notificationColor: theme.accentText });

  if (selectedIndex === null && exerciseData) {
    setSelectedIndex(getResumeIndex(exerciseData));
  }

  if (pendingSelectId && exerciseData) {
    const added = exerciseData.findIndex((item) => item.id === pendingSelectId);
    if (added !== -1) {
      setPendingSelectId(null);
      setSelectedIndex(added);
    }
  }

  // What this workout already has can't be added again or swapped in.
  const workoutExerciseIds = useMemo(
    () => new Set(exercises.map((item) => item.gymbro_exercise_id)),
    [exercises]
  );

  const routine = routines?.find(
    (r) => r.id === (activeWorkout?.id === workoutId ? activeWorkout.routine_id : null)
  );
  const color = useRoutineColor(routine?.color ?? RoutineColors.routineOne);
  const title = routine?.name ?? t("workout.title");

  const { done, total } = useMemo(() => countSets(exercises), [exercises]);

  const index = Math.min(selectedIndex ?? 0, Math.max(exercises.length - 1, 0));
  const exercise: WorkoutExercise | undefined = exercises[index];
  const isLastExercise = index >= exercises.length - 1;
  const activeSetIndex = exercise ? getActiveSetIndex(exercise) : -1;
  const activeSet = activeSetIndex >= 0 && exercise ? exercise.sets[activeSetIndex] : null;
  const activeSetNumber = activeSetIndex >= 0 ? activeSetIndex + 1 : null;
  const remainingInExercise = exercise
    ? exercise.sets.filter((set) => !set.completed).length
    : 0;
  const isLastSetOfExercise = remainingInExercise === 1;
  const lastSets = useMemo(
    () =>
      exercise && progressSessions
        ? lastSessionSets(progressSessions, exercise.gymbro_exercise_id)
        : null,
    [exercise, progressSessions]
  );

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [index]);

  // Warm the cache so "Next" shows the following GIF without a loading flash.
  const nextGif = exercises[index + 1]?.gif_url;
  useEffect(() => {
    if (nextGif) Image.prefetch(nextGif);
  }, [nextGif]);

  const showSaveError = () =>
    toast.show(t("workout.toast.saveError"), { tone: "error" });

  // Leaving keeps the rest running (it shows in the active-workout banner).
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  };

  // Changing exercise never cuts the rest: it keeps running (or ready) until it is used.
  const handleSelectExercise = (nextIndex: number) => {
    setSelectedIndex(nextIndex);
  };

  // The set to do after `setId` (of the exercise at `at`): the next pending set of that
  // exercise, else the first pending set of a following exercise, else of an earlier one.
  // null when the workout has nothing left to do.
  const restNextAfter = (at: number, setId: string): RestNextSet | null => {
    const order = exercises.map((_, i) => (at + i) % exercises.length);
    for (const i of order) {
      const item = exercises[i];
      const next = item.sets.findIndex((set) => set.id !== setId && !set.completed);
      if (next >= 0) return { exercise: capitalize(item.name), setNumber: next + 1 };
    }
    return null;
  };

  const handleUpdateSet = (setId: string, patch: WorkoutSetPatch) => {
    if (patch.completed === undefined && "weight" in patch && "reps" in patch) {
      delete setDraftsRef.current[setId];
    }
    // One tap per set: checking a set in its row starts (or restarts) the rest, naming the
    // next set, and stays on this exercise. Unchecking starts and cancels nothing.
    const checked = exercise?.sets.find((set) => set.id === setId);
    if (patch.completed === true && checked && !checked.completed) {
      const next = restNextAfter(index, setId);
      // The workout's last set: no rest after it.
      if (next) restTimer.start(undefined, next);
      else restTimer.reset();
    }
    updateSet.mutate({ setId, patch }, { onError: showSaveError });
  };

  const handleAddSet = () => {
    if (!exercise) return;
    addSet.mutate(
      { workoutExerciseId: exercise.id, ...nextSetDefaults(exercise) },
      { onError: showSaveError }
    );
  };

  // Any set can go; the others keep their positions, and so their planned reps.
  // The set is deleted for real, so "Undo" saves it again. Only the latest delete
  // can be undone: the next toast replaces this one.
  const handleRemoveSet = (setId: string) => {
    if (!exercise || exercise.sets.length <= 1) return;
    const at = exercise.sets.findIndex((set) => set.id === setId);
    if (at === -1) return;
    const removed = exercise.sets[at];
    const workoutExerciseId = exercise.id;
    // The number the set had on screen, which is its place in the list.
    const number = at + 1;

    // The row leaves at once, so the tap does not wait for the network.
    tapLight();
    deleteSet.mutate(removed.id, {
      // Offered once the delete is saved, so undoing cannot race with it.
      onSuccess: () => {
        toast.show(t("workout.toast.setRemoved", { n: number }), {
          action: {
            label: t("workout.toast.undo"),
            onPress: () => {
              restoreSet
                .mutateAsync({ workoutExerciseId, set: removed })
                .catch(() => toast.show(t("workout.toast.undoError"), { tone: "error" }));
            },
          },
        });
      },
      onError: showSaveError,
    });
  };

  // Only this workout changes; the routine stays the same. A failure is also shown in
  // the picker's row, which stays open so it can be tried again.
  const handleAddExercise = async (gymbroExerciseId: string) => {
    // Offline it is added once the connection returns; the picker closes meanwhile.
    if (!sync.isOnline) {
      addExercise.mutate(gymbroExerciseId, {
        onSuccess: (id) => setPendingSelectId(id),
        onError: () => toast.show(t("workout.toast.addExerciseError"), { tone: "error" }),
      });
      toast.show(t("workout.toast.addExerciseQueued"));
      return;
    }
    try {
      const id = await addExercise.mutateAsync(gymbroExerciseId);
      setPendingSelectId(id);
      toast.show(t("workout.toast.exerciseAdded"));
    } catch (error) {
      toast.show(t("workout.toast.addExerciseError"), { tone: "error" });
      throw error;
    }
  };

  // Same row, another exercise: its sets, what was logged and the planned reps stay.
  const handlePickSwap = (gymbroExerciseId: string) => {
    if (picker?.mode !== "swap") return;
    swapExercise.mutate(
      { workoutExerciseId: picker.workoutExerciseId, gymbroExerciseId },
      {
        onSuccess: () => toast.show(t("workout.toast.exerciseSwapped")),
        onError: () =>
          toast.show(t("workout.toast.swapExerciseError"), { tone: "error" }),
      }
    );
    if (!sync.isOnline) toast.show(t("workout.toast.swapExerciseQueued"));
  };

  const finish = () => {
    restTimer.reset();
    finishWorkout.mutate(workoutId, {
      // The summary takes the workout's place, so going back cannot reopen it.
      onSuccess: () => {
        success();
        router.replace({ pathname: "/workout-summary/[id]", params: { id: workoutId } });
      },
      onError: showSaveError,
    });
  };

  const handleFinish = (completingCount = 0) => {
    // The summary needs the database; what was logged stays on the phone meanwhile.
    if (!sync.isOnline) {
      toast.show(t("workout.finishOffline"));
      return;
    }
    const pending = Math.max(0, total - done - completingCount);
    if (pending === 0) {
      finish();
      return;
    }
    dialog.show({
      title: t("workout.finishTitle"),
      message: t("workout.finishPending", { count: pending }),
      actions: [
        { label: t("workout.keepTraining"), variant: "cancel" },
        { label: t("workout.finishAnyway"), onPress: finish },
      ],
    });
  };

  const confirmDiscard = () =>
    dialog.show({
      title: t("workout.discardTitle"),
      message: t("workout.discardMessage"),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("workout.discard"),
          variant: "destructive",
          onPress: () => {
            // Offline the delete would wait unseen while the workout stays open.
            if (!sync.isOnline) {
              toast.show(t("workout.discardOffline"));
              return;
            }
            discardWorkout.mutate(workoutId, {
              onSuccess: () => {
                restTimer.reset();
                toast.show(t("workout.toast.discarded"));
                leave();
              },
              onError: showSaveError,
            });
          },
        },
      ],
    });

  const handleClose = () =>
    dialog.show({
      title: t("workout.leaveTitle"),
      message: t("workout.leaveMessage"),
      actions: [
        { label: t("workout.keepForLater"), onPress: leave },
        {
          label: t("workout.discard"),
          variant: "destructive",
          onPress: confirmDiscard,
        },
        { label: t("common.cancel"), variant: "cancel" },
      ],
    });

  // One tap per set: even while resting (or once the rest ended) the button completes the
  // active set, which restarts the rest with the full time.
  const handlePrimaryAction = () => {
    if (activeSet && exercise) {
      Keyboard.dismiss();
      const placeholder = resolveSetPlaceholders(exercise.sets)[activeSetIndex]?.min ?? null;
      const patch = buildCompleteSetPatch(
        activeSet,
        placeholder,
        setDraftsRef.current[activeSet.id]
      );
      delete setDraftsRef.current[activeSet.id];
      updateSet.mutate({ setId: activeSet.id, patch }, { onError: showSaveError });
      tapLight();

      if (!isLastSetOfExercise) {
        // The set after this one, for the rest notifications ("Siguiente: … · serie 3").
        const nextSetIndex = exercise.sets.findIndex(
          (set, i) => i !== activeSetIndex && !set.completed
        );
        restTimer.start(
          undefined,
          nextSetIndex >= 0
            ? { exercise: capitalize(exercise.name), setNumber: nextSetIndex + 1 }
            : null
        );
      } else if (!isLastExercise) {
        // The rest also runs between exercises; its alert names the next one's first set to do.
        const nextExercise = exercises[index + 1];
        const nextSetIndex = nextExercise.sets.findIndex((set) => !set.completed);
        restTimer.start(
          undefined,
          nextSetIndex >= 0
            ? { exercise: capitalize(nextExercise.name), setNumber: nextSetIndex + 1 }
            : null
        );
        setSelectedIndex(index + 1);
      } else {
        handleFinish(1);
      }
      return;
    }

    if (isLastExercise) {
      handleFinish();
    } else {
      setSelectedIndex(index + 1);
    }
  };

  const primaryLabel =
    activeSet && !isLastSetOfExercise
      ? `${t("workout.nextSet", { n: activeSetIndex + 1, total: exercise.sets.length })}  →`
      : !isLastExercise
        ? `${t("workout.nextExercise")}  →`
        : t("workout.finish");

  const renderBody = () => {
    if (isLoading) {
      return (
        <View style={styles.body}>
          <View style={styles.skeletonTabs}>
            <Skeleton variant="pill" style={styles.skeletonTab} />
            <Skeleton variant="pill" style={styles.skeletonTab} />
            <Skeleton variant="pill" style={styles.skeletonTab} />
          </View>
          <Skeleton variant="card" style={styles.skeletonGif} />
          <Skeleton style={styles.skeletonTitle} />
          <Skeleton variant="card" style={styles.skeletonCard} />
        </View>
      );
    }

    if (isError) {
      return (
        <EmptyState
          alert
          icon="alert-circle-outline"
          title={t("workout.loadError")}
          actionLabel={t("common.retry")}
          onAction={() => refetch()}
        />
      );
    }

    if (!exercise) {
      return <EmptyState icon="dumbbell" title={t("workout.empty")} />;
    }

    const gifSource = exercise.gif_url ?? exercise.image;

    return (
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ExerciseTabs
          exercises={exercises.map((item) => ({
            name: item.name,
            complete: isExerciseComplete(item),
          }))}
          selectedIndex={index}
          onSelect={handleSelectExercise}
          color={color}
        />

        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.gifCard}>
            {gifSource ? (
              <CustomImage
                source={{ uri: gifSource }}
                recyclingKey={exercise.id}
                style={styles.gif}
                contentFit="contain"
                autoplay={!reduceMotion}
                accessibilityLabel={t("workout.gifA11y", { name: exercise.name })}
              />
            ) : (
              <View style={styles.gifFallback}>
                <MaterialCommunityIcons
                  name="dumbbell"
                  size={48}
                  color={theme.textTertiary}
                />
              </View>
            )}
          </View>

          <View style={styles.exerciseHeading}>
            <View style={styles.exerciseTitles}>
              <ThemedText type="overline" tone="secondary" tabular>
                {t("workout.exerciseCounter", {
                  n: index + 1,
                  total: exercises.length,
                })}
              </ThemedText>
              <ThemedText type="display" numberOfLines={2} accessibilityRole="header">
                {capitalize(exercise.name)}
              </ThemedText>
              <ThemedText type="label" tone="secondary">
                {[exercise.muscle_group, exercise.equipment]
                  .filter(Boolean)
                  .map((part) => capitalize(part as string))
                  .join(" · ")}
              </ThemedText>
            </View>
            <IconButton
              icon="swap-horizontal"
              onPress={() => setPicker({ mode: "swap", workoutExerciseId: exercise.id })}
              accessibilityLabel={t("workout.exercises.swapA11y", {
                name: capitalize(exercise.name),
              })}
            />
          </View>

          <SetsTable
            exercise={exercise}
            lastSets={lastSets}
            activeSetIndex={activeSetIndex}
            draftsRef={setDraftsRef}
            onUpdateSet={handleUpdateSet}
            onAddSet={handleAddSet}
            onRemoveSet={handleRemoveSet}
          />

          <Button
            label={t("workout.exercises.add")}
            variant="outline"
            dashed
            leftIcon="plus"
            onPress={() => setPicker({ mode: "add" })}
          />
        </ScrollView>

        {restTimer.status !== "idle" && (
          <RestTimerCard
            status={restTimer.status}
            remainingSeconds={restTimer.remainingSeconds}
            totalSeconds={restTimer.totalSeconds}
            formatted={restTimer.formatted}
            nextSetNumber={activeSetNumber}
            color={color}
            onAdjust={restTimer.adjust}
            onSkip={restTimer.skip}
          />
        )}

        <Button
          label={primaryLabel}
          color={color}
          onPress={handlePrimaryAction}
          loading={isLastExercise && finishWorkout.isPending}
          disabled={finishWorkout.isPending}
        />
      </KeyboardAvoidingView>
    );
  };

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton
          icon="close"
          onPress={handleClose}
          accessibilityLabel={t("workout.close")}
        />

        <View style={styles.headerTitles}>
          <ThemedText type="title" numberOfLines={1} style={styles.centerText}>
            {title}
          </ThemedText>
          <ThemedText type="caption" tone="secondary" tabular>
            {t("workout.setsDone", { done, total })}
          </ThemedText>
        </View>

        {/* Secondary on purpose: the bottom button is the screen's one primary action. */}
        <Button
          label={t("workout.finish")}
          variant="outline"
          size="sm"
          fullWidth={false}
          onPress={() => handleFinish()}
          loading={finishWorkout.isPending}
          disabled={total === 0}
        />
      </View>

      <ProgressBar done={done} total={total} color={color} />
      <SyncStatus
        isOnline={sync.isOnline}
        pending={sync.pending}
        uploading={sync.uploading}
        stuck={sync.stuck}
      />

      {renderBody()}

      {picker && (
        <ExercisePickerSheet
          title={t(
            picker.mode === "swap" ? "workout.exercises.swapTitle" : "workout.exercises.addTitle"
          )}
          addedIds={workoutExerciseIds}
          onClose={() => setPicker(null)}
          onAdd={handleAddExercise}
          closeOnAdd
          addLabel={t("workout.exercises.addToWorkout")}
          onPick={picker.mode === "swap" ? handlePickSwap : undefined}
        />
      )}
    </ScreenContainer>
  );
};

export default WorkoutScreen;
