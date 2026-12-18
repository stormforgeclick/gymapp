import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useRequestPasswordReset } from "@/hooks/api/auth";
import { useT, type TranslationKey } from "@/i18n";

import { validators } from "./validators";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
} as const;

/**
 * "¿Olvidaste tu contraseña?": emails a link that opens the app on the new
 * password screen. Whatever the server answers, it says the same, so it can't
 * be used to find out which emails have an account: the server only tries to
 * send for an email with an account, so even an error about sending (its limit,
 * or an address its email service won't send to) would tell. The answer says to
 * try again later when nothing arrives.
 */
export function ForgotPasswordView() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<TranslationKey>();
  const [sent, setSent] = useState(false);
  const { mutate: requestReset, isPending } = useRequestPasswordReset();

  const back = () => (router.canGoBack?.() ? router.back() : router.replace("/login"));

  function handleSubmit() {
    const trimmed = email.trim();
    const error = validators.email({ email: trimmed, password: "", confirmPassword: "" });
    setEmailError(error);
    if (error) return;

    requestReset(trimmed, { onSettled: () => setSent(true) });
  }

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("auth.forgot.title")} onBack={back} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {sent ? (
            <View style={{ gap: Spacing.four }}>
              <ThemedText accessibilityLiveRegion="polite" accessibilityRole="alert">
                {t("auth.forgot.sent")}
              </ThemedText>
              <Button
                label={t("auth.forgot.backToLogin")}
                variant="secondary"
                onPress={() => router.replace("/login")}
              />
            </View>
          ) : (
            <>
              <ThemedText tone="secondary">{t("auth.forgot.subtitle")}</ThemedText>
              <TextField
                testID="forgot-email"
                label={t("auth.email")}
                icon="email-outline"
                defaultValue={email}
                onChangeText={setEmail}
                placeholder={t("auth.emailPlaceholder")}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                error={emailError && t(emailError)}
              />
              <Button
                label={t("auth.forgot.submit")}
                onPress={handleSubmit}
                loading={isPending}
                disabled={!email.trim()}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}
