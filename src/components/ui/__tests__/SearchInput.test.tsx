import { act, fireEvent, render, screen } from "@testing-library/react-native";

import SearchInput from "../SearchInput";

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

// Free text is left to the native field (`defaultValue`, never `value`), so typing
// in the middle of a word keeps the cursor where it is.
describe("SearchInput", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const field = () => screen.getByLabelText("Buscar");

  it("starts from the given text without controlling the field", async () => {
    await render(<SearchInput value="press" onChangeText={jest.fn()} />);

    expect(field().props.value).toBeUndefined();
    expect(field().props.defaultValue).toBe("press");
    expect(field()).toHaveDisplayValue("press");
  });

  it("hands over what was typed once the person stops typing", async () => {
    const onChangeText = jest.fn();
    await render(<SearchInput onChangeText={onChangeText} />);

    await fireEvent.changeText(field(), "senta");
    expect(field()).toHaveDisplayValue("senta");
    expect(onChangeText).not.toHaveBeenLastCalledWith("senta");

    await act(async () => jest.advanceTimersByTime(300));
    expect(onChangeText).toHaveBeenLastCalledWith("senta");
  });

  it("hands over an empty search when the field is cleared", async () => {
    const onChangeText = jest.fn();
    await render(<SearchInput value="press" onChangeText={onChangeText} />);

    await fireEvent.changeText(field(), "");
    await act(async () => jest.advanceTimersByTime(300));

    expect(onChangeText).toHaveBeenLastCalledWith("");
    expect(field()).toHaveDisplayValue("");
  });
});
