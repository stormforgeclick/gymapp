import { fireEvent, render, screen } from "@testing-library/react-native";

import ScreenHeader from "../ScreenHeader";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The device language decides the texts; fix it so the test does not depend on the machine.
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
// The preferences provider reads the device storage, which does not exist under Jest.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

describe("ScreenHeader", () => {
  it("makes the title a button that answers a press", async () => {
    const onTitlePress = jest.fn();
    await render(<ScreenHeader title="Viernes" onTitlePress={onTitlePress} titleAccessibilityLabel="Fecha: Viernes" />);

    const title = screen.getByRole("button", { name: "Fecha: Viernes" });
    expect(title.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false, busy: false }));
    await fireEvent.press(title);

    expect(onTitlePress).toHaveBeenCalledTimes(1);
  });

  it("disables the title button and says it is busy while titleBusy is on", async () => {
    const onTitlePress = jest.fn();
    await render(
      <ScreenHeader title="Viernes" onTitlePress={onTitlePress} titleAccessibilityLabel="Fecha: Viernes" titleBusy />
    );

    const title = screen.getByRole("button", { name: "Fecha: Viernes" });
    expect(title.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true, busy: true }));
    await fireEvent.press(title);

    expect(onTitlePress).not.toHaveBeenCalled();
  });

  it("keeps a plain title a header, not a button", async () => {
    await render(<ScreenHeader title="Historial" />);

    expect(screen.getByRole("header", { name: "Historial" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
