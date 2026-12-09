import { render, screen, userEvent } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";

import { makeSet } from "@/test-utils/factories";
import SetRow from "../SetRow";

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

// The vibration motor is native; the test only checks that a tap is felt.
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm", Virtual_Key: "virtual-key" },
}));

const setup = (props: Partial<React.ComponentProps<typeof SetRow>> = {}) =>
  render(
    <SetRow
      set={makeSet()}
      number={1}
      placeholderReps={null}
      previous={null}
      onChange={jest.fn()}
      {...props}
    />
  );

describe("SetRow", () => {
  beforeEach(() => (Haptics.impactAsync as jest.Mock).mockClear());

  describe("marking a set done", () => {
    const doneLabel = "Serie 1 hecha";

    it("gives a light tap when the set becomes done", async () => {
      const onChange = jest.fn();
      await setup({ set: makeSet({ completed: false }), onChange });

      await userEvent.setup().press(screen.getByLabelText(doneLabel));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ completed: true }));
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
      expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    });

    // The hint now shows the whole range; "did what I planned" still saves the minimum.
    it("saves the planned minimum when the reps were left empty", async () => {
      const onChange = jest.fn();
      await setup({
        set: makeSet({ completed: false, reps: null }),
        placeholderReps: 8,
        placeholderMaxReps: 12,
        onChange,
      });

      await userEvent.setup().press(screen.getByLabelText(doneLabel));

      expect(onChange).toHaveBeenCalledWith({ completed: true, reps: 8 });
    });

    it("stays still when a done set is unchecked", async () => {
      const onChange = jest.fn();
      await setup({ set: makeSet({ completed: true }), onChange });

      await userEvent.setup().press(screen.getByLabelText(doneLabel));

      expect(onChange).toHaveBeenCalledWith({ completed: false });
      expect(Haptics.impactAsync).not.toHaveBeenCalled();
    });
  });

  it("shows the set number as plain text, not as a button", async () => {
    await setup({ number: 3 });

    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  describe("last time", () => {
    const copyLabel = "Copiar la vez pasada en la serie 1: 80×8";

    it("shows what was done last time", async () => {
      await setup({ previous: { weight: 80, reps: 8 } });

      expect(screen.getByText("80×8")).toBeTruthy();
      expect(screen.getByRole("button", { name: copyLabel })).toBeTruthy();
    });

    it("copies only the weight and reps when pressed", async () => {
      const onChange = jest.fn();
      await setup({
        set: makeSet({ completed: false }),
        previous: { weight: 80, reps: 8 },
        onChange,
      });

      await userEvent.setup().press(screen.getByLabelText(copyLabel));

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith({ weight: 80, reps: 8 });
    });

    it("copies a last time without weight as no weight", async () => {
      const onChange = jest.fn();
      await setup({ previous: { weight: null, reps: 12 }, onChange });

      await userEvent
        .setup()
        .press(screen.getByLabelText("Copiar la vez pasada en la serie 1: ×12"));

      expect(onChange).toHaveBeenCalledWith({ weight: null, reps: 12 });
    });

    it("shows a dash and no button when there is nothing from last time", async () => {
      await setup({ previous: null });

      expect(screen.getByText("—")).toBeTruthy();
      expect(screen.getByLabelText("Serie 1: sin datos de la vez pasada")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /vez pasada/ })).toBeNull();
    });

    it("shows the copied values in the inputs once the set has them", async () => {
      const onChange = jest.fn();
      const previous = { weight: 80, reps: 8 };
      const { rerender } = await setup({ previous, onChange });

      await userEvent.setup().press(screen.getByLabelText(copyLabel));
      const patch = onChange.mock.calls[0][0];

      await rerender(
        <SetRow
          set={makeSet(patch)}
          number={1}
          placeholderReps={null}
          previous={previous}
          onChange={onChange}
        />
      );

      expect(screen.getByLabelText("Peso de la serie 1, en kilogramos")).toHaveDisplayValue("80");
      expect(screen.getByLabelText("Repeticiones de la serie 1")).toHaveDisplayValue("8");
    });
  });
});
