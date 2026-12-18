import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import IconButton from "@/components/ui/IconButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import { IconSize, Opacity, RoutineColors, Spacing } from "@/constants/theme";
import { useRoutineAuthor } from "@/hooks/api/gymbros";
import {
  useReorderRoutineExercises,
  useReplaceRoutineExerciseSets,
  useRoutineExercises,
  useSwapRoutineExercise,
} from "@/hooks/api/routineExercises";
import { withHiddenIds } from "@/hooks/api/routineExercises/cache";
import {
  deleteRoutineExercise,
  type RoutineExercise,
  type SetInput,
} from "@/hooks/api/routineExercises/queries";
import { useRoutines } from "@/hooks/api/routines";
import { useRoutineColor, useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useStartRoutineWorkout } from "@/hooks/useStartRoutineWorkout";
import { useT } from "@/i18n";
import { moveItem } from "@/lib/array";
import { displayName } from "@/lib/profile";
import { useToast } from "@/providers/ToastProvider";
import AddRoutineComponent from "@/views/Routines/Components/AddRoutine";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Animated, { useAnimatedRef } from "react-native-reanimated";
import Sortable, {
  type SortableGridDragEndParams,
} from "react-native-sortables";
import { ThemedText } from "@/components/themed-text";
import AddExercisesSheet from "./components/AddExercisesSheet";
import CopyUpdateBanner from "./components/CopyUpdateBanner";
import RoutineExerciseDetailComponent from "./components/routineExerciseDetail";
import { useRowMutationState } from "./hooks/useRowMutationState";

const makeStyles = () => ({
  list: {
    flex: 1,
  },
  exercisesContainer: {
    gap: Spacing.tight,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  centered: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  startButton: {
    marginTop: Spacing.two,
  },
  reorderHint: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    paddingBottom: Spacing.one,
  },
  reorderHintText: {
    flex: 1,
  },
  author: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
    alignSelf: "flex-start" as const,
  },
});

const AUTHOR_AVATAR_SIZE = 24;

/** Set once the user has reordered an exercise, so the hint stops showing. */
const REORDER_HINT_KEY = "gymbro.hints.reorderExercises";

/** Milliseconds a finger rests on the handle before the card lifts. */
const DRAG_ACTIVATION_DELAY = 100;

const getExerciseKey = (exercise: RoutineExercise) => exercise.id;

const RoutineDetail = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { t, language } = useT();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data: routines } = useRoutines(language);
  // Set only on a copy whose source routine is still visible to the user.
  const { data: author } = useRoutineAuthor(id ?? "");
  const authorName = author
    ? author.user_name
      ? `@${author.user_name}`
      : (displayName(author) ?? t("profile.noName"))
    : null;
  const routine = routines?.find((r) => r.id === id);
  const routineColor = useRoutineColor(
    routine?.color ?? RoutineColors.routineOne
  );

  const {
    data: allExercises,
    isLoading,
    isError,
    refetch,
  } = useRoutineExercises(id ?? "", language);

  const replaceMut = useReplaceRoutineExerciseSets(id ?? "");
  const reorderMut = useReorderRoutineExercises(id ?? "", language);
  const swapMut = useSwapRoutineExercise(id ?? "");

  const save = useRowMutationState<string>();

  const [showPicker, setShowPicker] = useState(false);
  // The routine exercise being swapped; while set, the picker chooses its replacement.
  const [swapTargetId, setSwapTargetId] = useState<string | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  // The cards whose sets are open for editing.
  const [editingIds, setEditingIds] = useState<ReadonlySet<string>>(new Set());
  // Bumped to rebuild the sortable list from the saved order when a save fails.
  const [gridKey, setGridKey] = useState(0);
  // Deleted exercises whose undo toast is still up, or whose delete went through and
  // the refetched list no longer has them. They are hidden from the list.
  const [pendingDeleteIds, setPendingDeleteIds] = useState<ReadonlySet<string>>(new Set());
  // Starts hidden so the hint doesn't flash before the saved choice is read.
  const [hintSeen, setHintSeen] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(REORDER_HINT_KEY)
      .then((value) => setHintSeen(value === "1"))
      // Best effort: if it can't be read, the hint stays hidden.
      .catch(() => {});
  }, []);

  const { start, isStarting, activeRoutineId } = useStartRoutineWorkout();

  // Kept stable between renders: the sortable list relays out when its data changes.
  const exercises = useMemo(
    () => allExercises?.filter((exercise) => !pendingDeleteIds.has(exercise.id)),
    [allExercises, pendingDeleteIds]
  );

  const isResuming = activeRoutineId === id;
  // The loaded exercises are the freshest count; the list's count covers the gap.
  const exerciseCount = exercises?.length ?? routine?.quantity ?? 0;
  const canStart = !isLoading && !isError && !!routine;

  // An empty routine isn't hidden from here: starting it explains why it can't
  // and offers to open the exercise picker.
  const handleStartWorkout = () => {
    if (!routine) return;
    start(
      { id: routine.id, name: routine.name, quantity: exerciseCount },
      () => setShowPicker(true)
    );
  };

  const setEditing = (routineExerciseId: string, editing: boolean) =>
    setEditingIds((prev) => {
      const next = new Set(prev);
      if (editing) next.add(routineExerciseId);
      else next.delete(routineExerciseId);
      return next;
    });

  // Dragging only starts when nothing else is going on: a card being edited
  // has text fields that fight the drag gesture, and a save or a swap in
  // flight would change the list under the finger. One new order is saved at a
  // time so the cache and the database can't end up disagreeing.
  const canDrag =
    (exercises?.length ?? 0) >= 2 &&
    !exercises?.some((exercise) => editingIds.has(exercise.id)) &&
    !replaceMut.isPending &&
    !reorderMut.isPending &&
    !swapMut.isPending;

  // The optimistic update in the mutation reorders the cache, which is what the
  // list reads, so the new order shows as soon as it is saved here. The order
  // saved has every exercise of the routine, so the hidden ones keep their place.
  const saveOrder = (visibleIds: string[]) =>
    reorderMut.mutate(
      withHiddenIds(
        visibleIds,
        (allExercises ?? []).map((exercise) => exercise.id),
        pendingDeleteIds
      ),
      {
        onError: () => {
          // The cache is already back to the saved order; rebuild the list from it.
          setGridKey((key) => key + 1);
          toast.show(t("routineDetails.reorder.saveError"), { tone: "error" });
        },
      }
    );

  const handleDragEnd = ({
    data,
    fromIndex,
    toIndex,
  }: SortableGridDragEndParams<RoutineExercise>) => {
    if (fromIndex === toIndex) return;
    saveOrder(data.map((exercise) => exercise.id));

    if (!hintSeen) {
      setHintSeen(true);
      // Best effort: at worst the hint shows once more.
      AsyncStorage.setItem(REORDER_HINT_KEY, "1").catch(() => {});
    }
  };

  // The screen reader's "move up/down" on a card.
  const moveExercise = (from: number, to: number) => {
    if (!exercises || from === to) return;
    if (from < 0 || to < 0 || from >= exercises.length || to >= exercises.length) {
      return;
    }
    saveOrder(moveItem(exercises, from, to).map((exercise) => exercise.id));
  };

  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  // The sets save on their own as they are edited, so one exercise can ask for a
  // second save while the first is on its way. Only one runs at a time per exercise;
  // the newest sets wait and replace any older ones still waiting.
  const savesInFlight = useRef(new Set<string>());
  const queuedSaves = useRef(new Map<string, SetInput[]>());

  const saveSets = (routineExerciseId: string, sets: SetInput[]) => {
    if (savesInFlight.current.has(routineExerciseId)) {
      queuedSaves.current.set(routineExerciseId, sets);
      return;
    }
    savesInFlight.current.add(routineExerciseId);
    // Clearing the last error first lets the editor see a repeated failure as a new
    // one, so it retries the same values on the next edit.
    save.clearError(routineExerciseId);
    save.begin(routineExerciseId);
    // `mutateAsync` rather than per-call callbacks: the cards share this mutation,
    // and TanStack only runs the callbacks of its latest `mutate` call.
    replaceMut
      .mutateAsync({ routineExerciseId, sets })
      .then(() => save.succeed(routineExerciseId))
      .catch((err: Error) => {
        save.fail(routineExerciseId, err.message);
        toast.show(t("routineDetails.toast.setsSaveError"), { tone: "error" });
      })
      .finally(() => {
        savesInFlight.current.delete(routineExerciseId);
        const queued = queuedSaves.current.get(routineExerciseId);
        if (queued) {
          queuedSaves.current.delete(routineExerciseId);
          saveSets(routineExerciseId, queued);
        }
      });
  };

  const handleSave = (routineExerciseId: string) => (sets: SetInput[]) =>
    saveSets(routineExerciseId, sets);

  const setPendingDelete = (routineExerciseId: string, pending: boolean) =>
    setPendingDeleteIds((prev) => {
      const next = new Set(prev);
      if (pending) next.add(routineExerciseId);
      else next.delete(routineExerciseId);
      return next;
    });

  // Runs once the undo toast goes away, possibly after this screen is gone (the toast
  // lives in a global provider), so it calls the query and the cache directly instead
  // of a mutation of this screen. On success the id stays hidden: the refetched list
  // no longer has it.
  const commitDelete = (routineExerciseId: string) =>
    deleteRoutineExercise(routineExerciseId)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ["routineExercises", id ?? ""] });
        queryClient.invalidateQueries({ queryKey: ["routines"] });
      })
      .catch(() => {
        setPendingDelete(routineExerciseId, false);
        toast.show(t("routineDetails.toast.deleteError"), { tone: "error" });
      });

  // Hidden right away; deleted on the server only once the toast goes away without
  // "Undo": its own time is over, or it is closed. Another toast never shortens it:
  // the toast waits underneath, its time paused, and comes back with its "Undo".
  const handleDelete = (routineExerciseId: string) => () => {
    setPendingDelete(routineExerciseId, true);
    setEditing(routineExerciseId, false);
    toast.show(t("routineDetails.toast.exerciseRemoved"), {
      action: {
        label: t("common.undo"),
        onPress: () => setPendingDelete(routineExerciseId, false),
      },
      onDismiss: () => void commitDelete(routineExerciseId),
    });
  };

  const handleSwap = (routineExerciseId: string) => () => {
    setSwapTargetId(routineExerciseId);
    setShowPicker(true);
  };

  // Same row, another exercise: its position and sets stay. The card stays as it was.
  const handlePick = (gymbroExerciseId: string) => {
    if (!swapTargetId) return;
    swapMut
      .mutateAsync({ routineExerciseId: swapTargetId, gymbroExerciseId })
      .then(() => toast.show(t("routineDetails.toast.exerciseSwapped")))
      .catch(() =>
        toast.show(t("routineDetails.toast.swapError"), { tone: "error" })
      );
  };

  const closePicker = () => {
    setShowPicker(false);
    setSwapTargetId(null);
  };

  return (
    <ScreenContainer edges={["top", "bottom"]} testID="screen-routine-details">
      <ScreenHeader
        title={routine?.name ?? ""}
        size="headline"
        titleLines={1}
        onBack={() => router.back()}
        right={
          <IconButton
            icon="pencil"
            testID="edit-routine-button"
            variant="filled"
            color={routineColor}
            onPress={() => setShowEdit(true)}
            accessibilityLabel={t("routineDetails.editRoutine")}
          />
        }
      />

      {isLoading && (
        <View style={styles.centered}>
          <ActivityIndicator color={routineColor} />
        </View>
      )}

      {isError && (
        <View style={styles.centered}>
          <EmptyState
            alert
            icon="alert-circle-outline"
            title={t("routineDetails.loadError")}
            actionLabel={t("common.retry")}
            onAction={() => refetch()}
          />
        </View>
      )}

      {!isLoading && !isError && (
        <Animated.ScrollView
          ref={scrollRef}
          style={styles.list}
          contentContainerStyle={styles.exercisesContainer}
          showsVerticalScrollIndicator={false}
        >
          {/* Only on a copy whose source changed since it was copied or updated. */}
          {id && <CopyUpdateBanner routineId={id} color={routineColor} />}

          {author && authorName && (
            <Pressable
              onPress={() =>
                router.push({ pathname: "/user/[id]", params: { id: author.id } })
              }
              accessibilityRole="button"
              accessibilityLabel={t("routineDetails.basedOn", { name: authorName })}
              accessibilityHint={t("gymbros.openProfileA11y", { name: authorName })}
              style={({ pressed }) => [styles.author, pressed && { opacity: Opacity.pressed }]}
            >
              <Avatar uri={author.avatar_url} name={authorName} size={AUTHOR_AVATAR_SIZE} />
              <ThemedText type="caption" tone="secondary" numberOfLines={1}>
                {t("routineDetails.basedOn", { name: authorName })}
              </ThemedText>
            </Pressable>
          )}

          {!!exercises?.length && (
            <>
              {exercises.length >= 2 && !hintSeen && (
                <View style={styles.reorderHint}>
                  <MaterialCommunityIcons
                    name="drag-vertical"
                    size={IconSize.md}
                    color={theme.textSecondary}
                  />
                  <ThemedText
                    type="caption"
                    tone="secondary"
                    style={styles.reorderHintText}
                  >
                    {t("routineDetails.reorder.hint")}
                  </ThemedText>
                </View>
              )}

              {/* Only the handle on each card drags (see `DragHandle`), so the rest
                  of the card can scroll the list and be tapped. A short delay keeps a
                  plain tap on the handle from lifting the card. The other cards stay
                  fully opaque so their names can be read while choosing where to drop. */}
              <Sortable.Grid
                key={gridKey}
                columns={1}
                rowGap={Spacing.tight}
                data={exercises}
                keyExtractor={getExerciseKey}
                scrollableRef={scrollRef}
                sortEnabled={canDrag}
                customHandle
                dragActivationDelay={DRAG_ACTIVATION_DELAY}
                activeItemScale={1.03}
                inactiveItemOpacity={1}
                enableActiveItemSnap={false}
                onDragEnd={handleDragEnd}
                renderItem={({ item: re, index }) => (
                  <RoutineExerciseDetailComponent
                    routineExercise={re}
                    color={routineColor}
                    isSaving={save.isActive(re.id)}
                    saveError={save.errorFor(re.id)}
                    onSave={handleSave(re.id)}
                    onDelete={handleDelete(re.id)}
                    onSwap={handleSwap(re.id)}
                    editing={editingIds.has(re.id)}
                    onEditingChange={(editing) => setEditing(re.id, editing)}
                    index={index}
                    total={exercises.length}
                    canMove={canDrag}
                    onMove={(to) => moveExercise(index, to)}
                  />
                )}
              />
            </>
          )}

          {exercises?.length === 0 && (
            <EmptyState
              icon="dumbbell"
              title={t("routineDetails.empty")}
              description={t("routineDetails.emptyHint")}
            />
          )}

          <Button
            testID="add-exercise-button"
            label={t("routineDetails.addExercise")}
            variant="outline"
            dashed
            leftIcon="plus"
            onPress={() => setShowPicker(true)}
          />
        </Animated.ScrollView>
      )}

      {canStart && (
        <Button
          label={isResuming ? t("workout.resume") : t("workout.start")}
          color={routineColor}
          onPress={handleStartWorkout}
          loading={isStarting}
          style={styles.startButton}
        />
      )}

      {showPicker && id && (
        <AddExercisesSheet
          routineId={id}
          onClose={closePicker}
          onPick={swapTargetId ? handlePick : undefined}
        />
      )}

      {showEdit && routine && (
        <AddRoutineComponent
          setShowAdd={setShowEdit}
          routineToEdit={routine}
          onDeleted={() => router.back()}
          onDuplicated={(copyId) =>
            router.push({ pathname: "/routine/[id]", params: { id: copyId } })
          }
        />
      )}
    </ScreenContainer>
  );
};

export default RoutineDetail;
