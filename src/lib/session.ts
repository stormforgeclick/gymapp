/**
 * Whether the person chose to sign out. Supabase also ends the session by
 * itself (a refresh that fails) with the same event; only the person's choice
 * forgets the workout changes kept on the phone (see `AuthProvider`).
 */
let signingOut = false;

/** The person asked to sign out. */
export const beginSignOut = () => {
  signingOut = true;
};

/** Signing out did not happen. */
export const cancelSignOut = () => {
  signingOut = false;
};

/** Whether the sign-out that just happened was the person's choice; answered once. */
export const takeSignOut = () => {
  const chosen = signingOut;
  signingOut = false;
  return chosen;
};
