import {
  errorKind,
  isDuplicateKey,
  isNetworkError,
  isTransientError,
  isWorkoutAlreadyMoved,
  SignedOutError,
  withStatus,
} from "../errors";

describe("isTransientError", () => {
  it("is true for a request that never reached the server", () => {
    expect(isTransientError({ message: "TypeError: Network request failed", code: "" })).toBe(true);
  });

  it.each([
    ["a server error page", { message: "<html>Bad Gateway</html>", code: "", status: 502 }],
    ["a server error", { message: "Internal Server Error", status: 500 }],
    ["service unavailable", { message: "", status: 503 }],
    ["a request timeout", { message: "Request Timeout", status: 408 }],
    ["too many requests", { message: "Too Many Requests", status: 429 }],
    ["a timeout of the request", { message: "TimeoutError: signal timed out", code: "" }],
    ["a statement timeout", { message: "canceling statement due to statement timeout", code: "57014" }],
  ])("is true for %s", (_name, error) => {
    expect(isTransientError(error)).toBe(true);
  });

  it("is true while signed out", () => {
    expect(isTransientError(new SignedOutError())).toBe(true);
  });

  it.each([
    ["a raised exception", { code: "P0001", message: "Finished workout sets cannot be modified", status: 400 }],
    ["a unique violation", { code: "23505", message: "duplicate key value", status: 409 }],
    ["a row level security refusal", { code: "42501", message: "permission denied", status: 403 }],
    ["a raised exception sent as a server error", { code: "P0001", message: "refused", status: 500 }],
    ["a constraint sent as a server error", { code: "23514", message: "check", status: 500 }],
    ["an error of the app", new Error("Workout set s1 was not updated")],
  ])("is false for %s", (_name, error) => {
    expect(isTransientError(error)).toBe(false);
  });

  it.each([null, undefined, "oops", {}])("is false for %p", (error) => {
    expect(isTransientError(error)).toBe(false);
  });
});

describe("withStatus", () => {
  it("adds the HTTP status to the error", () => {
    const error = { message: "boom" };

    expect(withStatus(error, 503)).toBe(error);
    expect(error).toEqual({ message: "boom", status: 503 });
  });

  it("leaves what is not an object as it is", () => {
    expect(withStatus(null, 503)).toBeNull();
  });
});

describe("isNetworkError", () => {
  // What supabase-js answers when the request never reached the server.
  it.each([
    "TypeError: Network request failed",
    "TypeError: Failed to fetch",
    "TypeError: fetch failed",
    "FetchError: request timed out",
    "AbortError: The user aborted a request.",
  ])("recognizes %p", (message) => {
    expect(isNetworkError({ message, code: "" })).toBe(true);
  });

  it("is false for an answer of the database", () => {
    expect(
      isNetworkError({ message: "Finished workout sets cannot be modified", code: "P0001" })
    ).toBe(false);
  });

  it.each([null, undefined, "Network request failed", {}, { message: 3 }])(
    "is false for %p, which has no text message",
    (error) => {
      expect(isNetworkError(error)).toBe(false);
    }
  );
});

describe("isDuplicateKey", () => {
  const duplicate = (constraint: string) => ({
    code: "23505",
    message: `duplicate key value violates unique constraint "${constraint}"`,
  });

  it("recognizes a duplicate of that constraint", () => {
    expect(isDuplicateKey(duplicate("workout_sets_pkey"), "workout_sets_pkey")).toBe(true);
  });

  it("is false for a duplicate of another constraint", () => {
    expect(
      isDuplicateKey(
        duplicate("workout_sets_workout_exercise_id_position_key"),
        "workout_sets_pkey"
      )
    ).toBe(false);
  });

  it("is false for another error that names the constraint", () => {
    expect(
      isDuplicateKey({ code: "23503", message: "workout_sets_pkey" }, "workout_sets_pkey")
    ).toBe(false);
  });

  it.each([null, undefined, {}, { code: "23505" }])("is false for %p", (error) => {
    expect(isDuplicateKey(error, "workout_sets_pkey")).toBe(false);
  });
});

describe("errorKind", () => {
  it("recognizes a routine without exercises", () => {
    expect(errorKind({ message: "routine 123 has no exercises" })).toBe(
      "routineEmpty"
    );
  });

  it("recognizes a name that is already taken", () => {
    expect(
      errorKind({ message: 'split "Push" already exists for this user' })
    ).toBe("nameTaken");
  });

  it("recognizes a person who is unavailable", () => {
    expect(errorKind({ message: "user unavailable" })).toBe("unavailable");
  });

  it("recognizes a split that can no longer be copied", () => {
    expect(errorKind({ message: "You cannot import this split" })).toBe("unavailable");
  });

  it("recognizes a routine that can no longer be copied", () => {
    expect(errorKind({ message: "Source routine not found or unavailable" })).toBe("unavailable");
  });

  it("reads the message of a real Error", () => {
    expect(errorKind(new Error("routine has no exercises"))).toBe("routineEmpty");
  });

  it("returns unknown for any other message", () => {
    expect(errorKind({ message: "permission denied" })).toBe("unknown");
  });

  it.each([null, undefined, "unavailable", 42, {}, { message: 7 }])(
    "returns unknown for %p, which has no text message",
    (error) => {
      expect(errorKind(error)).toBe("unknown");
    }
  );
});

describe("isWorkoutAlreadyMoved", () => {
  // PT409, which PostgREST answers as HTTP 409, not a 500.
  it("is true for the database's refusal of a move whose workout starts elsewhere (PT409)", () => {
    expect(
      isWorkoutAlreadyMoved({ code: "PT409", message: "workout was already moved", status: 409 })
    ).toBe(true);
  });

  // The code before 20261217100000_review_details, while a database is not updated yet.
  it("is true for the older code of the same refusal (P0409)", () => {
    expect(isWorkoutAlreadyMoved({ code: "P0409", message: "workout was already moved" })).toBe(true);
  });

  it("is a refusal, not a failure to try again", () => {
    expect(
      isTransientError({ code: "PT409", message: "workout was already moved", status: 409 })
    ).toBe(false);
  });

  it("is false for any other failure", () => {
    expect(isWorkoutAlreadyMoved({ code: "P0001", message: "A workout cannot be moved to a future day" })).toBe(false);
    expect(isWorkoutAlreadyMoved(new Error("Network request failed"))).toBe(false);
    expect(isWorkoutAlreadyMoved(null)).toBe(false);
  });
});
