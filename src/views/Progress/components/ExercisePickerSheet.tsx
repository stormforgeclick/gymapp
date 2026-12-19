import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useEffect, useRef } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetFlatList, SheetTextInput } from "@/components/ui/sheet-inputs";
import {
  renderTypingSafeSheetBackdrop,
  useScrollingTapGuard,
  useSheetStyles,
} from "@/components/ui/sheet";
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
  const { scrollHandlers, shouldIgnoreTap } = useScrollingTapGuard();

  useEffect(() => {
    ref.current?.present();
  }, []);

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={["80%"]}
      enableDynamicSizing={false}
      // Same set-up as the routine's exercise picker (see there): dragging the list only
      // scrolls it, the handle closes the sheet, and the keyboard is handled like in the app.
      enableContentPanningGesture={false}
      onDismiss={onClose}
      backgroundStyle={sheet.background}
      handleIndicatorStyle={sheet.handleIndicator}
      backdropComponent={renderTypingSafeSheetBackdrop}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
    >
      <ExercisePickerList
        exercises={exercises}
        selectedId={selectedId}
        onSelect={(exerciseId) => {
          // The finger that stops a fling is not a choice.
          if (shouldIgnoreTap()) return;
          onSelect(exerciseId);
          ref.current?.dismiss();
        }}
        ListComponent={SheetFlatList}
        TextInputComponent={SheetTextInput}
        bottomInset={bottom}
        scrollHandlers={scrollHandlers}
      />
    </BottomSheetModal>
  );
};

export default ExercisePickerSheet;
