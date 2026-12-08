import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ToastProvider, useToast } from "../ToastProvider";

// The toast animates in and out with Reanimated, whose native side (and the one of
// its worklets package) does not exist under Jest. Both ship a mock for it.
jest.mock("react-native-worklets", () => jest.requireActual("react-native-worklets/src/mock"));
jest.mock("react-native-reanimated", () => jest.requireActual("react-native-reanimated/mock"));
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

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

// The toast is shown from outside the tree, the way a screen does it after an action.
let toast: ReturnType<typeof useToast>;
const Capture = () => {
  const current = useToast();
  useEffect(() => {
    toast = current;
  }, [current]);
  return null;
};

const setup = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastProvider>
        <Capture />
      </ToastProvider>
    </SafeAreaProvider>
  );

const passTime = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

describe("ToastProvider", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("shows the message it is given", async () => {
    await setup();

    await act(() => toast.show("Rutina guardada"));

    expect(screen.getByText("Rutina guardada")).toBeTruthy();
  });

  it("has only its close button when it has no action", async () => {
    await setup();

    await act(() => toast.show("Rutina guardada"));

    expect(screen.getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual([
      "Cerrar aviso",
    ]);
  });

  it("goes away right away when its close button is pressed", async () => {
    await setup();
    await act(() => toast.show("Rutina guardada"));

    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

    expect(screen.queryByText("Rutina guardada")).toBeNull();
  });

  it("does not run its action when it is closed", async () => {
    const onPress = jest.fn();
    await setup();
    await act(() => toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress } }));

    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.queryByText("Serie 3 eliminada")).toBeNull();
  });

  // A closed toast must not take the next one down with its old timer.
  it("does not close the next toast with the timer of a closed one", async () => {
    await setup();
    await act(() => toast.show("Primero"));
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

    await passTime(2000);
    await act(() => toast.show("Segundo"));
    await passTime(1500);

    expect(screen.getByText("Segundo")).toBeTruthy();
  });

  it("goes away after three seconds when it has no action", async () => {
    await setup();
    await act(() => toast.show("Rutina guardada"));

    await passTime(2900);
    expect(screen.getByText("Rutina guardada")).toBeTruthy();

    await passTime(200);
    expect(screen.queryByText("Rutina guardada")).toBeNull();
  });

  it("is replaced by the next one", async () => {
    await setup();
    await act(() => toast.show("Primero"));

    await act(() => toast.show("Segundo"));

    expect(screen.queryByText("Primero")).toBeNull();
    expect(screen.getByText("Segundo")).toBeTruthy();
  });

  it("offers a button for its action", async () => {
    await setup();

    await act(() =>
      toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress: jest.fn() } })
    );

    expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();
  });

  it("runs the action and goes away when its button is pressed", async () => {
    const onPress = jest.fn();
    await setup();
    await act(() => toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress } }));

    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Serie 3 eliminada")).toBeNull();
  });

  // A failed undo reports itself with a toast of its own, which has to stay on screen.
  it("keeps a toast that its own action shows", async () => {
    await setup();
    const onPress = () => toast.show("No se pudo deshacer", { tone: "error" });
    await act(() => toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress } }));

    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));

    expect(screen.getByText("No se pudo deshacer")).toBeTruthy();
  });

  // Reading the message and reaching for the button takes longer than a plain notice.
  it("stays for five seconds when it has an action", async () => {
    await setup();
    await act(() =>
      toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress: jest.fn() } })
    );

    await passTime(4900);
    expect(screen.getByText("Serie 3 eliminada")).toBeTruthy();

    await passTime(200);
    expect(screen.queryByText("Serie 3 eliminada")).toBeNull();
  });

  describe("onDismiss", () => {
    const showUndoable = (onDismiss: () => void, onPress = jest.fn()) =>
      act(() =>
        toast.show("Ejercicio eliminado", { action: { label: "Deshacer", onPress }, onDismiss })
      );

    it("is called once when the toast times out", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);

      await passTime(4900);
      expect(onDismiss).not.toHaveBeenCalled();

      await passTime(200);
      expect(onDismiss).toHaveBeenCalledTimes(1);

      await passTime(10000);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("is called once when the close button is pressed, and not again by the timer", async () => {
      const onDismiss = jest.fn();
      const onPress = jest.fn();
      await setup();
      await showUndoable(onDismiss, onPress);

      await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onPress).not.toHaveBeenCalled();

      await passTime(10000);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("is called once when another toast replaces it", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);

      await act(() => toast.show("Rutina guardada"));
      expect(onDismiss).toHaveBeenCalledTimes(1);

      await passTime(10000);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("is not called when the action runs, not even later", async () => {
      const onDismiss = jest.fn();
      const onPress = jest.fn();
      await setup();
      await showUndoable(onDismiss, onPress);

      await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
      await act(() => toast.show("Rutina guardada"));
      await passTime(10000);

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onDismiss).not.toHaveBeenCalled();
    });

    it("is not called for the toast that replaces it", async () => {
      const first = jest.fn();
      const second = jest.fn();
      await setup();
      await showUndoable(first);
      await showUndoable(second);

      expect(first).toHaveBeenCalledTimes(1);
      expect(second).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();
    });
  });

  it("does not keep the action of the toast it replaced", async () => {
    await setup();
    await act(() =>
      toast.show("Serie 3 eliminada", { action: { label: "Deshacer", onPress: jest.fn() } })
    );

    await act(() => toast.show("Rutina guardada"));

    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });
});
