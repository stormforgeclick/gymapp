import {
  AUTO_FINISH_AFTER_MS,
  afterFinish,
  editSessionsKey,
  finishOutcome,
  isIdle,
  onRoutineEdit,
  parseSessions,
  recordChange,
  reportRoutineEdit,
  requestFinish,
  routineOfExercise,
  serializeSessions,
  sessionsToFinish,
  splitOfRoutine,
  type EditSession,
} from "../splitEditing";

const T0 = 1_000_000;

const session = (overrides: Partial<EditSession> = {}): EditSession => ({
  splitId: "s1",
  routineIds: ["r1"],
  startedAt: T0,
  lastChangeAt: T0,
  finishRequested: false,
  ...overrides,
});

// S2, S7: the session starts with the first change and records which routines changed.
describe("recordChange", () => {
  it("starts a session for the split on its first change", () => {
    expect(recordChange({}, "s1", "r1", T0)).toEqual({ s1: session() });
  });

  it("adds each routine once and moves the last change", () => {
    let sessions = recordChange({}, "s1", "r1", T0);
    sessions = recordChange(sessions, "s1", "r2", T0 + 10);
    sessions = recordChange(sessions, "s1", "r1", T0 + 20);
    expect(sessions.s1).toEqual(
      session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 20 })
    );
  });

  it("counts a change without a routine (the split itself) and keeps others apart", () => {
    const sessions = recordChange({ s2: session({ splitId: "s2" }) }, "s1", undefined, T0);
    expect(sessions.s1).toEqual(session({ routineIds: [] }));
    expect(sessions.s2).toEqual(session({ splitId: "s2" }));
  });

  it("a new change after Finalizar was pressed offline keeps it requested", () => {
    const sessions = recordChange({ s1: session({ finishRequested: true }) }, "s1", "r2", T0 + 5);
    expect(sessions.s1.finishRequested).toBe(true);
  });
});

// S2, S7: auto-finish after 30 minutes without changes.
describe("isIdle and sessionsToFinish", () => {
  it("is idle once 30 minutes pass without changes", () => {
    expect(AUTO_FINISH_AFTER_MS).toBe(30 * 60 * 1000);
    expect(isIdle(session(), T0 + AUTO_FINISH_AFTER_MS - 1)).toBe(false);
    expect(isIdle(session(), T0 + AUTO_FINISH_AFTER_MS)).toBe(true);
  });

  it("finishes the idle sessions and the ones Finalizar was pressed for", () => {
    const sessions = {
      idle: session({ splitId: "idle" }),
      busy: session({ splitId: "busy", lastChangeAt: T0 + AUTO_FINISH_AFTER_MS }),
      asked: session({ splitId: "asked", lastChangeAt: T0 + AUTO_FINISH_AFTER_MS, finishRequested: true }),
    };
    expect(
      sessionsToFinish(sessions, T0 + AUTO_FINISH_AFTER_MS).map((s) => s.splitId)
    ).toEqual(["idle", "asked"]);
  });
});

describe("requestFinish", () => {
  it("marks the split's session to finish when back online", () => {
    expect(requestFinish({ s1: session() }, "s1").s1.finishRequested).toBe(true);
  });

  it("does nothing without a session", () => {
    const sessions = { s1: session() };
    expect(requestFinish(sessions, "other")).toBe(sessions);
  });
});

describe("afterFinish", () => {
  it("closes the session that was published", () => {
    expect(afterFinish({ s1: session(), s2: session({ splitId: "s2" }) }, session())).toEqual({
      s2: session({ splitId: "s2" }),
    });
  });

  // A change saved while publishing must still be told later.
  it("keeps it open, not requested, if something changed while publishing", () => {
    const now = session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 5, finishRequested: true });
    expect(afterFinish({ s1: now }, session()).s1).toEqual({ ...now, finishRequested: false });
  });

  it("does nothing when the session is already gone", () => {
    const sessions = {};
    expect(afterFinish(sessions, session())).toBe(sessions);
  });
});

// S7: the session is kept on the phone and survives restarts.
describe("parseSessions and serializeSessions", () => {
  it("round-trips the sessions", () => {
    const sessions = { s1: session(), s2: session({ splitId: "s2", routineIds: [] }) };
    expect(parseSessions(serializeSessions(sessions))).toEqual(sessions);
  });

  it.each([null, "", "not json", "[]", "42", '{"s1": 3}', '{"s1": {"splitId": "s1"}}'])(
    "reads %p as no sessions",
    (raw) => expect(parseSessions(raw)).toEqual({})
  );

  it("keeps the valid sessions and drops the broken ones", () => {
    const raw = JSON.stringify({
      s1: session(),
      s2: { ...session({ splitId: "s2" }), routineIds: [1] },
      s3: { ...session({ splitId: "s3" }), lastChangeAt: "x" },
    });
    expect(parseSessions(raw)).toEqual({ s1: session() });
  });

  it("reads an old session without finishRequested as not requested", () => {
    const { finishRequested: _drop, ...old } = session();
    expect(parseSessions(JSON.stringify({ s1: old }))).toEqual({ s1: session() });
  });

  it("keeps each user's sessions apart", () => {
    expect(editSessionsKey("u1")).toBe("gymbro.splitEditing.u1");
    expect(editSessionsKey("u2")).not.toBe(editSessionsKey("u1"));
  });
});

describe("splitOfRoutine and routineOfExercise", () => {
  const routine = (id: string, split_id: string) => ({ id, split_id });

  it("finds the routine's split in any cached list", () => {
    expect(
      splitOfRoutine([undefined, "copy-id", null, [routine("r1", "s1")], [routine("r2", "s2")]], "r2")
    ).toBe("s2");
    expect(splitOfRoutine([[routine("r1", "s1")]], "missing")).toBeUndefined();
  });

  it("finds the routine of an exercise from its cached list's key", () => {
    const entries: [readonly unknown[], unknown][] = [
      [["routineExercises", "r1", "es"], undefined],
      [["routineExercises", "r2", "es"], [{ id: "re-9" }]],
    ];
    expect(routineOfExercise(entries, "re-9")).toBe("r2");
    expect(routineOfExercise(entries, "missing")).toBeUndefined();
    expect(routineOfExercise([[["routineExercises", 5], [{ id: "re-9" }]]], "re-9")).toBeUndefined();
  });
});

// S7: what the app says after Finalizar.
describe("finishOutcome", () => {
  it("tells how many were told, or why nobody was", () => {
    expect(finishOutcome(3, "gymbros")).toBe("told");
    expect(finishOutcome(0, "private")).toBe("private");
    expect(finishOutcome(0, "gymbros")).toBe("nobody");
    expect(finishOutcome(0, undefined)).toBe("nobody");
  });
});

describe("reportRoutineEdit", () => {
  it("tells every listener until it stops listening", () => {
    const first = jest.fn();
    const second = jest.fn();
    const stopFirst = onRoutineEdit(first);
    const stopSecond = onRoutineEdit(second);

    reportRoutineEdit({ routineId: "r1" });
    stopFirst();
    reportRoutineEdit({ routineExerciseId: "re-1" });
    stopSecond();
    reportRoutineEdit({ splitId: "s1" });

    expect(first.mock.calls).toEqual([[{ routineId: "r1" }]]);
    expect(second.mock.calls).toEqual([[{ routineId: "r1" }], [{ routineExerciseId: "re-1" }]]);
  });

  it("a failing listener does not stop the others", () => {
    const after = jest.fn();
    const stopBad = onRoutineEdit(() => {
      throw new Error("boom");
    });
    const stopAfter = onRoutineEdit(after);
    expect(() => reportRoutineEdit({ routineId: "r1" })).not.toThrow();
    expect(after).toHaveBeenCalled();
    stopBad();
    stopAfter();
  });
});
