/** Helpers shared by the MCP tool handlers. Framework-free, like the handlers. */
export function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** An integer argument the schema already bounded, or the default. */
export function intArg(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.floor(value)
    : fallback;
}
