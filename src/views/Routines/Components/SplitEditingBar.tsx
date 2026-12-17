import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useSplits } from "@/hooks/api/splits";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useT } from "@/i18n";
import { useSplitEditing } from "@/providers/SplitEditingProvider";

const makeStyles = (c: ThemeColors) => ({
  list: {
    gap: Spacing.tight,
    marginBottom: Spacing.tight,
  },
  bar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
    paddingVertical: Spacing.tight,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.tight,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  texts: {
    flex: 1,
  },
});

/**
 * "Editando · Finalizar" (S2): one bar for each split with an editing session
 * open (started by the first change saved). Finalizar tells the gymbros who
 * can see the split. Focusing the routines screen finishes, quietly, the
 * sessions idle for 30 minutes.
 */
const SplitEditingBar = () => {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const { sessions, finish, finishIdle, isFinishing } = useSplitEditing();
  const { data: splits } = useSplits();

  useFocusEffect(
    useCallback(() => {
      finishIdle();
    }, [finishIdle])
  );

  // A split not in the list (archived, or still loading) has nothing to show;
  // its session still finishes on its own.
  const shown = sessions.flatMap((session) => {
    const split = splits?.find((candidate) => candidate.id === session.splitId);
    return split ? [{ session, name: split.name }] : [];
  });

  if (shown.length === 0) return null;

  return (
    <View style={styles.list}>
      {shown.map(({ session, name }) => (
        <View key={session.splitId} style={styles.bar}>
          <View style={styles.texts}>
            <ThemedText type="bodyStrong" numberOfLines={1}>
              {t("splitEditing.editing", { name })}
            </ThemedText>
            {session.finishRequested && (
              <ThemedText type="caption" tone="secondary">
                {t("splitEditing.waiting")}
              </ThemedText>
            )}
          </View>
          <Button
            label={t("splitEditing.finish")}
            accessibilityLabel={t("splitEditing.finishA11y", { name })}
            size="sm"
            fullWidth={false}
            loading={isFinishing(session.splitId)}
            onPress={() => {
              void finish(session.splitId);
            }}
          />
        </View>
      ))}
    </View>
  );
};

export default SplitEditingBar;
