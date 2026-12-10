import { fireEvent, render, screen } from "@testing-library/react-native";

import MoveDateSheet from "../MoveDateSheet";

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
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// The sheet needs a native runtime; here it is always open.
jest.mock("@gorhom/bottom-sheet", () => {
  const React = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  // Closing it tells the screen, the way the real sheet does once it has slid away.
  class BottomSheetModal extends React.Component<{ children?: unknown; onDismiss?: () => void }> {
    present() {}
    dismiss() {
      this.props.onDismiss?.();
    }
    render() {
      return this.props.children;
    }
  }
  return { __esModule: true, BottomSheetModal, BottomSheetView: View, BottomSheetBackdrop: () => null };
});

// "Today" is Sunday 29 Nov 2026; the workout is on Friday the 20th.
const today = new Date(2026, 10, 29, 12);
const currentDay = new Date(2026, 10, 20, 9, 10);
const onConfirm = jest.fn();
const onClose = jest.fn();

const setup = () =>
  render(<MoveDateSheet currentDay={currentDay} today={today} onConfirm={onConfirm} onClose={onClose} />);

const day = (name: string) => screen.getByRole("button", { name });
const confirm = () => screen.getByRole("button", { name: "Mover entrenamiento" });

describe("MoveDateSheet", () => {
  beforeEach(() => {
    onConfirm.mockReset();
    onClose.mockReset();
  });

  it("opens on the month of the workout, with its day chosen", async () => {
    await setup();

    expect(screen.getByRole("header", { name: "Mover a otro día" })).toBeTruthy();
    expect(screen.getByText("Noviembre de 2026")).toBeTruthy();
    expect(day("Viernes, 20 de noviembre de 2026, día actual del entrenamiento").props.accessibilityState).toMatchObject({
      selected: true,
      disabled: false,
    });
    // Nothing to move until another day is chosen.
    expect(confirm().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("marks today", async () => {
    await setup();

    expect(day("Domingo, 29 de noviembre de 2026, hoy").props.accessibilityState).toMatchObject({
      selected: false,
      disabled: false,
    });
    // The legend says so too; screen readers hear it on the day itself.
    expect(screen.getByText("Hoy", { includeHiddenElements: true })).toBeTruthy();
  });

  it("does not let a future day be chosen", async () => {
    await setup();

    const tomorrow = day("Lunes, 30 de noviembre de 2026");
    expect(tomorrow.props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(tomorrow);

    expect(confirm().props.accessibilityState).toMatchObject({ disabled: true });
    expect(day("Viernes, 20 de noviembre de 2026, día actual del entrenamiento").props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it("goes back a month and forth again, but not past the month of today", async () => {
    await setup();

    expect(screen.getByRole("button", { name: "Mes siguiente" }).props.accessibilityState).toMatchObject({
      disabled: true,
    });

    await fireEvent.press(screen.getByRole("button", { name: "Mes anterior" }));

    expect(screen.getByText("Octubre de 2026")).toBeTruthy();
    expect(day("Sábado, 31 de octubre de 2026").props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.queryByRole("button", { name: /noviembre/ })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Mes siguiente" }));

    expect(screen.getByText("Noviembre de 2026")).toBeTruthy();
  });

  it("moves the workout to the chosen day and closes", async () => {
    await setup();

    await fireEvent.press(day("Martes, 17 de noviembre de 2026"));

    expect(day("Martes, 17 de noviembre de 2026").props.accessibilityState).toMatchObject({ selected: true });
    expect(confirm().props.accessibilityState).toMatchObject({ disabled: false });

    await fireEvent.press(confirm());

    expect(onConfirm).toHaveBeenCalledWith(new Date(2026, 10, 17));
    expect(onClose).toHaveBeenCalled();
  });

  it("chooses a day of another month", async () => {
    await setup();

    await fireEvent.press(screen.getByRole("button", { name: "Mes anterior" }));
    await fireEvent.press(day("Sábado, 31 de octubre de 2026"));
    await fireEvent.press(confirm());

    expect(onConfirm).toHaveBeenCalledWith(new Date(2026, 9, 31));
  });
});

describe("MoveDateSheet, confirming twice", () => {
  // The sheet takes a moment to slide away; a second tap in that time sends nothing.
  it("sends the move once, however quickly confirm is tapped again", async () => {
    onConfirm.mockReset();
    await setup();

    await fireEvent.press(day("Martes, 17 de noviembre de 2026"));
    const button = confirm();
    await fireEvent.press(button);
    await fireEvent.press(button);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirm().props.accessibilityState).toMatchObject({ disabled: true });
  });
});
