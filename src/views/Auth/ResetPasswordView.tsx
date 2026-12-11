import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useUpdatePassword } from "@/hooks/api/auth";
import { startRecoverySession } from "@/hooks/api/auth/queries";
import { useT, type TranslationKey } from "@/i18n";
import { authErrorKey } from "@/lib/authErrors";
import { useToast } from "@/providers/ToastProvider";

import { validators } from "./validators";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
  form: { gap: Spacing.comfy },
} as const;

type LinkState = "checking" | "ready" | "invalid";

/**
 * Where the link of the reset email opens the app (/reset-password): signs in
 * with the link, then asks for the new password and enters the app.
 */
export function ResetPasswordView() {
  const { t } = useT();
  const toast = useToast();
  // The link that opened the app, or the latest one if it was already open
  // (useURL would miss a link that arrived before this screen mounted).
  const url = Linking.useLinkingURL();
  // What the latest link gave; a new link is "checking" until its own answer arrives.
  // `email` is the account the link signed in to, as the server told: a link of
  // someone else's account must be noticed before choosing a password for it.
  const [result, setResult] = useState<{
    url: string;
    state: Exclude<LinkState, "checking">;
    email?: string | null;
  } | null>(null);
  const linkState: LinkState = result && result.url === url ? result.state : "checking";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{ password?: TranslationKey; confirm?: TranslationKey }>({});
  const { mutate: updatePassword, isPending, error } = useUpdatePassword();

  useEffect(() => {
    if (!url) return;
    let current = true;
    startRecoverySession(url).then(
      (account) => current && setResult({ url, state: "ready", email: account.email }),
      () => current && setResult({ url, state: "invalid" })
    );
    return () => {
      current = false;
    };
  }, [url]);

  function handleSubmit() {
    const values = { email: "", password, confirmPassword };
    const next = {
      password: validators.password(values),
      confirm: validators.confirmPassword(values),
    };
    setErrors(next);
    if (next.password || next.confirm) return;

    updatePassword(password, {
      onSuccess: () => {
        toast.show(t("auth.reset.saved"), { tone: "success" });
        router.replace("/(tabs)");
      },
    });
  }

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("auth.reset.title")} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {linkState === "checking" && url !== null && (
            <View accessible accessibilityLabel={t("auth.reset.checking")}>
              <ActivityIndicator />
            </View>
          )}

          {(linkState === "invalid" || url === null) && (
            <>
              <ThemedText accessibilityRole="alert">{t("auth.reset.invalidLink")}</ThemedText>
              <Button
                label={t("auth.reset.requestNew")}
                variant="secondary"
                onPress={() => router.replace("/forgot-password")}
              />
            </>
          )}

          {linkState === "ready" && (
            <>
              {result?.email && (
                <ThemedText accessibilityRole="header">
                  {t("auth.reset.forAccount", { email: result.email })}
                </ThemedText>
              )}
              <ThemedText tone="secondary">{t("auth.reset.subtitle")}</ThemedText>
              <View style={styles.form}>
                <TextField
                  testID="reset-password"
                  label={t("auth.reset.password")}
                  icon="lock-outline"
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t("auth.register.passwordPlaceholder")}
                  secureEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  error={errors.password && t(errors.password)}
                />
                <TextField
                  testID="reset-confirm"
                  label={t("auth.reset.confirm")}
                  icon="shield-check-outline"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t("auth.register.confirmPasswordPlaceholder")}
                  secureEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  error={errors.confirm && t(errors.confirm)}
                />
              </View>
              {error && (
                <ThemedText type="label" tone="danger" accessibilityRole="alert">
                  {t(authErrorKey(error))}
                </ThemedText>
              )}
              <Button
                label={t("auth.reset.submit")}
                onPress={handleSubmit}
                loading={isPending}
                disabled={!password || !confirmPassword}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}
