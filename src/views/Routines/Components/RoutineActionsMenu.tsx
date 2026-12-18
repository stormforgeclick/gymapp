import { useRef } from "react";

import { useDeleteRoutine, useDuplicateRoutine } from "@/hooks/api/routines";
import type { Routine } from "@/hooks/api/routines/queries";
import { useMoveRoutine, useSplits } from "@/hooks/api/splits";
import { useActiveWorkout } from "@/hooks/api/workouts";
import { useT } from "@/i18n";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";

interface Options {
  /** "Editar": the routine's edit sheet (name and color). */
  onEdit: (routine: Routine) => void;
}

/**
 * The ⋯ menu of a routine in the split edit mode (S1): Duplicar (the copy
 * lands right after it and the user keeps editing), Editar, Mover a otro split
 * and Eliminar, with the same confirmation and messages as the edit sheet.
 */
export function useRoutineActions({ onEdit }: Options) {
  const { t } = useT();
  const dialog = useDialog();
  const toast = useToast();
  const { data: splits } = useSplits();
  const { data: activeWorkout } = useActiveWorkout();
  const duplicateMut = useDuplicateRoutine();
  const deleteMut = useDeleteRoutine();
  const moveMut = useMoveRoutine();
  // Set on the press itself: a second press before the re-render would make a second copy.
  const duplicatingRef = useRef(false);

  const isBusy = duplicateMut.isPending || deleteMut.isPending || moveMut.isPending;

  const duplicate = async (routine: Routine) => {
    if (duplicatingRef.current) return;
    duplicatingRef.current = true;
    try {
      await duplicateMut.mutateAsync({
        id: routine.id,
        name: t("routines.sheet.duplicateName", { name: routine.name }),
      });
      toast.show(t("routines.toast.duplicated"));
    } catch {
      toast.show(t("routines.sheet.duplicateError"), { tone: "error" });
    } finally {
      duplicatingRef.current = false;
    }
  };

  const move = (routine: Routine) => {
    const otherSplits = splits?.filter((split) => split.id !== routine.split_id) ?? [];
    dialog.show({
      title: t("splits.moveTitle"),
      message: t("splits.moveMessage", { name: routine.name }),
      actions: [
        ...otherSplits.map((split) => ({
          // The routine is seen according to the destination split's privacy.
          label: `${split.name} · ${t(`splits.visibility.${split.privacy}`)}`,
          variant: "secondary" as const,
          onPress: () =>
            moveMut.mutate(
              { routineId: routine.id, splitId: split.id },
              {
                onSuccess: () => toast.show(t("splits.moved", { split: split.name })),
                onError: () => toast.show(t("splits.errorGeneric"), { tone: "error" }),
              }
            ),
        })),
        { label: t("common.cancel"), variant: "cancel" as const },
      ],
    });
  };

  const remove = (routine: Routine) => {
    const hasActiveWorkout = activeWorkout?.routine_id === routine.id;
    dialog.show({
      title: t("routines.sheet.deleteConfirmTitle"),
      message: t(
        hasActiveWorkout
          ? "routines.sheet.deleteConfirmActive"
          : "routines.sheet.deleteConfirmMessage"
      ),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("common.delete"),
          variant: "destructive",
          onPress: async () => {
            try {
              await deleteMut.mutateAsync(routine.id);
              toast.show(t("routines.toast.deleted"));
            } catch {
              toast.show(t("routines.sheet.deleteError"), { tone: "error" });
            }
          },
        },
      ],
    });
  };

  const open = (routine: Routine) => {
    const canMove = !!splits?.some((split) => split.id !== routine.split_id);
    dialog.show({
      title: routine.name,
      actions: [
        {
          label: t("splitEdit.actions.duplicate"),
          variant: "secondary",
          onPress: () => void duplicate(routine),
        },
        {
          label: t("splitEdit.actions.edit"),
          variant: "secondary",
          onPress: () => onEdit(routine),
        },
        ...(canMove
          ? [
              {
                label: t("splitEdit.actions.move"),
                variant: "secondary" as const,
                onPress: () => move(routine),
              },
            ]
          : []),
        {
          label: t("splitEdit.actions.delete"),
          variant: "destructive",
          onPress: () => remove(routine),
        },
        { label: t("common.cancel"), variant: "cancel" },
      ],
    });
  };

  return { open, isBusy };
}
