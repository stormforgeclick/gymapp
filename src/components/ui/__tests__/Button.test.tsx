import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { Colors } from "@/constants/theme";
import Button from "../Button";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const accents = [Colors.light.accentText, Colors.dark.accentText];

const pressableStyle = (testID: string): ViewStyle =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style as ViewStyle);

describe("Button, text variant", () => {
  it("is only the label in the accent color: no border, no fill, at least 44 pt tall", async () => {
    const onPress = jest.fn();
    await render(
      <Button testID="b" label="Editar" variant="text" fullWidth={false} onPress={onPress} />
    );

    const style = pressableStyle("b");
    expect(style.borderWidth ?? 0).toBe(0);
    expect(style.backgroundColor).toBe("transparent");
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(accents).toContain(StyleSheet.flatten(screen.getByText("Editar").props.style).color);

    await fireEvent.press(screen.getByRole("button", { name: "Editar" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("shows a spinner instead of the label while loading, and is busy", async () => {
    await render(
      <Button testID="b" label="Listo" variant="text" loading fullWidth={false} onPress={jest.fn()} />
    );

    expect(screen.queryByText("Listo")).toBeNull();
    expect(screen.getByTestId("b").props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true, disabled: true })
    );
  });
});

describe("Button, existing variants", () => {
  it("outline keeps its border", async () => {
    await render(<Button testID="b" label="Otro" variant="outline" onPress={jest.fn()} />);

    expect(pressableStyle("b").borderWidth).toBe(1);
  });
});
