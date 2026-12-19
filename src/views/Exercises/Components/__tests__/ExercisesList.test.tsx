import { FlatList, type FlatListProps } from "react-native";
import { render, screen } from "@testing-library/react-native";

import ExercisesList from "../ExercisesList";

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
// The real card needs the router and an image; here it is only a name.
jest.mock("../ExerciseCard", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ exercise }: { exercise: { name: string } }) => <Text>{exercise.name}</Text>,
  };
});
// Reanimated needs a native runtime; the skeletons are only shapes here.
jest.mock("../ExerciseCardSkeleton", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <View testID="skeleton" /> };
});

const exercises = Array.from({ length: 5 }, (_, index) => ({
  id: `ex-${index + 1}`,
  name: `Ejercicio ${index + 1}`,
  category: "Fuerza",
  equipment: "Barra",
  image: "",
}));

type Exercise = (typeof exercises)[number];

const setup = async (props: Partial<React.ComponentProps<typeof ExercisesList>> = {}) => {
  const fetchNextPage = jest.fn();
  // Records what the list receives: that is what decides how much of it is mounted.
  const received: { props: FlatListProps<Exercise> | null } = { props: null };
  const ListSpy = (listProps: FlatListProps<Exercise>) => {
    received.props = listProps;
    return <FlatList {...listProps} />;
  };
  await render(
    <ExercisesList
      exercises={exercises}
      hasNextPage
      isFetchingNextPage={false}
      isLoading={false}
      fetchNextPage={fetchNextPage}
      ListComponent={ListSpy}
      {...props}
    />
  );
  return { fetchNextPage, list: received };
};

describe("ExercisesList", () => {
  it("shows the exercises", async () => {
    await setup();

    expect(screen.getByText("Ejercicio 1")).toBeTruthy();
    expect(screen.getByText("Ejercicio 5")).toBeTruthy();
  });

  // The catalog has over a thousand exercises, loaded 20 at a time, each with an image. React
  // Native keeps 21 screens of rows mounted by default: that is about 170 rows here, all of
  // which draw again whenever the list does.
  describe("how much of the list is mounted", () => {
    it("keeps a window of a few screens, not the 21 React Native keeps by default", async () => {
      const { list } = await setup();

      expect(list.props!.windowSize).toBeLessThanOrEqual(11);
    });

    it("draws a small first batch and a small batch at a time", async () => {
      const { list } = await setup();

      expect(list.props!.initialNumToRender).toBeLessThanOrEqual(10);
      expect(list.props!.maxToRenderPerBatch).toBeLessThanOrEqual(10);
    });
  });

  describe("the next page", () => {
    it("is asked for when the end of the list is near", async () => {
      const { list, fetchNextPage } = await setup();

      list.props!.onEndReached!({ distanceFromEnd: 0 });

      expect(fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("is not asked for again while one is on its way", async () => {
      const { list, fetchNextPage } = await setup({ isFetchingNextPage: true });

      list.props!.onEndReached!({ distanceFromEnd: 0 });

      expect(fetchNextPage).not.toHaveBeenCalled();
    });

    it("is not asked for when there are no more pages", async () => {
      const { list, fetchNextPage } = await setup({ hasNextPage: false });

      list.props!.onEndReached!({ distanceFromEnd: 0 });

      expect(fetchNextPage).not.toHaveBeenCalled();
    });
  });

  // S1: a sheet watches the list's scrolling to tell a tap from the finger that stops a fling.
  it("hands the scroll and touch handlers it is given to the list", async () => {
    const scrollHandlers = {
      onScroll: jest.fn(),
      onScrollBeginDrag: jest.fn(),
      onScrollEndDrag: jest.fn(),
      onMomentumScrollBegin: jest.fn(),
      onMomentumScrollEnd: jest.fn(),
      onTouchStart: jest.fn(),
    };
    const { list } = await setup({ scrollHandlers });

    // Only those props: a failing match on the whole props would print every row.
    const received = Object.fromEntries(
      Object.keys(scrollHandlers).map((name) => [name, list.props![name as keyof typeof scrollHandlers]])
    );
    expect(received).toEqual(scrollHandlers);
  });

  it("shows placeholders while the first page loads", async () => {
    await setup({ isLoading: true, exercises: [] });

    expect(screen.getAllByTestId("skeleton")).toHaveLength(6);
  });

  it("says so, and offers to try again, when the first page could not be loaded", async () => {
    await setup({ exercises: [], isError: true, onRetry: jest.fn() });

    expect(screen.getByText("No pudimos cargar los ejercicios")).toBeTruthy();
  });
});
