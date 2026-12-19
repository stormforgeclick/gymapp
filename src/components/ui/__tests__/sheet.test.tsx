import { act, render, renderHook } from "@testing-library/react-native";
import { Keyboard } from "react-native";

import { renderTypingSafeSheetBackdrop, useScrollingTapGuard } from "../sheet";

// The theme hook reaches the data layer, which builds the Supabase client on import.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
// The preferences provider reads the device storage, which does not exist under Jest.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

// The real backdrop needs a native runtime; this one only records how it was set up.
const mockBackdropProps: { current: Record<string, unknown> | null } = { current: null };
jest.mock("@gorhom/bottom-sheet", () => ({
  __esModule: true,
  BottomSheetBackdrop: (props: Record<string, unknown>) => {
    mockBackdropProps.current = props;
    return null;
  },
}));

type KeyboardEvent = "keyboardDidShow" | "keyboardDidHide";

/** Captures the keyboard listeners, so the test can open and close the keyboard. */
const fakeKeyboard = (visible = false) => {
  const listeners = new Map<string, () => void>();
  jest.spyOn(Keyboard, "isVisible").mockReturnValue(visible);
  jest.spyOn(Keyboard, "addListener").mockImplementation(((event: KeyboardEvent, listener: () => void) => {
    listeners.set(event, listener);
    return { remove: () => listeners.delete(event) };
  }) as never);
  return {
    emit: (event: KeyboardEvent) => act(() => listeners.get(event)?.()),
    listening: () => listeners.size,
  };
};

afterEach(() => jest.restoreAllMocks());

describe("renderTypingSafeSheetBackdrop", () => {
  const renderBackdrop = () =>
    render(<>{renderTypingSafeSheetBackdrop({ animatedIndex: {}, animatedPosition: {}, style: {} } as never)}</>);

  // S1: a stray tap above the sheet while typing must not throw away the search.
  it("closes the sheet on a tap only while the keyboard is down", async () => {
    const keyboard = fakeKeyboard();
    await renderBackdrop();

    expect(mockBackdropProps.current).toMatchObject({ pressBehavior: "close", opacity: 0.6 });

    await keyboard.emit("keyboardDidShow");
    expect(mockBackdropProps.current!.pressBehavior).toBe("none");

    await keyboard.emit("keyboardDidHide");
    expect(mockBackdropProps.current!.pressBehavior).toBe("close");
  });

  it("does not close on a tap when it opens with the keyboard already up", async () => {
    fakeKeyboard(true);
    await renderBackdrop();

    expect(mockBackdropProps.current!.pressBehavior).toBe("none");
  });

  it("stops listening to the keyboard once it is gone", async () => {
    const keyboard = fakeKeyboard();
    const view = await renderBackdrop();

    await view.unmount();

    expect(keyboard.listening()).toBe(0);
  });
});

describe("useScrollingTapGuard", () => {
  let now = 0;
  beforeEach(() => {
    now = 10_000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
  });

  const setup = async () => (await renderHook(() => useScrollingTapGuard())).result;

  it("lets a tap on a still list through", async () => {
    const guard = await setup();

    guard.current.scrollHandlers.onTouchStart!({} as never);

    expect(guard.current.shouldIgnoreTap()).toBe(false);
  });

  it("ignores taps while the list is dragged", async () => {
    const guard = await setup();

    guard.current.scrollHandlers.onScrollBeginDrag!({} as never);
    now += 5_000;

    expect(guard.current.shouldIgnoreTap()).toBe(true);
  });

  it("ignores taps while the list still slides after a fling", async () => {
    const guard = await setup();

    guard.current.scrollHandlers.onScrollBeginDrag!({} as never);
    guard.current.scrollHandlers.onScrollEndDrag!({} as never);
    guard.current.scrollHandlers.onMomentumScrollBegin!({} as never);
    now += 16;
    guard.current.scrollHandlers.onScroll!({} as never);

    expect(guard.current.shouldIgnoreTap()).toBe(true);
  });

  // S1: on Android the finger that stops a fling also "taps" the row under it.
  it("ignores the tap of the finger that stopped the list, however long it is held", async () => {
    const guard = await setup();

    guard.current.scrollHandlers.onMomentumScrollBegin!({} as never);
    now += 20;
    guard.current.scrollHandlers.onTouchStart!({} as never);
    guard.current.scrollHandlers.onMomentumScrollEnd!({} as never);
    now += 600;

    expect(guard.current.shouldIgnoreTap()).toBe(true);
  });

  it("lets the next tap through once the list has stopped", async () => {
    const guard = await setup();

    guard.current.scrollHandlers.onMomentumScrollBegin!({} as never);
    guard.current.scrollHandlers.onTouchStart!({} as never);
    guard.current.scrollHandlers.onMomentumScrollEnd!({} as never);
    now += 1_000;
    guard.current.scrollHandlers.onTouchStart!({} as never);

    expect(guard.current.shouldIgnoreTap()).toBe(false);
  });

  it("keeps the same functions between renders, so memoized rows don't redraw", async () => {
    const hook = await renderHook(() => useScrollingTapGuard());
    const first = hook.result.current;

    await hook.rerender({});

    expect(hook.result.current.shouldIgnoreTap).toBe(first.shouldIgnoreTap);
    expect(hook.result.current.scrollHandlers).toBe(first.scrollHandlers);
  });
});
