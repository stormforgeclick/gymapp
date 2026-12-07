import { useCallback, useState } from "react";

/**
 * Which row of a list has an operation in flight and which rows failed.
 *
 * `begin`, `succeed`, `fail` and `clearError` keep their identity for as long as the
 * component lives, so they can be handed to every row of a long list without making the
 * rows draw again each time the state changes. They only use functional updates for that
 * reason; `isActive` and `errorFor` do read the state, and change with it.
 */
export function useRowMutationState<K extends string = string>() {
  const [activeId, setActiveId] = useState<K | null>(null);
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});

  const begin = useCallback((id: K) => setActiveId(id), []);

  const succeed = useCallback((id: K) => {
    setActiveId((prev) => (prev === id ? null : prev));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const fail = useCallback((id: K, msg: string) => {
    setActiveId((prev) => (prev === id ? null : prev));
    setErrors((prev) => ({ ...prev, [id]: msg }));
  }, []);

  const clearError = useCallback(
    (id: K) =>
      setErrors((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      }),
    []
  );

  const isActive = (id: K) => activeId === id;
  const errorFor = (id: K): string | null => errors[id] ?? null;

  return { begin, succeed, fail, clearError, isActive, errorFor };
}
