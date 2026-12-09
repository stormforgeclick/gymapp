import * as Crypto from "expo-crypto";

/**
 * A new id made on the phone. A row created offline gets it before it is saved,
 * so later changes can point at it and sending it twice saves it once.
 */
export const newId = () => Crypto.randomUUID();
