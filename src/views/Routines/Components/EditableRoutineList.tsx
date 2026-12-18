import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import Animated, { useAnimatedRef } from "react-native-reanimated";
import Sortable, { type SortableGridDragEndParams } from "react-native-sortables";

import IconButton from "@/components/ui/IconButton";
import { Spacing } from "@/constants/theme";
import { useReorderRoutines } from "@/hooks/api/routines";
import type { Routine } from "@/hooks/api/routines/queries";
import { useRoutineColor } from "@/hooks/use-theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useIsOnline } from "@/hooks/useIsOnline";
import { useT } from "@/i18n";
import { moveItem } from "@/lib/array";
import { useToast } from "@/providers/ToastProvider";
import DragHandle from "@/views/RoutineDetails/components/DragHandle";
import RoutineComponent from "./Routine";
import { useRoutineActions } from "./RoutineActionsMenu";

interface IProps {
  /** The active routines of the split, in their order. */
  routines: Routine[];
  splitId: string;
  /** "Editar" in a routine's menu: open its edit sheet. */
  onEditRoutine: (routine: Routine) => void;
}

/** Milliseconds a finger rests on the handle before the card lifts (as for exercises). */
const DRAG_ACTIVATION_DELAY = 100;

const makeStyles = () => ({
  list: {
    flex: 1,
  },
  content: {
    paddingBottom: Spacing.three,
  },
});

const getKey = (routine: Routine) => routine.id;

interface RowProps {
  routine: Routine;
  index: number;
  total: number;
  canDrag: boolean;
  menuEnabled: boolean;
  onMenu: () => void;
  onMove: (to: number) => void;
}

const EditableRoutineRow = ({
  routine,
  index,
  total,
  canDrag,
  menuEnabled,
  onMenu,
  onMove,
}: RowProps) => {
  const { t } = useT();
  const color = useRoutineColor(routine.color);

  // Dragging by the handle is the visual way to reorder; this is the one for screen readers.
  const moveActions = canDrag
    ? [
        ...(index > 0 ? [{ name: "moveUp", label: t("routineDetails.reorder.moveUp") }] : []),
        ...(index < total - 1
          ? [{ name: "moveDown", label: t("routineDetails.reorder.moveDown") }]
          : []),
      ]
    : [];

  const move = (to: number) => {
    onMove(to);
    AccessibilityInfo.announceForAccessibility(
      t("splitEdit.moved", { name: routine.name, n: to + 1, total })
    );
  };

  return (
    <RoutineComponent
      {...routine}
      leading={<DragHandle enabled={canDrag} color={color} />}
      trailing={
        <IconButton
          icon="dots-horizontal"
          testID={`routine-menu-${routine.id}`}
          accessibilityLabel={t("splitEdit.menuA11y", { name: routine.name })}
          disabled={!menuEnabled}
          onPress={onMenu}
        />
      }
      accessibilityLabel={t("splitEdit.rowA11y", { name: routine.name, n: index + 1, total })}
      accessibilityActions={moveActions}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "moveUp") move(index - 1);
        if (event.nativeEvent.actionName === "moveDown") move(index + 1);
      }}
    />
  );
};

/**
 * The routines of the split in its edit mode (S1): each one has a handle that
 * drags it to a new place (only the handle drags, as for exercises; tapping the
 * card does nothing) and a ⋯ menu. A new order is saved at once
 * (`useReorderRoutines`, optimistic) and, if it fails, the list goes back to
 * the saved one and says so. Offline, nothing here can be changed.
 */
const EditableRoutineList = ({ routines, splitId, onEditRoutine }: IProps) => {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const toast = useToast();
  const isOnline = useIsOnline();
  const reorderMut = useReorderRoutines();
  const actions = useRoutineActions({ onEdit: onEditRoutine });
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // Bumped to rebuild the sortable list from the saved order when a save fails.
  const [gridKey, setGridKey] = useState(0);

  // One new order at a time, so the cache and the database can't end up disagreeing.
  const canDrag =
    isOnline && routines.length >= 2 && !reorderMut.isPending && !actions.isBusy;

  const saveOrder = (ids: string[]) =>
    reorderMut.mutate(
      { splitId, ids },
      {
        onError: () => {
          // The cache is already back to the saved order; rebuild the list from it.
          setGridKey((key) => key + 1);
          toast.show(t("splitEdit.reorderError"), { tone: "error" });
        },
      }
    );

  const handleDragEnd = ({ data, fromIndex, toIndex }: SortableGridDragEndParams<Routine>) => {
    if (fromIndex === toIndex) return;
    saveOrder(data.map(getKey));
  };

  const moveRoutine = (from: number, to: number) => {
    if (from === to || to < 0 || to >= routines.length) return;
    saveOrder(moveItem(routines, from, to).map(getKey));
  };

  return (
    <Animated.ScrollView
      ref={scrollRef}
      style={styles.list}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Sortable.Grid
        key={gridKey}
        columns={1}
        rowGap={Spacing.tight}
        data={routines}
        keyExtractor={getKey}
        scrollableRef={scrollRef}
        sortEnabled={canDrag}
        customHandle
        dragActivationDelay={DRAG_ACTIVATION_DELAY}
        activeItemScale={1.03}
        inactiveItemOpacity={1}
        enableActiveItemSnap={false}
        onDragEnd={handleDragEnd}
        renderItem={({ item, index }) => (
          <EditableRoutineRow
            routine={item}
            index={index}
            total={routines.length}
            canDrag={canDrag}
            menuEnabled={isOnline && !actions.isBusy}
            onMenu={() => actions.open(item)}
            onMove={(to) => moveRoutine(index, to)}
          />
        )}
      />
    </Animated.ScrollView>
  );
};

export default EditableRoutineList;
