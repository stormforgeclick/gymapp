import type { ExerciseMuscles } from "@/hooks/api/progress/queries";
import { correctionFor } from "@/lib/muscleCorrections";
import { MINOR_SECONDARY_SET, SECONDARY_SET, muscleShares } from "@/lib/muscleLoad";

/**
 * The muscles each exercise gives a set, by its catalog English name. The
 * catalog muscles below are copied from the public catalog (supabase/seed.full.sql),
 * odd ones included ("45в°" is how the catalog spells "45°").
 */
const exercise = (name: string, target: string | null, secondary: string[]): ExerciseMuscles => ({
  name,
  target,
  secondary,
});

/** Muscle → what one set gives it; the primary muscle is the one with 1. */
const sharesOf = (muscles: ExerciseMuscles) =>
  Object.fromEntries(muscleShares(muscles).map(({ muscle, amount }) => [muscle, amount]));

const primaryOf = (muscles: ExerciseMuscles) =>
  muscleShares(muscles).find((share) => share.primary)?.muscle ?? null;

describe("muscle corrections", () => {
  it("gives a minor secondary a quarter of a set and the others half", () => {
    expect([SECONDARY_SET, MINOR_SECONDARY_SET]).toEqual([0.5, 0.25]);
  });

  // The user's exercises: catalog today → corrected (the guide of S4).
  it.each<[string, ExerciseMuscles, Record<string, number>]>([
    [
      "Press de pierna en trineo 45°",
      exercise("sled 45в° leg press", "glutes", ["quadriceps", "hamstrings", "calves"]),
      { quads: 1, glutes: 0.5, hamstrings: 0.25 },
    ],
    [
      "Hack squat en trineo",
      exercise("sled hack squat", "glutes", ["quadriceps", "hamstrings", "calves"]),
      { quads: 1, glutes: 0.5 },
    ],
    [
      "Peso muerto rumano con barra",
      exercise("barbell romanian deadlift", "glutes", ["hamstrings", "lower back"]),
      { hamstrings: 1, glutes: 0.5, back: 0.25 },
    ],
    [
      "Extensión de piernas",
      exercise("lever leg extension", "quads", ["hamstrings"]),
      { quads: 1 },
    ],
    [
      "Curl femoral sentado",
      exercise("lever seated leg curl", "hamstrings", ["calves"]),
      { hamstrings: 1 },
    ],
    [
      "Aducción de cadera en polea",
      exercise("cable hip adduction", "adductors", ["glutes", "quadriceps"]),
      { adductors: 1 },
    ],
    [
      "Elevación lateral a un brazo con cable",
      exercise("cable one arm lateral raise", "delts", ["traps", "triceps"]),
      { shoulders: 1, traps: 0.25 },
    ],
    [
      "Extensión de tríceps en polea",
      exercise("cable pushdown (with rope attachment)", "triceps", ["forearms"]),
      { triceps: 1 },
    ],
    [
      "Extensión de tríceps por encima de la cabeza",
      exercise("cable overhead triceps extension (rope attachment)", "triceps", ["shoulders"]),
      { triceps: 1 },
    ],
    [
      "Patada de tríceps",
      exercise("dumbbell kickback", "triceps", ["shoulders"]),
      { triceps: 1 },
    ],
    [
      "Curl martillo con cable",
      exercise("cable hammer curl (with rope)", "biceps", ["forearms"]),
      { biceps: 1, forearms: 0.5 },
    ],
    [
      "Curl inclinado con mancuernas",
      exercise("dumbbell incline curl", "biceps", ["forearms"]),
      { biceps: 1, forearms: 0.25 },
    ],
    [
      "Jalón al pecho",
      exercise("cable pulldown", "lats", ["biceps", "forearms"]),
      { back: 1, biceps: 0.5, forearms: 0.25 },
    ],
    [
      "Remo sentado en polea",
      exercise("cable seated row", "upper back", ["biceps", "forearms"]),
      { back: 1, biceps: 0.5, forearms: 0.25 },
    ],
    [
      "Press de pecho",
      exercise("lever chest press", "pectorals", ["triceps", "shoulders"]),
      { chest: 1, triceps: 0.5, shoulders: 0.5 },
    ],
    [
      "Pájaros",
      exercise("lever seated reverse fly", "delts", ["trapezius", "rhomboids"]),
      { shoulders: 1, traps: 0.5, back: 0.5 },
    ],
    [
      "Gemelos sentado",
      exercise("lever seated calf raise", "calves", ["soleus", "ankle stabilizers"]),
      { calves: 1 },
    ],
  ])("%s gives %#", (_user, muscles, expected) => {
    expect(sharesOf(muscles)).toEqual(expected);
  });

  it("keeps the corrected primary muscle as the direct one", () => {
    expect(primaryOf(exercise("sled 45в° leg press", "glutes", ["quadriceps"]))).toBe("quads");
    expect(primaryOf(exercise("barbell romanian deadlift", "glutes", ["hamstrings"]))).toBe("hamstrings");
  });

  describe("each family across the catalog", () => {
    it.each<[string, ExerciseMuscles, Record<string, number>]>([
      [
        "a one-leg press",
        exercise("sled 45 degrees one leg press", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { quads: 1, glutes: 0.5, hamstrings: 0.25 },
      ],
      [
        "a wide leg press",
        exercise("sled 45в° leg wide press", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { quads: 1, glutes: 0.5, hamstrings: 0.25 },
      ],
      [
        "a Smith leg press",
        exercise("smith leg press", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { quads: 1, glutes: 0.5, hamstrings: 0.25 },
      ],
      [
        "the lying sled squat, named on its own",
        exercise("sled lying squat", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { quads: 1, glutes: 0.5, hamstrings: 0.25 },
      ],
      [
        "a Smith hack squat",
        exercise("smith hack squat", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { quads: 1, glutes: 0.5 },
      ],
      [
        "a stiff-leg deadlift",
        exercise("dumbbell stiff leg deadlift", "glutes", ["hamstrings", "lower back"]),
        { hamstrings: 1, glutes: 0.5, back: 0.25 },
      ],
      [
        "a straight-leg deadlift with the spine as target",
        exercise("band straight leg deadlift", "spine", ["hamstrings", "glutes"]),
        { hamstrings: 1, glutes: 0.5, back: 0.25 },
      ],
      [
        "a lying leg curl",
        exercise("lever lying leg curl", "hamstrings", ["calves"]),
        { hamstrings: 1 },
      ],
      [
        "a seated adductor machine",
        exercise("lever seated hip adduction", "adductors", ["hamstrings", "glutes"]),
        { adductors: 1 },
      ],
      [
        "a lateral raise with the upper back",
        exercise("lever lateral raise", "delts", ["traps", "upper back"]),
        { shoulders: 1, traps: 0.25 },
      ],
      [
        "a skull crusher",
        exercise("barbell lying triceps extension skull crusher", "triceps", ["shoulders"]),
        { triceps: 1 },
      ],
      [
        "a preacher curl",
        exercise("barbell preacher curl", "biceps", ["forearms"]),
        { biceps: 1, forearms: 0.25 },
      ],
      [
        "a narrow-grip row (a row, though 'narrow' holds 'row')",
        exercise("lever narrow grip seated row", "upper back", ["biceps", "forearms"]),
        { back: 1, biceps: 0.5, forearms: 0.25 },
      ],
      [
        "a bent over row",
        exercise("barbell bent over row", "upper back", ["biceps", "forearms"]),
        { back: 1, biceps: 0.5, forearms: 0.25 },
      ],
    ])("corrects %s", (_case, muscles, expected) => {
      expect(sharesOf(muscles)).toEqual(expected);
    });

    // What a family rule must not catch: these stay as the catalog says.
    it.each<[string, ExerciseMuscles, Record<string, number>]>([
      [
        "a calf press on the leg press",
        exercise("sled calf press on leg press", "calves", ["hamstrings", "quadriceps"]),
        { calves: 1, hamstrings: 0.5, quads: 0.5 },
      ],
      [
        "a calf raise on the hack machine",
        exercise("hack calf raise", "calves", ["hamstrings", "glutes"]),
        { calves: 1, hamstrings: 0.5, glutes: 0.5 },
      ],
      [
        "a stiff-leg good morning",
        exercise("barbell stiff leg good morning", "glutes", ["hamstrings", "lower back"]),
        { glutes: 1, hamstrings: 0.5, back: 0.5 },
      ],
      [
        "an inverse (Nordic) leg curl",
        exercise("self assisted inverse leg curl", "hamstrings", ["glutes", "calves"]),
        { hamstrings: 1, glutes: 0.5, calves: 0.5 },
      ],
      [
        "a side plank with hip adduction",
        exercise("side plank hip adduction", "adductors", ["obliques", "glutes"]),
        { adductors: 1, abs: 0.5, glutes: 0.5 },
      ],
      [
        "a lateral lunge",
        exercise("barbell lateral lunge", "glutes", ["quadriceps", "hamstrings", "calves"]),
        { glutes: 1, quads: 0.5, hamstrings: 0.5, calves: 0.5 },
      ],
      [
        "a rear lateral raise",
        exercise("dumbbell rear lateral raise", "delts", ["traps", "rhomboids"]),
        { shoulders: 1, traps: 0.5, back: 0.5 },
      ],
      [
        "a front lateral raise",
        exercise("band front lateral raise", "delts", ["traps", "upper back"]),
        { shoulders: 1, traps: 0.5, back: 0.5 },
      ],
      [
        "a lunge with a triceps extension",
        exercise("dumbbell forward lunge triceps extension", "triceps", ["shoulders", "core"]),
        { triceps: 1, shoulders: 0.5, abs: 0.5 },
      ],
      [
        "a close-grip bench press",
        exercise("barbell close-grip bench press", "triceps", ["chest", "shoulders"]),
        { triceps: 1, chest: 0.5, shoulders: 0.5 },
      ],
      [
        "a narrow push-up ('narrow' is not a row)",
        exercise("narrow push-up on exercise ball", "triceps", ["chest", "shoulders"]),
        { triceps: 1, chest: 0.5, shoulders: 0.5 },
      ],
      [
        "a reverse curl",
        exercise("barbell reverse curl", "biceps", ["forearms"]),
        { biceps: 1, forearms: 0.5 },
      ],
      [
        "a zottman curl",
        exercise("dumbbell zottman curl", "biceps", ["forearms"]),
        { biceps: 1, forearms: 0.5 },
      ],
      [
        "a wrist curl",
        exercise("barbell wrist curl", "forearms", ["biceps"]),
        { forearms: 1, biceps: 0.5 },
      ],
      [
        "a lunge with a biceps curl",
        exercise("dumbbell lunge with bicep curl", "biceps", ["quadriceps", "hamstrings"]),
        { biceps: 1, quads: 0.5, hamstrings: 0.5 },
      ],
      [
        "a curl and squat",
        exercise("dumbbell biceps curl squat", "biceps", ["forearms"]),
        { biceps: 1, forearms: 0.5 },
      ],
      [
        "an upright row",
        exercise("barbell upright row", "delts", ["traps", "biceps"]),
        { shoulders: 1, traps: 0.5, biceps: 0.5 },
      ],
      [
        "a rear delt row",
        exercise("barbell rear delt row", "delts", ["trapezius", "rhomboids", "biceps"]),
        { shoulders: 1, traps: 0.5, back: 0.5, biceps: 0.5 },
      ],
      [
        "a row whose catalog muscles are not biceps and forearms",
        exercise("dumbbell incline row", "upper back", ["biceps", "shoulders"]),
        { back: 1, biceps: 0.5, shoulders: 0.5 },
      ],
      [
        "a straight-arm pulldown",
        exercise("cable straight arm pulldown (with rope)", "lats", ["biceps", "forearms"]),
        { back: 1, biceps: 0.5, forearms: 0.5 },
      ],
    ])("leaves %s as the catalog says", (_case, muscles, expected) => {
      expect(correctionFor(muscles)).toBeNull();
      expect(sharesOf(muscles)).toEqual(expected);
    });
  });

  it("reads the name whatever its case or spaces", () => {
    expect(sharesOf(exercise("  Lever Leg Extension ", "quads", ["hamstrings"]))).toEqual({ quads: 1 });
  });

  it("leaves an exercise without a name as the catalog says", () => {
    const muscles = { target: "quads", secondary: ["hamstrings"] };

    expect(correctionFor(muscles)).toBeNull();
    expect(sharesOf(muscles)).toEqual({ quads: 1, hamstrings: 0.5 });
  });

  it("leaves an exercise without a primary muscle as the catalog says, even with a family's name", () => {
    const muscles = exercise("cable seated row", null, ["biceps", "forearms"]);

    expect(correctionFor(muscles)).toBeNull();
    expect(sharesOf(muscles)).toEqual({ biceps: 0.5, forearms: 0.5 });
    expect(primaryOf(muscles)).toBeNull();
  });

  it("names the rule that corrected an exercise", () => {
    expect(correctionFor(exercise("cable seated row", "upper back", ["biceps", "forearms"]))?.rule).toBe("backPull");
    expect(correctionFor(exercise("sled lying squat", "glutes", ["quadriceps"]))?.rule).toBe("legPress");
  });
});
