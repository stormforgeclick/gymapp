import { ComponentType, useEffect, useState } from "react";
import { TextInputProps } from "react-native";

import TextField from "@/components/ui/TextField";
import { useDebounce } from "@/hooks/utils/useDebounce";
import { useT } from "@/i18n";

type SearchInputProps = {
  /**
   * The text the field starts with. The field is uncontrolled (`defaultValue`):
   * later changes to this prop are not shown, and typing mid-word keeps the cursor.
   */
  value?: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  TextInputComponent?: ComponentType<TextInputProps>;
};

const SearchInput = ({
  value = "",
  onChangeText,
  placeholder,
  TextInputComponent,
}: SearchInputProps) => {
  const { t } = useT();
  const [inputValue, setInputValue] = useState(value);

  const debouncedValue = useDebounce(inputValue, 300);

  useEffect(() => {
    onChangeText(debouncedValue);
  }, [debouncedValue, onChangeText]);

  return (
    <TextField
      icon="magnify"
      defaultValue={value}
      onChangeText={setInputValue}
      placeholder={placeholder ?? `${t("exercises.search")}...`}
      accessibilityLabel={t("exercises.search")}
      returnKeyType="search"
      clearButtonMode="while-editing"
      TextInputComponent={TextInputComponent}
    />
  );
};

export default SearchInput;
