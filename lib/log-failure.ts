/**
 * Leaves a short note in the server log when something fails. It records only the error's
 * code or type, because a database error's message can repeat what a customer typed.
 */
export function logFailure(what: string, error: unknown) {
  const source = error instanceof Error && error.cause ? error.cause : error;
  const code = source && typeof source === "object" && "code" in source ? source.code : undefined;
  const reason = typeof code === "string" || typeof code === "number" ? code : source instanceof Error ? source.name : "unknown";
  console.error(`Customer Connect: ${what} failed (${reason}).`);
}
