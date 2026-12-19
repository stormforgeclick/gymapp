import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SheetFlatList, SheetTextInput } from "@/components/ui/sheet-inputs";
import { View } from "react-native";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { ThemedText } from "@/components/themed-text";
import SearchInput from "@/components/ui/SearchInput";
import {
  renderTypingSafeSheetBackdrop,
  useScrollingTapGuard,
  useSheetStyles,
} from "@/components/ui/sheet";
import { Spacing, type ThemeColors } from "@/constants/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useExercises, useExercisesFilters } from "@/hooks/api/exercises";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import ExercisesList from "@/views/Exercises/Components/ExercisesList";
import Filter from "@/views/Exercises/Components/Filter";
import { useRowMutationState } from "../hooks/useRowMutationState";
import ExercisePeek from "./ExercisePeek";
import PickerExerciseRow, { type PickerExercise } from "./PickerExerciseRow";

/** Set once the user has held an exercise to preview it, so the hint stops showing. */
const PEEK_HINT_KEY = "gymbro.hints.exercisePeek";

export interface ExercisePickerSheetProps {
  title: string;
  /** Exercises already there (a routine's or a workout's): dimmed, and they can't be chosen. */
  addedIds: ReadonlySet<string>;
  onClose: () => void;
  /** Add mode: adds the tapped exercise. A rejection shows an error in its row. */
  onAdd?: (gymbroExerciseId: string) => Promise<void>;
  /** Add mode: close once an exercise is added, instead of staying open for more. */
  closeOnAdd?: boolean;
  /** The label of the add action in an exercise's details. */
  addLabel?: string;
  /**
   * Swap mode: the tapped exercise is handed over here and the sheet closes,
   * instead of being added. The exercises already there still can't be chosen.
   */
  onPick?: (gymbroExerciseId: string) => void;
}

const makeStyles = (c: ThemeColors) => ({
  header: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.tight,
    gap: Spacing.tight,
    // Sticky header: must match the sheet background or rows show through.
    backgroundColor: c.surfaceElevated,
  },
});

/**
 * The exercise catalog in a sheet, to add exercises somewhere (a routine, a
 * workout) or to choose one to swap in. What is already there and what adding
 * does come from the screen that opens it.
 */
const ExercisePickerSheet = ({
  title,
  addedIds,
  onClose,
  onAdd,
  closeOnAdd = false,
  addLabel,
  onPick,
}: ExercisePickerSheetProps) => {
  const ref = useRef<BottomSheetModal>(null);
  const { bottom } = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  const sheet = useSheetStyles();
  const { t, language } = useT();
  const { scrollHandlers, shouldIgnoreTap } = useScrollingTapGuard();

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [adding, setAdding] = useState<Set<string>>(new Set());
  // The exercise being held down, and the one whose details are open in its row.
  const [peek, setPeek] = useState<PickerExercise | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Starts hidden so the hint doesn't flash before the saved choice is read.
  const [hintSeen, setHintSeen] = useState(true);

  const swapping = !!onPick;
  // Read through refs so the rows' tap handler keeps its identity (see below).
  const onPickRef = useRef(onPick);
  const onAddRef = useRef(onAdd);
  const closeOnAddRef = useRef(closeOnAdd);
  useEffect(() => {
    onPickRef.current = onPick;
    onAddRef.current = onAdd;
    closeOnAddRef.current = closeOnAdd;
  }, [onPick, onAdd, closeOnAdd]);

  const { data: filters } = useExercisesFilters(language);
  const categories = filters?.categories ?? [];

  // Keep the last results on screen while a search or filter loads: emptying the list
  // into skeletons on every key made it (and the sheet's content) jump in height.
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isError,
    isPlaceholderData,
    refetch,
  } = useExercises({ category: categoryId }, search, language, { keepPreviousResults: true });
  const errors = useRowMutationState<string>();
  const { clearError, fail } = errors;

  const exercises = useMemo(
    () => (data?.pages.flat() ?? []) as PickerExercise[],
    [data]
  );
  // A failed first load must stop showing skeletons so the error state can appear.
  const isLoading = !data && !isError && !isFetchingNextPage;

  useEffect(() => {
    ref.current?.present();
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(PEEK_HINT_KEY)
      .then((value) => setHintSeen(value === "1"))
      // Best effort: if it can't be read, the hint stays hidden.
      .catch(() => {});
  }, []);

  // The functions below go to every row of a list that can hold hundreds, and a row only
  // skips drawing when they keep their identity: they use functional updates and nothing
  // that changes (the rows decide for themselves whether an exercise is already added).
  const startPeek = useCallback((exercise: PickerExercise) => {
    // Warm the GIF while the card appears.
    if (exercise.gif_url) Image.prefetch(exercise.gif_url);
    setPeek(exercise);
    // Saved now, hidden next time: hiding it here would shift the rows under the finger.
    // Best effort: at worst the hint shows once more.
    AsyncStorage.setItem(PEEK_HINT_KEY, "1").catch(() => {});
  }, []);

  const endPeek = useCallback(() => setPeek(null), []);

  const toggleExpanded = useCallback(
    (exerciseId: string) =>
      setExpandedId((current) => (current === exerciseId ? null : exerciseId)),
    []
  );

  const handleTap = useCallback(
    async (gymbroExerciseId: string) => {
      // The finger that stops a fling also taps the row under it on Android: not a choice.
      if (shouldIgnoreTap()) return;

      const pick = onPickRef.current;
      if (pick) {
        pick(gymbroExerciseId);
        ref.current?.dismiss();
        return;
      }

      const add = onAddRef.current;
      if (!add) return;

      setAdding((prev) => new Set(prev).add(gymbroExerciseId));
      clearError(gymbroExerciseId);

      let added = false;
      try {
        await add(gymbroExerciseId);
        added = true;
      } catch {
        fail(gymbroExerciseId, t("routineDetails.picker.addError"));
      } finally {
        setAdding((prev) => {
          const next = new Set(prev);
          next.delete(gymbroExerciseId);
          return next;
        });
      }
      if (added && closeOnAddRef.current) ref.current?.dismiss();
    },
    [clearError, fail, shouldIgnoreTap, t]
  );

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={["90%"]}
      enableDynamicSizing={false}
      // Dragging the list must only scroll it: with content panning on, flinging
      // back to the top hands the gesture to the sheet and pan-down-to-close
      // (on by default in modals) dismisses it. The handle still closes it.
      enableContentPanningGesture={false}
      onDismiss={onClose}
      backgroundStyle={sheet.background}
      handleIndicatorStyle={sheet.handleIndicator}
      // While typing, the strip of backdrop left above the risen sheet doesn't close it.
      backdropComponent={renderTypingSafeSheetBackdrop}
      // The app resizes for the keyboard (Expo's default `softwareKeyboardLayoutMode`); the
      // sheet must be told, or it pans on top of the resize. Hiding the keyboard brings the
      // sheet back to its snap point.
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <ExercisesList
        exercises={exercises}
        isLoading={isLoading}
        // The previous results only stand in: their next page is not this search's.
        hasNextPage={!!hasNextPage && !isPlaceholderData}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        isError={isError && !data}
        onRetry={() => refetch()}
        ListComponent={SheetFlatList}
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: bottom + Spacing.three }}
        scrollHandlers={scrollHandlers}
        ListHeaderComponent={
          <View style={styles.header}>
            <ThemedText type="headline" accessibilityRole="header">
              {title}
            </ThemedText>
            <SearchInput
              value={search}
              onChangeText={setSearch}
              placeholder={t("routineDetails.picker.searchPlaceholder")}
              TextInputComponent={SheetTextInput}
            />
            {categories.length > 0 && (
              <Filter
                items={categories}
                selectedId={categoryId}
                onSelect={setCategoryId}
                allLabel={t("common.all")}
              />
            )}
            {!hintSeen && (
              <ThemedText type="caption" tone="secondary">
                {t("routineDetails.picker.peekHint")}
              </ThemedText>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <PickerExerciseRow
            item={item}
            isAdded={addedIds.has(item.id)}
            isInFlight={adding.has(item.id)}
            rowError={errors.errorFor(item.id)}
            expanded={expandedId === item.id}
            swapping={swapping}
            addLabel={addLabel}
            onTap={handleTap}
            onPeekStart={startPeek}
            onPeekEnd={endPeek}
            onToggleExpanded={toggleExpanded}
          />
        )}
      />

      {peek && <ExercisePeek exercise={peek} />}
    </BottomSheetModal>
  );
};

export default ExercisePickerSheet;
