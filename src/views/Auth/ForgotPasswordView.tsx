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
import { authErrorKey } from "@/lib/authErrors";

import { validators } from "./validators";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
} as const;

/**
 * "¿Olvidaste tu contraseña?": emails a link that opens the app on the new
 * password screen. Whatever the server answers about the account, it says the
 * same, so it can't be used to find out which emails have an account. Only when
 * the project could not send any email (its limit, or an address its email
 * service won't send to) does it say so, because "we sent it" would be false.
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

    requestReset(trimmed, {
      onSuccess: () => setSent(true),
      onError: (failure) => {
        if (authErrorKey(failure) === "auth.errors.emailSendFailed") {
          setEmailError("auth.errors.emailSendFailed");
        } else {
          setSent(true);
        }
      },
    });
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
                value={email}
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
