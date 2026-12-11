import {
  type DehydrateOptions,
  type Mutation,
  type MutationOptions,
  onlineManager,
  type QueryClient,
} from "@tanstack/react-query";

import { DiscardedWorkoutError, isTransientError, SignedOutError } from "@/lib/errors";
import { type ErrorContext, reportError } from "@/lib/report";
import { supabase } from "@/lib/supabase";
import { appendSet, applySetPatch, removeSet, restoredPosition } from "./cache";
import {
  type ActiveWorkout,
  addWorkoutExercise,
  addWorkoutSet,
  deleteWorkoutSet,
  swapWorkoutExercise,
  updateWorkoutSet,
  type WorkoutExercise,
  type WorkoutSet,
  type SavedSet,
  type WorkoutSetPatch,
} from "./queries";

/**
 * What is logged during a workout works without connection: each change is shown
 * at once, waits (paused) while offline, is saved on the phone with the cache
 * (see `QueryProvider`) and is sent once there is a connection, in order.
 *
 * For a change to be sent after the app was closed, everything it needs travels
 * in its variables (the workout, the ids) and its functions are registered on the
 * client by key (`registerWorkoutOffline`), not only in the hook that started it.
 */

/** The changes of one workout run one at a time, in the order they were made. */
export const workoutScope = (workoutId: string) => ({ id: `workout:${workoutId}` });

const MUTATION_ROOT = "workout";

export const workoutMutationKeys = {
  updateSet: [MUTATION_ROOT, "updateSet"],
  addSet: [MUTATION_ROOT, "addSet"],
  deleteSet: [MUTATION_ROOT, "deleteSet"],
  restoreSet: [MUTATION_ROOT, "restoreSet"],
  addExercise: [MUTATION_ROOT, "addExercise"],
  swapExercise: [MUTATION_ROOT, "swapExercise"],
} as const;

/** A check carries the moment it was made in `patch.completed_at` (see `withCompletedAt`). */
export type UpdateSetVariables = { workoutId: string; setId: string; patch: WorkoutSetPatch };
export type AddSetVariables = {
  workoutId: string;
  workoutExerciseId: string;
  /** Made on the phone, so later changes can point at the set before it is saved. */
  id: string;
  position: number;
  weight: number | null;
  reps: number | null;
};
export type DeleteSetVariables = { workoutId: string; setId: string };
export type RestoreSetVariables = {
  workoutId: string;
  workoutExerciseId: string;
  /** The id the set comes back with. */
  id: string;
  /** The set as it was when it was deleted. */
  set: WorkoutSet;
};
export type AddExerciseVariables = { workoutId: string; gymbroExerciseId: string; id: string };
export type SwapExerciseVariables = {
  workoutId: string;
  workoutExerciseId: string;
  gymbroExerciseId: string;
};

/** The cached exercises of a workout, in every language they were read in. */
const exercisesOf = (workoutId: string) => ({ queryKey: ["workoutExercises", workoutId] });

/** What a set edit replaced, to put back if the edit is refused. */
export type EditContext = { before: { setId: string; values: WorkoutSetPatch } | null };
/** The set a delete took off the table, to bring back if the delete is refused. */
export type DeleteContext = { removed: { workoutExerciseId: string; set: WorkoutSet } | null };

/** Shows a change in every cached language of the workout. */
async function showChange(
  qc: QueryClient,
  workoutId: string,
  edit: (exercises: WorkoutExercise[]) => WorkoutExercise[]
) {
  const filters = exercisesOf(workoutId);
  await qc.cancelQueries(filters);
  qc.setQueriesData<WorkoutExercise[]>(filters, (data) => data && edit(data));
}

const isWorkoutMutation = (mutation: Mutation) =>
  mutation.options.mutationKey?.[0] === MUTATION_ROOT;

/** A change of this workout, whatever its state. */
export const isWorkoutChange = (workoutId: string) => (mutation: Mutation) =>
  isWorkoutMutation(mutation) && mutation.options.scope?.id === workoutScope(workoutId).id;

/** A change of this workout still waiting or on its way, counted for the sync indicator. */
export const isPendingWorkoutChange = (workoutId: string) => (mutation: Mutation) =>
  isWorkoutChange(workoutId)(mutation) && mutation.state.status === "pending";

/** The workout changes of each client that waited, and the workouts with one not yet read again. */
const waitedChanges = new WeakMap<
  QueryClient,
  { changes: WeakSet<Mutation>; workouts: Set<string | undefined> }
>();

/**
 * Whether a workout change waited: it was paused (offline, or behind another
 * change of the workout), tried again, or restored from the phone after a
 * restart. One saved or refused at once while online did not.
 */
export const hasWaited = (qc: QueryClient, mutation: Mutation) =>
  waitedChanges.get(qc)?.changes.has(mutation) ?? false;

/**
 * Marks the workout changes that wait (see `hasWaited`). The ones already pending
 * when it starts count as waiting: they were queued before, or restored from the
 * phone. Watching a client twice does nothing.
 */
export function watchWaitedChanges(qc: QueryClient) {
  if (waitedChanges.has(qc)) return;
  const waited = { changes: new WeakSet<Mutation>(), workouts: new Set<string | undefined>() };
  waitedChanges.set(qc, waited);
  const mark = (mutation: Mutation) => {
    waited.changes.add(mutation);
    waited.workouts.add(mutation.options.scope?.id);
  };
  const cache = qc.getMutationCache();
  cache
    .getAll()
    .filter((mutation) => isWorkoutMutation(mutation) && mutation.state.status === "pending")
    .forEach(mark);
  cache.subscribe((event) => {
    if (event.type !== "added" && event.type !== "updated") return;
    // A refusal counts as a failure too; it does not make the change one that waited.
    if (event.type === "updated" && event.action.type === "error") return;
    const { mutation } = event;
    if (!isWorkoutMutation(mutation)) return;
    if (
      mutation.state.isPaused ||
      mutation.state.failureCount > 0 ||
      (event.type === "added" && mutation.state.status === "pending")
    ) {
      mark(mutation);
    }
  });
}

/**
 * Once the last change of the workout is done, its exercises are read again if
 * one of the changes waited (see `hasWaited`): a read made meanwhile (on
 * reconnecting, on opening the app) may show the database from before the queue
 * went through. They are read again after a refusal too: then only the database
 * can be trusted. A change saved at once while online already shows what the
 * database has, so it reads nothing.
 */
function refreshWhenDone(qc: QueryClient, workoutId: string, refused = false) {
  if (qc.isMutating({ predicate: isWorkoutChange(workoutId) }) > 1) return;
  const waited = waitedChanges.get(qc)?.workouts.delete(workoutScope(workoutId).id) ?? false;
  return waited || refused ? qc.invalidateQueries(exercisesOf(workoutId)) : undefined;
}

/**
 * A failure that can pass (no connection, a server error for a moment, no
 * session) is tried again; offline the change waits for the connection. A
 * refusal of the database is final.
 */
const retry = (_failureCount: number, error: unknown) => isTransientError(error);

/** The workouts discarded on each client, whose changes are no longer sent. */
const discardedWorkouts = new WeakMap<QueryClient, Set<string>>();

/**
 * A change of the workout is sent only with a session; without one it waits (see
 * `retry`). A change of a discarded workout is not sent: one that was being tried
 * again when the workout was discarded stops there (see `dropWorkoutMutations`).
 */
const withSession =
  <TVariables extends { workoutId: string }, TData>(
    qc: QueryClient,
    send: (variables: TVariables) => Promise<TData>
  ) =>
  async (variables: TVariables) => {
    if (discardedWorkouts.get(qc)?.has(variables.workoutId)) throw new DiscardedWorkoutError();
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new SignedOutError();
    return send(variables);
  };

/** The first cached copy of the workout's exercises, in whatever language. */
const cachedExercises = (qc: QueryClient, workoutId: string) =>
  qc.getQueriesData<WorkoutExercise[]>(exercisesOf(workoutId)).find(([, data]) => data)?.[1];

const findSet = (qc: QueryClient, workoutId: string, setId: string) => {
  for (const exercise of cachedExercises(qc, workoutId) ?? []) {
    const set = exercise.sets.find((other) => other.id === setId);
    if (set) return { workoutExerciseId: exercise.id, set };
  }
  return null;
};

/** The changes of the workout queued after the one with that context, still waiting. */
const queuedAfter = (qc: QueryClient, workoutId: string, context: object) => {
  const queue = qc.getMutationCache().findAll({ predicate: isPendingWorkoutChange(workoutId) });
  const at = queue.findIndex((mutation) => mutation.state.context === context);
  return at === -1 ? [] : queue.slice(at + 1);
};

type SetField = keyof WorkoutSetPatch;

/** The changes of the workout still waiting that edit or delete that set. */
const pendingChangesOfSet = (qc: QueryClient, workoutId: string, setId: string) =>
  qc
    .getMutationCache()
    .findAll({ predicate: isPendingWorkoutChange(workoutId) })
    .filter((mutation) => (mutation.state.variables as Partial<UpdateSetVariables>)?.setId === setId);

/**
 * Shows the values of a set that the database now holds (put back after a
 * refusal, or as it saved them), where no later change took over. The changes
 * run in order, so the ones after it (`later`) are still waiting: a later edit of
 * the same field (or a later delete of the set) takes the value over as the one
 * to put back if it is refused in turn, and the table keeps showing the later
 * value. A snapshot of the whole table would bring back values of other changes.
 */
function handOver(
  qc: QueryClient,
  workoutId: string,
  setId: string,
  values: WorkoutSetPatch,
  later: Mutation[]
) {
  const show: Record<string, unknown> = {};

  for (const field of Object.keys(values) as SetField[]) {
    const value = values[field];
    const next = later.find((mutation) => {
      const key = mutation.options.mutationKey?.[1];
      const variables = mutation.state.variables as Partial<UpdateSetVariables> | undefined;
      if (variables?.setId !== setId) return false;
      if (key === "deleteSet") return true;
      return key === "updateSet" && !!variables.patch && field in variables.patch;
    });
    const nextContext = next?.state.context as Partial<EditContext & DeleteContext> | undefined;
    if (nextContext?.before) {
      (nextContext.before.values as Record<string, unknown>)[field] = value;
    } else if (nextContext?.removed) {
      (nextContext.removed.set as Record<string, unknown>)[field] = value;
    } else if (!next) {
      show[field] = value;
    }
  }

  if (Object.keys(show).length > 0) {
    qc.setQueriesData<WorkoutExercise[]>(
      exercisesOf(workoutId),
      (data) => data && applySetPatch(data, setId, show as WorkoutSetPatch)
    );
  }
}

/** Puts back what a refused edit replaced (see `handOver`). */
function putBackEdit(qc: QueryClient, workoutId: string, context: EditContext | undefined) {
  const before = context?.before;
  if (!context || !before) return;
  handOver(qc, workoutId, before.setId, before.values, queuedAfter(qc, workoutId, context));
}

/** The values of a set as the database saved them; the fields it did not answer are left out. */
const savedValues = (saved: Partial<WorkoutSetPatch>): WorkoutSetPatch =>
  Object.fromEntries(
    (["weight", "reps", "completed", "completed_at"] as const)
      .filter((field) => saved[field] !== undefined)
      .map((field) => [field, saved[field]])
  );

/**
 * Shows a saved set as the database keeps it (a weight of 82.555 is kept as
 * 82.56), without reading the whole workout again. A later change of the same
 * field still waiting wins on screen and takes the saved value over as the one
 * to put back (see `handOver`).
 */
const showSaved = (
  qc: QueryClient,
  workoutId: string,
  setId: string,
  saved: Partial<WorkoutSetPatch>,
  later: Mutation[]
) => handOver(qc, workoutId, setId, savedValues(saved), later);

/**
 * Starts watching which changes of the client wait (`watchWaitedChanges`) before a
 * set change is built, so even one paused as it starts is seen. It adds no option.
 */
const watched = (qc: QueryClient) => {
  watchWaitedChanges(qc);
  return {};
};

export const workoutMutations = {
  updateSet: (qc: QueryClient): MutationOptions<SavedSet, Error, UpdateSetVariables, EditContext> => ({
    ...watched(qc),
    mutationKey: workoutMutationKeys.updateSet,
    mutationFn: withSession(qc, ({ setId, patch }: UpdateSetVariables) => updateWorkoutSet(setId, patch)),
    onMutate: async ({ workoutId, setId, patch }) => {
      const found = findSet(qc, workoutId, setId);
      const values = found
        ? (Object.fromEntries(
            (Object.keys(patch) as SetField[]).map((field) => [field, found.set[field]])
          ) as WorkoutSetPatch)
        : null;
      await showChange(qc, workoutId, (data) => applySetPatch(data, setId, patch));
      return { before: values ? { setId, values } : null };
    },
    onSuccess: (saved, { workoutId, setId }, context) =>
      showSaved(qc, workoutId, setId, saved, queuedAfter(qc, workoutId, context)),
    onError: (_error, { workoutId }, context) => putBackEdit(qc, workoutId, context),
    onSettled: (_data, error, { workoutId }) => refreshWhenDone(qc, workoutId, !!error),
    retry,
  }),

  /**
   * The new set is on the table at once, with the id it will be saved with. Once
   * saved, it shows what the database kept. Every change of a new set comes after
   * it, so any one still waiting is later.
   */
  addSet: (qc: QueryClient): MutationOptions<WorkoutSet, Error, AddSetVariables> => ({
    ...watched(qc),
    mutationKey: workoutMutationKeys.addSet,
    mutationFn: withSession(qc, ({ id, workoutExerciseId, position, weight, reps }: AddSetVariables) =>
      addWorkoutSet({ id, workoutExerciseId, position, weight, reps })
    ),
    onMutate: ({ workoutId, workoutExerciseId, id, position, weight, reps }) =>
      showChange(qc, workoutId, (data) =>
        appendSet(data, workoutExerciseId, {
          id,
          position,
          weight,
          reps,
          completed: false,
          completed_at: null,
          target_min_reps: null,
          target_max_reps: null,
        })
      ),
    onSuccess: (saved, { workoutId, id }) =>
      showSaved(qc, workoutId, id, saved, pendingChangesOfSet(qc, workoutId, id)),
    // Only this set leaves: the other rows keep what later changes show.
    onError: (_error, { workoutId, id }) =>
      qc.setQueriesData<WorkoutExercise[]>(
        exercisesOf(workoutId),
        (data) => data && removeSet(data, id)
      ),
    onSettled: (_data, error, { workoutId }) => refreshWhenDone(qc, workoutId, !!error),
    retry,
  }),

  deleteSet: (qc: QueryClient): MutationOptions<void, Error, DeleteSetVariables, DeleteContext> => ({
    ...watched(qc),
    mutationKey: workoutMutationKeys.deleteSet,
    mutationFn: withSession(qc, ({ setId }: DeleteSetVariables) => deleteWorkoutSet(setId)),
    onMutate: async ({ workoutId, setId }) => {
      const removed = findSet(qc, workoutId, setId);
      await showChange(qc, workoutId, (data) => removeSet(data, setId));
      // A copy: a refused edit queued before it may correct what comes back.
      return { removed: removed && { ...removed, set: { ...removed.set } } };
    },
    // The set comes back to its row, with what it had (or what a refused edit put back).
    onError: (_error, { workoutId }, context) => {
      const removed = context?.removed;
      if (!removed) return;
      qc.setQueriesData<WorkoutExercise[]>(
        exercisesOf(workoutId),
        (data) =>
          data &&
          (data.some((exercise) => exercise.sets.some((set) => set.id === removed.set.id))
            ? data
            : appendSet(data, removed.workoutExerciseId, removed.set))
      );
    },
    onSettled: (_data, error, { workoutId }) => refreshWhenDone(qc, workoutId, !!error),
    retry,
  }),

  /**
   * Brings back a set that was just deleted, with the weight, reps, done mark
   * and time it was checked that it had. It is saved again (the delete is real), so it can fail, for example
   * when the workout was finished in the meantime.
   */
  restoreSet: (qc: QueryClient): MutationOptions<WorkoutSet, Error, RestoreSetVariables> => ({
    ...watched(qc),
    mutationKey: workoutMutationKeys.restoreSet,
    mutationFn: withSession(qc, ({ workoutId, workoutExerciseId, id, set }: RestoreSetVariables) => {
      // Read now, not when it was deleted: the person may have added a set since.
      const remaining =
        cachedExercises(qc, workoutId)
          ?.find((exercise) => exercise.id === workoutExerciseId)
          ?.sets.filter((other) => other.id !== id) ?? [];

      return addWorkoutSet({
        id,
        workoutExerciseId,
        position: restoredPosition(remaining, set),
        weight: set.weight,
        reps: set.reps,
        completed: set.completed,
        completed_at: set.completed_at ?? null,
      });
    }),
    onSuccess: (created, { workoutId, workoutExerciseId, set }) => {
      // The planned reps belong to a position, so they only come back with the set
      // when it landed on the position it had.
      const restored =
        created.position === set.position
          ? { ...created, target_min_reps: set.target_min_reps, target_max_reps: set.target_max_reps }
          : created;

      qc.setQueriesData<WorkoutExercise[]>(exercisesOf(workoutId), (data) =>
        data && !data.some((exercise) => exercise.sets.some((other) => other.id === created.id))
          ? appendSet(data, workoutExerciseId, restored)
          : data
      );
      return refreshWhenDone(qc, workoutId);
    },
    retry,
  }),

  /**
   * Adds an exercise to this workout only (the routine stays the same) and
   * answers its id. It resolves once the workout's exercises are read again, so
   * the new one is already in the cache for the screen to show.
   */
  addExercise: (qc: QueryClient): MutationOptions<string, Error, AddExerciseVariables> => ({
    mutationKey: workoutMutationKeys.addExercise,
    mutationFn: withSession(qc, ({ workoutId, gymbroExerciseId, id }: AddExerciseVariables) =>
      addWorkoutExercise(workoutId, gymbroExerciseId, id)
    ),
    onSuccess: (_id, { workoutId }) => qc.invalidateQueries(exercisesOf(workoutId)),
    retry,
  }),

  /**
   * Swaps the exercise of one row of this workout only. The row keeps its sets
   * and their planned reps; the exercises are read again once it is saved.
   */
  swapExercise: (qc: QueryClient): MutationOptions<void, Error, SwapExerciseVariables> => ({
    mutationKey: workoutMutationKeys.swapExercise,
    mutationFn: withSession(qc, ({ workoutExerciseId, gymbroExerciseId }: SwapExerciseVariables) =>
      swapWorkoutExercise(workoutExerciseId, gymbroExerciseId)
    ),
    onSuccess: (_data, { workoutId }) => qc.invalidateQueries(exercisesOf(workoutId)),
    retry,
  }),
};

/**
 * After this many failures in a row a change is stuck: it is still tried again
 * (holding it is safer than dropping it), but the screen says so
 * (`useWorkoutSync`) and it is reported once.
 */
export const STUCK_AFTER_FAILURES = 5;

/** What can be told of a failure without what was typed: its code and HTTP status. */
function failureDetails(error: unknown): Pick<ErrorContext, "code" | "status"> {
  const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown };
  return {
    ...(typeof code === "string" && code !== "" ? { code } : {}),
    ...(typeof status === "number" ? { status } : {}),
  };
}

/** The failures in a row of each change that count toward stuck (see `watchWorkoutFailures`). */
const consecutiveFailures = new WeakMap<Mutation, number>();
const watchedClients = new WeakSet<QueryClient>();

/** Whether a change failed `STUCK_AFTER_FAILURES` times in a row while online and signed in. */
export const isStuckWorkoutChange = (mutation: Mutation) =>
  (consecutiveFailures.get(mutation) ?? 0) >= STUCK_AFTER_FAILURES;

/**
 * Counts the failures in a row of each workout change, and reports once a change
 * that reaches `STUCK_AFTER_FAILURES`. Only failures of the server or the network
 * while online count: a try made signed out (`SignedOutError`) is waiting for a
 * session, not a problem of the server, so it starts the count again; a failure
 * while offline is left out (offline the change is paused). Only the key, the
 * count and the code or status are sent, never the values of the sets. Watching
 * a client twice does nothing.
 */
export function watchWorkoutFailures(qc: QueryClient) {
  if (watchedClients.has(qc)) return;
  watchedClients.add(qc);
  const reported = new WeakSet<Mutation>();
  qc.getMutationCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "failed") return;
    const { mutation } = event;
    const { error } = event.action;
    if (!isWorkoutMutation(mutation)) return;
    if (error instanceof SignedOutError) {
      consecutiveFailures.set(mutation, 0);
      return;
    }
    if (!onlineManager.isOnline()) return;
    const count = (consecutiveFailures.get(mutation) ?? 0) + 1;
    consecutiveFailures.set(mutation, count);
    if (count < STUCK_AFTER_FAILURES || reported.has(mutation)) return;
    reported.add(mutation);
    reportError(new Error("A workout change keeps failing"), {
      source: "sync",
      key: mutation.options.mutationKey,
      failureCount: count,
      ...failureDetails(error),
    });
  });
}

/**
 * Registers the workout changes on the client by key, so one saved on the phone
 * can be sent after the app restarts, when no screen has started it. The workout
 * kept on the phone stays in memory as long as the save is kept (`gcTime`).
 */
export function registerWorkoutOffline(qc: QueryClient, { gcTime }: { gcTime: number }) {
  qc.setMutationDefaults(workoutMutationKeys.updateSet, workoutMutations.updateSet(qc));
  qc.setMutationDefaults(workoutMutationKeys.addSet, workoutMutations.addSet(qc));
  qc.setMutationDefaults(workoutMutationKeys.deleteSet, workoutMutations.deleteSet(qc));
  qc.setMutationDefaults(workoutMutationKeys.restoreSet, workoutMutations.restoreSet(qc));
  qc.setMutationDefaults(workoutMutationKeys.addExercise, workoutMutations.addExercise(qc));
  qc.setMutationDefaults(workoutMutationKeys.swapExercise, workoutMutations.swapExercise(qc));
  qc.setQueryDefaults(["activeWorkout"], { gcTime });
  qc.setQueryDefaults(["workoutExercises"], { gcTime });
  watchWorkoutFailures(qc);
  // Before the saved changes are read back, so they count as waiting.
  watchWaitedChanges(qc);
}

/**
 * What is saved on the phone: the open workout, its exercises, and the changes
 * not yet saved, waiting or on their way (sending them again is safe: new rows
 * carry their id). Nothing else.
 */
export const workoutDehydrateOptions = (qc: QueryClient): DehydrateOptions => ({
  shouldDehydrateMutation: (mutation) =>
    isWorkoutMutation(mutation) && mutation.state.status === "pending",
  shouldDehydrateQuery: (query) => {
    if (query.state.status !== "success") return false;
    const [root, workoutId] = query.queryKey;
    if (root === "activeWorkout") return true;
    return (
      root === "workoutExercises" &&
      workoutId === qc.getQueryData<ActiveWorkout | null>(["activeWorkout"])?.id
    );
  },
});

/**
 * Sends the workout changes restored from the phone. One that was on its way when
 * the app closed is not marked as paused, so `resumePausedMutations` alone would
 * skip it. Offline they wait for the connection; the scope keeps their order.
 */
export const resumeWorkoutMutations = (qc: QueryClient) =>
  Promise.all(
    qc
      .getMutationCache()
      .getAll()
      .filter((mutation) => isWorkoutMutation(mutation) && mutation.state.status === "pending")
      .map((mutation) => mutation.continue().catch(() => undefined))
  );

/**
 * Forgets the changes of a workout once it is discarded, so none is sent after
 * it. A change being tried again at that moment is out of the cache but still
 * runs; it stops before sending (see `withSession`).
 */
export function dropWorkoutMutations(qc: QueryClient, workoutId: string) {
  const discarded = discardedWorkouts.get(qc) ?? new Set<string>();
  discarded.add(workoutId);
  discardedWorkouts.set(qc, discarded);
  const cache = qc.getMutationCache();
  cache.findAll({ predicate: isPendingWorkoutChange(workoutId) }).forEach((mutation) => cache.remove(mutation));
}
