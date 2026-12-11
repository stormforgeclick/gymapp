import { BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { renderSheetBackdrop, useSheetStyles } from "@/components/ui/sheet";
import { Spacing } from "@/constants/theme";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { isSameDay, startOfDay } from "@/lib/calendar";
import DayCalendar from "./DayCalendar";

interface MoveDateSheetProps {
  /** The day the workout counts on now. */
  currentDay: Date;
  /** The last day it can move to. */
  today: Date;
  /** The chosen day, at midnight. */
  onConfirm: (day: Date) => void;
  onClose: () => void;
}

const makeStyles = () => ({
  container: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  titles: {
    gap: Spacing.one,
  },
});

/**
 * Moves a finished workout to another day, up to today, on a month calendar. It
 * opens as soon as it is mounted, on the month of the workout's current day.
 */
const MoveDateSheet = ({ currentDay, today, onConfirm, onClose }: MoveDateSheetProps) => {
  const ref = useRef<BottomSheetModal>(null);
  const { bottom } = useSafeAreaInsets();
  const sheet = useSheetStyles();
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const [selected, setSelected] = useState(currentDay);
  // Sent once: a second tap while the sheet slides away is ignored. The ref
  // stops a tap in the same instant; the state disables the button.
  const sentRef = useRef(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    ref.current?.present();
  }, []);

  const confirm = () => {
    if (sentRef.current) return;
    sentRef.current = true;
    setSent(true);
    onConfirm(startOfDay(selected));
    ref.current?.dismiss();
  };

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={onClose}
      backgroundStyle={sheet.background}
      handleIndicatorStyle={sheet.handleIndicator}
      backdropComponent={renderSheetBackdrop}
    >
      <BottomSheetView style={[styles.container, { paddingBottom: bottom + Spacing.three }]}>
        <View style={styles.titles}>
          <ThemedText type="title" accessibilityRole="header">
            {t("history.detail.moveTitle")}
          </ThemedText>
          <ThemedText type="label" tone="secondary">
            {t("history.detail.moveDescription")}
          </ThemedText>
        </View>

        <DayCalendar selected={selected} current={currentDay} today={today} onSelect={setSelected} />

        <Button
          label={t("history.detail.moveConfirm")}
          leftIcon="calendar-check-outline"
          onPress={confirm}
          disabled={sent || isSameDay(selected, currentDay)}
        />
      </BottomSheetView>
    </BottomSheetModal>
  );
};

export default MoveDateSheet;
