import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useDeleteAccount } from "@/hooks/api/auth";
import { useT } from "@/i18n";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
} as const;

/**
 * Ajustes > Borrar cuenta: deletes the account and everything that is the
 * person's, at once. Typing the email exactly is the confirmation.
 */
export function DeleteAccountView() {
  const { t } = useT();
  const toast = useToast();
  const { session } = useAuth();
  const [typed, setTyped] = useState("");
  const { mutate: deleteAccount, isPending } = useDeleteAccount();

  const email = session?.user.email;
  // Typing the email is the confirmation; its case and spaces around it don't matter.
  const confirmed = !!email && typed.trim().toLowerCase() === email.trim().toLowerCase();

  function handleDelete() {
    if (!confirmed || !session) return;
    deleteAccount(session.user.id, {
      onSuccess: () => {
        router.dismissAll();
        router.replace("/login");
      },
      onError: () => toast.show(t("settings.deleteAccountScreen.error"), { tone: "error" }),
    });
  }

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("settings.deleteAccountScreen.title")} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText tone="danger">{t("settings.deleteAccountScreen.warning")}</ThemedText>
          <ThemedText tone="secondary">{t("settings.deleteAccountScreen.copies")}</ThemedText>

          <TextField
            testID="delete-account-email"
            label={t("settings.deleteAccountScreen.confirmLabel")}
            icon="email-outline"
            defaultValue={typed}
            onChangeText={setTyped}
            placeholder={email ?? ""}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
          />

          <Button
            testID="delete-account-submit"
            label={t("settings.deleteAccountScreen.submit")}
            variant="danger"
            leftIcon="delete-forever-outline"
            onPress={handleDelete}
            loading={isPending}
            disabled={!confirmed}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}
