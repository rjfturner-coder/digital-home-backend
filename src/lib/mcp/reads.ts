import type { AdminClient } from "../supabase/admin-client";
export async function readTool(
  db: AdminClient,
  name: string,
  args: Record<string, unknown>,
) {
  if (name === "get_content_calendar") {
    let q = db
      .from("content_calendar")
      .select("id,title,target_keyword,status,priority,created_at")
      .order("created_at", { ascending: false })
      .limit(Math.min(50, Number(args.limit) || 20));
    if (args.status) q = q.eq("status", String(args.status) as "planned");
    const { data, error } = await q;
    if (error) throw new Error("Could not load calendar");
    return { data, summary: "Read calendar" };
  }
  throw new Error(`Unknown read: ${name}`);
}
