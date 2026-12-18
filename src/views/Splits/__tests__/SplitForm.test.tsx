import { fireEvent, render, screen } from "@testing-library/react-native";

import { useCreateSplit, useDuplicateSplit, useRenameSplit } from "@/hooks/api/splits";
import type { Split } from "@/hooks/api/splits/queries";
import SplitForm, { type SplitFormMode } from "../SplitForm";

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
// The sheet's input needs a native runtime; here it is the plain one.
jest.mock("@gorhom/bottom-sheet", () => {
  const { FlatList, TextInput } = jest.requireActual("react-native");
  return { __esModule: true, BottomSheetFlatList: FlatList, BottomSheetTextInput: TextInput };
});
jest.mock("@/hooks/api/splits", () => ({
  useCreateSplit: jest.fn(),
  useDuplicateSplit: jest.fn(),
  useRenameSplit: jest.fn(),
}));

const split = { id: "s1", name: "Push/Pull/Legs" } as Split;

const setup = async (mode: SplitFormMode) => {
  const mutation = () => ({ mutate: jest.fn(), isPending: false });
  const create = mutation();
  const rename = mutation();
  const duplicate = mutation();
  (useCreateSplit as jest.Mock).mockReturnValue(create);
  (useRenameSplit as jest.Mock).mockReturnValue(rename);
  (useDuplicateSplit as jest.Mock).mockReturnValue(duplicate);
  await render(
    <SplitForm mode={mode} onBack={jest.fn()} onDone={jest.fn()} showToast={jest.fn()} />
  );
  return { create, rename, duplicate };
};

const nameField = () => screen.getByLabelText("Nombre");

// S3: the name is left to the native field (`defaultValue`, never `value`), so
// typing in the middle of a word keeps the cursor where it is.
describe("SplitForm, name field", () => {
  it("starts empty for a new split, without controlling the field", async () => {
    await setup({ type: "create" });

    expect(nameField().props.value).toBeUndefined();
    expect(nameField().props.defaultValue).toBe("");
  });

  it("starts from the split's name when renaming it", async () => {
    await setup({ type: "rename", split });

    expect(nameField().props.value).toBeUndefined();
    expect(nameField()).toHaveDisplayValue("Push/Pull/Legs");
  });

  it("proposes the copy's name when duplicating", async () => {
    await setup({ type: "duplicate", split });

    expect(nameField().props.value).toBeUndefined();
    expect(nameField()).toHaveDisplayValue("Push/Pull/Legs (copia)");
  });

  it("renames with the name as typed, trimmed", async () => {
    const { rename } = await setup({ type: "rename", split });

    await fireEvent.changeText(nameField(), " PPL ");
    expect(nameField()).toHaveDisplayValue(" PPL ");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar" }));

    expect(rename.mutate).toHaveBeenCalledWith({ id: "s1", name: "PPL" }, expect.anything());
  });

  it("creates with the name typed, also from the keyboard", async () => {
    const { create } = await setup({ type: "create" });

    await fireEvent.changeText(nameField(), "Volumen");
    await fireEvent(nameField(), "submitEditing");

    expect(create.mutate).toHaveBeenCalledWith("Volumen", expect.anything());
  });
});
