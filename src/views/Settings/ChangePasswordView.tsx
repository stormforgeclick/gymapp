import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import { ScreenContainer } from "@/components/ui/ScreenContainer";
import ScreenHeader from "@/components/ui/ScreenHeader";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useChangePassword } from "@/hooks/api/auth";
import { WrongCurrentPasswordError } from "@/hooks/api/auth/queries";
import { useT, type TranslationKey } from "@/i18n";
import { authErrorKey } from "@/lib/authErrors";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/providers/ToastProvider";
import { validators } from "@/views/Auth/validators";

const styles = {
  flex: { flex: 1 },
  content: { gap: Spacing.four, paddingTop: Spacing.two, paddingBottom: Spacing.four },
  form: { gap: Spacing.comfy },
} as const;

/** Ajustes > Cambiar contraseña: the current password proves it is the person. */
export function ChangePasswordView() {
  const { t } = useT();
  const toast = useToast();
  const { session } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{ password?: TranslationKey; confirm?: TranslationKey }>({});
  const { mutate: changePassword, isPending, error, reset } = useChangePassword();

  const canSubmit = !!current && !!password && !!confirmPassword && !!session?.user.email;

  function handleSubmit() {
    const values = { email: "", password, confirmPassword };
    const next = {
      password: validators.password(values),
      confirm: validators.confirmPassword(values),
    };
    setErrors(next);
    reset();
    if (next.password || next.confirm || !session?.user.email) return;

    changePassword(
      { email: session.user.email, currentPassword: current, newPassword: password },
      {
        onSuccess: () => {
          toast.show(t("settings.password.saved"), { tone: "success" });
          router.back();
        },
      }
    );
  }

  const wrongCurrent = error instanceof WrongCurrentPasswordError;

  return (
    <ScreenContainer edges={["top", "bottom"]}>
      <ScreenHeader title={t("settings.password.title")} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.form}>
            <TextField
              testID="current-password"
              label={t("settings.password.current")}
              icon="lock-outline"
              defaultValue={current}
              onChangeText={setCurrent}
              placeholder="••••••••"
              secureEntry
              autoComplete="current-password"
              textContentType="password"
              error={wrongCurrent ? t("settings.password.wrongCurrent") : undefined}
            />
            <TextField
              testID="new-password"
              label={t("settings.password.new")}
              icon="lock-reset"
              defaultValue={password}
              onChangeText={setPassword}
              placeholder={t("settings.password.newPlaceholder")}
              secureEntry
              autoComplete="new-password"
              textContentType="newPassword"
              error={errors.password && t(errors.password)}
            />
            <TextField
              testID="confirm-password"
              label={t("settings.password.confirm")}
              icon="shield-check-outline"
              defaultValue={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={t("settings.password.confirmPlaceholder")}
              secureEntry
              autoComplete="new-password"
              textContentType="newPassword"
              error={errors.confirm && t(errors.confirm)}
            />
          </View>

          {error && !wrongCurrent && (
            <ThemedText type="label" tone="danger" accessibilityRole="alert">
              {t(authErrorKey(error))}
            </ThemedText>
          )}

          <Button
            label={t("settings.password.submit")}
            onPress={handleSubmit}
            loading={isPending}
            disabled={!canSubmit}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}
