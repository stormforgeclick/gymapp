import { useRef, useState } from "react";
import { View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import Button from "@/components/ui/Button";
import TextField from "@/components/ui/TextField";
import { Spacing } from "@/constants/theme";
import { useActiveSplit, useRenameSplit } from "@/hooks/api/splits";
import { isNameTaken } from "@/hooks/api/splits/queries";
import { useThemedStyles } from "@/hooks/use-themed-styles";
import { useIsOnline } from "@/hooks/useIsOnline";
import { useT } from "@/i18n";
import { useToast } from "@/providers/ToastProvider";
import SplitSwitcher from "@/views/Splits/SplitSwitcher";

interface IProps {
  /** Whether the Routines screen is in the split edit mode. */
  editing: boolean;
  onEdit: () => void;
  /** "Listo": leave the edit mode. */
  onDone: () => void;
}

const makeStyles = () => ({
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: Spacing.two,
  },
  switcher: {
    flexShrink: 1,
  },
  name: {
    flex: 1,
  },
  container: {
    gap: Spacing.one,
  },
});

/**
 * The split above the list of routines (S1): its switcher with «Editar» next to
 * it. In the edit mode the split's name is a text field instead (renamed in
 * place, with the same rules as renaming a split: a name another split has is
 * refused) and «Listo» leaves. Editing needs a connection.
 */
const SplitEditHeader = ({ editing, onEdit, onDone }: IProps) => {
  const styles = useThemedStyles(makeStyles);
  const { t } = useT();
  const toast = useToast();
  const isOnline = useIsOnline();
  const { activeSplit } = useActiveSplit();
  const rename = useRenameSplit();

  // The field is uncontrolled (`defaultValue`): what is typed is only read here.
  const typed = useRef<string | null>(null);
  // The last name sent, and how it went, so a blur and «Listo» save it once.
  const saving = useRef<{ name: string; result: Promise<boolean> } | null>(null);
  const [nameTaken, setNameTaken] = useState(false);

  if (!activeSplit) return <SplitSwitcher />;

  const saveName = (): Promise<boolean> => {
    const name = typed.current?.trim() ?? "";
    // A blank name is not saved: the split keeps the one it has.
    if (!name || name === activeSplit.name) return Promise.resolve(true);
    if (saving.current?.name === name) return saving.current.result;

    const result = rename
      .mutateAsync({ id: activeSplit.id, name })
      .then(() => {
        toast.show(t("splits.renamed"));
        return true;
      })
      .catch((error: unknown) => {
        saving.current = null;
        if (isNameTaken(error)) setNameTaken(true);
        else toast.show(t("splits.errorGeneric"), { tone: "error" });
        return false;
      });
    saving.current = { name, result };
    return result;
  };

  const finish = async () => {
    if (await saveName()) {
      typed.current = null;
      saving.current = null;
      setNameTaken(false);
      onDone();
    }
  };

  if (!editing) {
    return (
      <View style={styles.row}>
        <View style={styles.switcher}>
          <SplitSwitcher />
        </View>
        <Button
          testID="edit-split-button"
          label={t("splitEdit.edit")}
          variant="outline"
          size="sm"
          fullWidth={false}
          leftIcon="pencil"
          disabled={!isOnline}
          onPress={onEdit}
          accessibilityLabel={t("splitEdit.editA11y", { name: activeSplit.name })}
          accessibilityHint={t(isOnline ? "splitEdit.editHint" : "splitEdit.offlineHint")}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <View style={styles.name}>
          <TextField
            testID="split-name-input"
            accessibilityLabel={t("splitEdit.name")}
            defaultValue={activeSplit.name}
            onChangeText={(text) => {
              typed.current = text;
              setNameTaken(false);
            }}
            onBlur={() => void saveName()}
            onSubmitEditing={() => void saveName()}
            placeholder={t("splits.namePlaceholder")}
            autoCapitalize="sentences"
            maxLength={40}
            returnKeyType="done"
            editable={isOnline}
            error={nameTaken ? t("splits.nameTaken") : null}
          />
        </View>
        <Button
          testID="split-edit-done"
          label={t("splitEdit.done")}
          size="sm"
          fullWidth={false}
          loading={rename.isPending}
          onPress={() => void finish()}
        />
      </View>
      {!isOnline && (
        <ThemedText type="caption" tone="secondary" accessibilityLiveRegion="polite">
          {t("splitEdit.offlineHint")}
        </ThemedText>
      )}
    </View>
  );
};

export default SplitEditHeader;
