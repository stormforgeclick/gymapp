import { useCallback, useMemo } from "react";
import {
  useAddRoutineExercise,
  useRoutineExercises,
} from "@/hooks/api/routineExercises";
import { useT } from "@/i18n";
import ExercisePickerSheet from "./ExercisePickerSheet";

interface IProps {
  routineId: string;
  onClose: () => void;
  /**
   * Swap mode: the tapped exercise is handed over here and the sheet closes,
   * instead of adding it to the routine. The routine's own exercises still
   * can't be chosen.
   */
  onPick?: (gymbroExerciseId: string) => void;
}

/** The exercise picker for a routine: adds to it, or chooses a swap for one of its exercises. */
const AddExercisesSheet = ({ routineId, onClose, onPick }: IProps) => {
  const { t, language } = useT();

  const { data: routineExercises } = useRoutineExercises(routineId, language);
  const addedIds = useMemo(
    () => new Set(routineExercises?.map((re) => re.gymbro_exercise_id) ?? []),
    [routineExercises]
  );

  const { mutateAsync: addExercise } = useAddRoutineExercise(routineId);
  const handleAdd = useCallback(
    async (gymbroExerciseId: string) => {
      await addExercise(gymbroExerciseId);
    },
    [addExercise]
  );

  return (
    <ExercisePickerSheet
      title={t(onPick ? "routineDetails.picker.swapTitle" : "routineDetails.picker.title")}
      addedIds={addedIds}
      onClose={onClose}
      onAdd={handleAdd}
      onPick={onPick}
    />
  );
};

export default AddExercisesSheet;
