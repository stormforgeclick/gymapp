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

    // Another toast never shortens an undo window: its time only runs while it is on
    // screen, so the person always gets the whole window with "Undo" visible.
    it("is not called when another toast is shown, only once its own visible time is over", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);
      await passTime(1000);

      // A plain notice covers it from 1 s to 4 s; it comes back with its 4 s left.
      await act(() => toast.show("Rutina guardada"));
      expect(onDismiss).not.toHaveBeenCalled();

      await passTime(6900);
      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();

      await passTime(200);
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Ejercicio eliminado")).toBeNull();

      await passTime(10000);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    describe("covered by a toast with an action at 4 s", () => {
      const showOver = () =>
        act(() =>
          toast.show("Serie 3 eliminada", { action: { label: "Rehacer", onPress: jest.fn() } })
        );

      it("is not called at 5 s; comes back at 8 s with its 1 s left and is called at 9 s", async () => {
        const onDismiss = jest.fn();
        await setup();
        await showUndoable(onDismiss);
        await passTime(4000);
        await showOver();

        await passTime(1100);
        expect(onDismiss).not.toHaveBeenCalled();

        // The newer toast lasts 4 s: it is closed at 8 s.
        await passTime(2900);
        await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
        expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();

        await passTime(900);
        expect(onDismiss).not.toHaveBeenCalled();

        await passTime(200);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        await passTime(10000);
        expect(onDismiss).toHaveBeenCalledTimes(1);
      });

      it("comes back with its 1 s left when the newer toast times out at 9 s", async () => {
        const onDismiss = jest.fn();
        await setup();
        await showUndoable(onDismiss);
        await passTime(4000);
        await showOver();

        await passTime(5100);
        expect(onDismiss).not.toHaveBeenCalled();
        expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();

        await passTime(1000);
        expect(onDismiss).toHaveBeenCalledTimes(1);
      });

      it("is never called when Undo is pressed after it comes back", async () => {
        const onDismiss = jest.fn();
        const onPress = jest.fn();
        await setup();
        await showUndoable(onDismiss, onPress);
        await passTime(4000);
        await showOver();
        await passTime(4000);
        await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

        await passTime(500);
        await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
        await passTime(60000);

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(onDismiss).not.toHaveBeenCalled();
      });
    });

    // A stream of newer toasts can hold an undo window back, but not forever.
    it("is called 30 s after it was shown at the latest, even while other toasts keep covering it", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);

      for (let s = 1; s < 30; s += 2) {
        await passTime(s === 1 ? 1000 : 2000);
        await act(() => toast.show(`Aviso ${s}`));
      }
      // 29 s: still covered, still pending.
      await passTime(900);
      expect(onDismiss).not.toHaveBeenCalled();

      await passTime(200);
      expect(onDismiss).toHaveBeenCalledTimes(1);
      await passTime(60000);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("is called at once when it is closed itself, after coming back", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);
      await act(() => toast.show("Rutina guardada"));
      await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));
      expect(onDismiss).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Ejercicio eliminado")).toBeNull();
    });

    it("comes back with its action when the toast shown over it goes away first", async () => {
      const onDismiss = jest.fn();
      const onPress = jest.fn();
      await setup();
      await showUndoable(onDismiss, onPress);
      await passTime(1000);
      await act(() => toast.show("Rutina guardada"));
      expect(screen.queryByText("Ejercicio eliminado")).toBeNull();

      // The plain notice times out after three seconds, inside the undo window.
      await passTime(3100);
      expect(screen.queryByText("Rutina guardada")).toBeNull();
      expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
      await passTime(10000);

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onDismiss).not.toHaveBeenCalled();
    });

    it("comes back when the toast shown over it is closed, and is not called by that close", async () => {
      const onDismiss = jest.fn();
      await setup();
      await showUndoable(onDismiss);
      await act(() => toast.show("Rutina guardada"));

      await fireEvent.press(screen.getByRole("button", { name: "Cerrar aviso" }));

      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.getByText("Ejercicio eliminado")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy();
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

    it("is called for each undoable toast at its own time, not when the next one shows", async () => {
      const first = jest.fn();
      const second = jest.fn();
      await setup();
      await showUndoable(first);
      await passTime(1000);
      await showUndoable(second);

      expect(first).not.toHaveBeenCalled();
      expect(second).not.toHaveBeenCalled();
      expect(screen.getAllByRole("button", { name: "Deshacer" })).toHaveLength(1);

      // The second is on screen for its 5 s (1 s to 6 s); the first was paused with 4 s left.
      await passTime(5100);
      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);

      await passTime(3800);
      expect(first).not.toHaveBeenCalled();

      await passTime(200);
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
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
