import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useEffect, useRef } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetFlatList, SheetTextInput } from "@/components/ui/sheet-inputs";
import { renderSheetBackdrop, useSheetStyles } from "@/components/ui/sheet";
import type { TrainedExercise } from "@/lib/progress";
import ExercisePickerList from "./ExercisePickerList";

interface ExercisePickerSheetProps {
  exercises: TrainedExercise[];
  selectedId: string;
  onSelect: (exerciseId: string) => void;
  onClose: () => void;
}

/** The exercise picker as a bottom sheet. It opens as soon as it is mounted. */
const ExercisePickerSheet = ({
  exercises,
  selectedId,
  onSelect,
  onClose,
}: ExercisePickerSheetProps) => {
  const ref = useRef<BottomSheetModal>(null);
  const { bottom } = useSafeAreaInsets();
  const sheet = useSheetStyles();

  useEffect(() => {
    ref.current?.present();
  }, []);

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={["80%"]}
      enableDynamicSizing={false}
      onDismiss={onClose}
      backgroundStyle={sheet.background}
      handleIndicatorStyle={sheet.handleIndicator}
      backdropComponent={renderSheetBackdrop}
      keyboardBehavior="interactive"
    >
      <ExercisePickerList
        exercises={exercises}
        selectedId={selectedId}
        onSelect={(exerciseId) => {
          onSelect(exerciseId);
          ref.current?.dismiss();
        }}
        ListComponent={SheetFlatList}
        TextInputComponent={SheetTextInput}
        bottomInset={bottom}
      />
    </BottomSheetModal>
  );
};

export default ExercisePickerSheet;
