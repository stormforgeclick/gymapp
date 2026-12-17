import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { Radius, Spacing, type ThemeColors } from "@/constants/theme";
import { useRoutineCopyUpdate, useUpdateRoutineCopy } from "@/hooks/api/routines";
import { isCopySourceChanged, type RoutineCopyUpdate } from "@/hooks/api/routines/queries";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useIsOnline } from "@/hooks/useIsOnline";
import { useT } from "@/i18n";
import { displayName } from "@/lib/profile";
import { useAuth } from "@/providers/AuthProvider";
import { useDialog } from "@/providers/DialogProvider";
import { useToast } from "@/providers/ToastProvider";

const makeStyles = (c: ThemeColors) => ({
  banner: {
    gap: Spacing.two,
    padding: Spacing.tight,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
});

/** "@user" first, as the activity inbox does; the full name when there is no user name. */
const authorOf = (update: RoutineCopyUpdate) =>
  update.author_user_name
    ? `@${update.author_user_name}`
    : displayName({
        first_name: update.author_first_name,
        last_name: update.author_last_name,
        user_name: null,
      });

type Props = { routineId: string; color: string };

/**
 * "Actualizar mi copia": on a copy whose source changed after it was copied (or
 * last updated), says who changed it and offers to make the copy exactly the
 * source again, after warning that the user's own changes go. Updated to the
 * version it showed; if the source changed again meanwhile, it says so and the
 * banner is read again. Needs a connection.
 */
export default function CopyUpdateBanner({ routineId, color }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const { session } = useAuth();
  const dialog = useDialog();
  const toast = useToast();
  const isOnline = useIsOnline();
  const { data: update } = useRoutineCopyUpdate(routineId);
  const updateMut = useUpdateRoutineCopy();

  if (!update) return null;

  const message =
    update.author_id === session?.user.id
      ? t("routineDetails.copyUpdate.byYou")
      : t("routineDetails.copyUpdate.byAuthor", {
          name: authorOf(update) ?? t("profile.noName"),
        });

  const runUpdate = () =>
    updateMut
      .mutateAsync({ routineId, expectedSourceChangedAt: update.source_changed_at })
      .then(() => toast.show(t("routineDetails.copyUpdate.done")))
      .catch((error: unknown) =>
        toast.show(
          t(
            isCopySourceChanged(error)
              ? "routineDetails.copyUpdate.changedAgain"
              : "routineDetails.copyUpdate.error"
          ),
          { tone: "error" }
        )
      );

  const confirm = () =>
    dialog.show({
      title: t("routineDetails.copyUpdate.confirmTitle"),
      message: t("routineDetails.copyUpdate.confirmMessage"),
      actions: [
        { label: t("common.cancel"), variant: "cancel" },
        {
          label: t("routineDetails.copyUpdate.confirm"),
          variant: "destructive",
          onPress: () => void runUpdate(),
        },
      ],
    });

  return (
    <View style={styles.banner} testID="copy-update-banner">
      <ThemedText type="caption" tone="secondary">
        {message}
      </ThemedText>
      <Button
        label={t("routineDetails.copyUpdate.button")}
        size="sm"
        variant="outline"
        color={color}
        leftIcon="update"
        onPress={confirm}
        disabled={!isOnline}
        loading={updateMut.isPending}
        accessibilityHint={t(
          isOnline ? "routineDetails.copyUpdate.buttonHint" : "routineDetails.copyUpdate.offlineHint"
        )}
      />
    </View>
  );
}
