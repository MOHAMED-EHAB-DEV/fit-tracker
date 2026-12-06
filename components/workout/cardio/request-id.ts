/** A new id (24 hex digits) for one set of values: sent with the save, so a retry cannot log the session twice. */
export const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
