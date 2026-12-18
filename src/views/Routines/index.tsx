import ActiveWorkoutBanner from "@/components/ui/ActiveWorkoutBanner";
import EmptyState from "@/components/ui/EmptyState";
import IconButton from "@/components/ui/IconButton";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import { Spacing } from "@/constants/theme";
import type { Routine } from "@/hooks/api/routines/queries";
import { useActiveSplit, useActiveSplitRoutines } from "@/hooks/api/splits";
import { useTheme } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { useSplitEditing } from "@/providers/SplitEditingProvider";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import AddRoutineComponent from "./Components/AddRoutine";
import EditableRoutineList from "./Components/EditableRoutineList";
import RoutineComponent from "./Components/Routine";
import RoutineSkeleton from "./Components/RoutineSkeleton";
import SplitEditHeader from "./Components/SplitEditHeader";

const makeStyles = () => ({
  list: {
    flex: 1,
  },
  routinesContainer: {
    gap: Spacing.tight,
    paddingBottom: Spacing.three,
  },
  centered: {
    flex: 1,
    justifyContent: "center" as const,
  },
  switcher: {
    marginBottom: Spacing.tight,
  },
  headerActions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.one,
  },
});

const RoutinesScreen = () => {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { t, language } = useT();

  // Editing sessions (S2) finish on their own: focusing this screen publishes,
  // quietly, those idle for 30 minutes (the provider also does it when the app
  // becomes active or the connection returns; offline they wait).
  const { finishIdle } = useSplitEditing();
  useFocusEffect(
    useCallback(() => {
      finishIdle();
    }, [finishIdle])
  );

  const [showAdd, setShowAdd] = useState(false);
  // The split edit mode (S1), for the split it was entered for: switching
  // splits meanwhile leaves it for good (switching back does not resume it).
  const { activeSplit } = useActiveSplit();
  const [editingSplitId, setEditingSplitId] = useState<string | null>(null);
  const [shownSplitId, setShownSplitId] = useState(activeSplit?.id);
  if (activeSplit && activeSplit.id !== shownSplitId) {
    setShownSplitId(activeSplit.id);
    setEditingSplitId(null);
  }
  const editing = !!activeSplit && editingSplitId === activeSplit.id;
  // The routine whose edit sheet is open from its ⋯ menu.
  const [routineToEdit, setRoutineToEdit] = useState<Routine | null>(null);

  const {
    data: routines,
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useActiveSplitRoutines(language);

  const handleRoutinePress = useCallback(
    (routineId: string) => {
      router.push({ pathname: "/routine/[id]", params: { id: routineId } });
    },
    [router]
  );

  return (
    <ScreenContainer testID="screen-routines">
      <ScreenHeader
        title={t("routines.title")}
        right={
          <View style={styles.headerActions}>
            <IconButton
              icon="magnify"
              onPress={() => router.push("/exercises")}
              accessibilityLabel={t("routines.browseExercises")}
            />
            <IconButton
              icon="plus"
              variant="filled"
              testID="add-routine-button"
              onPress={() => setShowAdd(true)}
              accessibilityLabel={t("routines.create")}
            />
          </View>
        }
      />

      <View style={styles.switcher}>
        <SplitEditHeader
          editing={editing}
          onEdit={() => setEditingSplitId(activeSplit?.id ?? null)}
          onDone={() => setEditingSplitId(null)}
        />
      </View>

      <ActiveWorkoutBanner />

      {isLoading && (
        <View style={styles.routinesContainer}>
          <RoutineSkeleton />
          <RoutineSkeleton />
          <RoutineSkeleton />
        </View>
      )}

      {isError && (
        <View style={styles.centered}>
          <EmptyState
            alert
            icon="alert-circle-outline"
            title={t("routines.loadError")}
            actionLabel={t("common.retry")}
            onAction={() => refetch()}
          />
        </View>
      )}

      {!isLoading && !isError && routines?.length === 0 && (
        <View style={styles.centered}>
          <EmptyState
            icon="dumbbell"
            title={t("splits.emptyRoutines")}
            actionLabel={t("routines.createFirst")}
            actionVariant="primary"
            onAction={() => setShowAdd(true)}
          />
        </View>
      )}

      {!isLoading && !isError && routines && routines.length > 0 && editing && activeSplit && (
        <EditableRoutineList
          routines={routines}
          splitId={activeSplit.id}
          onEditRoutine={setRoutineToEdit}
        />
      )}

      {!isLoading && !isError && routines && routines.length > 0 && !editing && (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.routinesContainer}
          showsVerticalScrollIndicator={false}
          data={routines}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={theme.accentText}
              colors={[theme.accentText]}
              progressBackgroundColor={theme.surface}
            />
          }
          renderItem={({ item }) => (
            <RoutineComponent
              {...item}
              action={() => handleRoutinePress(item.id)}
            />
          )}
        />
      )}

      {showAdd && <AddRoutineComponent setShowAdd={setShowAdd} />}

      {routineToEdit && (
        <AddRoutineComponent
          setShowAdd={(open) => {
            if (!open) setRoutineToEdit(null);
          }}
          routineToEdit={routineToEdit}
        />
      )}
    </ScreenContainer>
  );
};

export default RoutinesScreen;
