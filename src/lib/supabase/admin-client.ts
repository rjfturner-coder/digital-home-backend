import type { createAdminClient } from "./server";

/** The service-role Supabase client type, shared by server-side code. */
export type AdminClient = ReturnType<typeof createAdminClient>;
