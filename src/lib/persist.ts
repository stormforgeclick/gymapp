import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";

/** Where the saved cache lives in the phone's storage. */
export const PERSIST_KEY = "gymbro.queryCache";

/** Change it when what is saved changes shape: an older save is then dropped. */
export const PERSIST_BUSTER = "workout-offline-2";

/**
 * A save is never dropped for its age: it holds the changes logged offline, which
 * must reach the database however long the phone stays without connection. It is
 * small (the open workout, those changes, and Home's routines and splits) and
 * `PERSIST_BUSTER` drops one of an older shape. Adding Home's lists did not change
 * the shape: an older save simply has none, so the buster stays. The saved queries stay in memory as long (their `gcTime`).
 */
export const PERSIST_MAX_AGE = Infinity;

/**
 * Saves part of the React Query cache on the phone, so a workout, the changes
 * not yet uploaded and Home's routines survive closing the app. What is saved is decided by
 * `QueryProvider`.
 */
export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: PERSIST_KEY,
  // At most one write per quarter second (the default is a second), so a set
  // typed just before the app is closed is still saved. What is saved is small.
  throttleTime: 250,
});
