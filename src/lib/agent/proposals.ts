/**
 * Agent proposals: what an agent asks the owner to approve, filed into the
 * approvals queue (agent_actions, type 'other', payload.kind below) and run
 * only when the owner approves. POST /api/mcp files them (article.propose);
 * executeAgentAction in ./actions.ts runs
 * them on approval. They render as Approve/Reject decisions, never as FYIs
 * (./decision-kinds.ts).
 *
 * Both halves refuse rather than guess: filing refuses a second pending
 * proposal for the same keyword, and approving refuses a keyword already on
 * the calendar (the row ends 'failed' with the reason, and nothing changes).
 *
 * Framework-free (relative imports, side effects injected) so `node --test`
 * drives it with a fake client: src/lib/agent/proposals.test.ts.
 */

import type { AdminClient } from "../supabase/admin-client.ts";
import type { Json } from "@/types/database";
import { agentProposalKind } from "./decision-kinds.ts";
import { escapeMarkdownText as lit } from "./safe-markdown.ts";

/** Who filed a proposal. */
export interface Proposer {
  agent: string;
  runId: string | null;
}

interface ProposalBase {
  proposed_by: string;
  via: "mcp";
  reason: string | null;
  /**
   * Markdown the dashboard shows under Preview: a fixed template, with every
   * piece of agent-supplied (or CRM) text passed through `lit` so it reads as
   * literal text, never as markup. The dashboard renders it safely as well.
   */
  description: string;
}

export interface ArticleTopicPayload extends ProposalBase {
  kind: "article_topic";
  title: string;
  target_keyword: string;
  /** Lowercased keyword, for the duplicate check. */
  keyword_key: string;
  keyword_cluster: string | null;
  pillar_topic: string | null;
  priority: "high" | "medium" | "low";
  notes: string | null;
}

/** A refusal the caller should read: nothing was filed or changed. */
export class ProposalRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProposalRefused";
  }
}

export interface FiledProposal {
  action_id: string;
  status: string;
  title: string;
  note: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** A pending proposal whose payload contains `match`, or null. */
export async function findPendingProposal(
  supabase: AdminClient,
  match: Record<string, string>,
): Promise<{ id: string; title: string } | null> {
  const { data, error } = await supabase
    .from("agent_actions")
    .select("id, title")
    .eq("status", "proposed")
    .contains("payload", match)
    .limit(1);
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

async function queue(
  supabase: AdminClient,
  proposer: Proposer,
  title: string,
  payload: ArticleTopicPayload,
  note: string,
): Promise<FiledProposal> {
  const { data, error } = await supabase
    .from("agent_actions")
    .insert({
      run_id: proposer.runId,
      type: "other",
      title,
      summary: payload.reason || `Proposed by ${proposer.agent} over MCP`,
      payload: payload as unknown as Json,
    })
    .select("id, status")
    .single();
  if (error || !data)
    throw new Error(
      `Could not queue the proposal: ${error?.message || "no row returned"}`,
    );
  return { action_id: data.id, status: data.status, title, note };
}

const QUEUED =
  "Queued for the owner's yes or no; approvals.mine shows the decision and the result.";

/**
 * A calendar entry with this keyword, ignoring case, or null. The table's
 * unique index is exact, so "Digital Home" and "digital home" would both fit.
 */
export async function calendarEntryForKeyword(
  supabase: AdminClient,
  keyword: string,
): Promise<{ id: string; title: string; status: string | null } | null> {
  let query = supabase
    .from("content_calendar")
    .select("id, title, status")
    .limit(1);
  // PostgREST reads * as a wildcard in like patterns and it cannot be escaped; such a keyword is matched exactly.
  query = keyword.includes("*")
    ? query.eq("target_keyword", keyword)
    : query.ilike("target_keyword", keyword.replace(/[\\%_]/g, "\\$&"));
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data?.[0] ?? null;
}

// ── filing ──────────────────────────────────────────────────────────────────

export async function proposeArticle(
  supabase: AdminClient,
  args: Record<string, unknown>,
  proposer: Proposer,
): Promise<FiledProposal> {
  const title = text(args.title);
  const keyword = text(args.target_keyword);
  if (!title || !keyword)
    throw new ProposalRefused("title and target_keyword are required");
  const keywordKey = keyword.toLowerCase();

  const pending = await findPendingProposal(supabase, {
    kind: "article_topic",
    keyword_key: keywordKey,
  });
  if (pending)
    throw new ProposalRefused(
      `A proposal for "${keyword}" is already waiting: ${pending.title}`,
    );
  const existing = await calendarEntryForKeyword(supabase, keyword);
  if (existing)
    throw new ProposalRefused(
      `"${keyword}" is already on the calendar: ${existing.title} (${existing.status})`,
    );

  const priority = (
    ["high", "medium", "low"].includes(text(args.priority))
      ? text(args.priority)
      : "medium"
  ) as "high" | "medium" | "low";
  const notes = text(args.notes) || null;
  const pillar = text(args.pillar_topic) || null;
  const reason = text(args.reason) || null;
  return queue(
    supabase,
    proposer,
    `Article: ${title}`,
    {
      kind: "article_topic",
      proposed_by: proposer.agent,
      via: "mcp",
      reason,
      description:
        `**Title:** ${lit(title)}\n\n**Keyword:** ${lit(keyword)}${pillar ? `\n\n**Pillar:** ${lit(pillar)}` : ""}` +
        `\n\n**Priority:** ${priority}${notes ? `\n\n**Notes:** ${lit(notes)}` : ""}` +
        `${reason ? `\n\n**Why:** ${lit(reason)}` : ""}\n\n` +
        "Approving files it on the content calendar as approved. Nothing is written or published by approving it.",
      title,
      target_keyword: keyword,
      keyword_key: keywordKey,
      keyword_cluster: text(args.keyword_cluster) || null,
      pillar_topic: pillar,
      priority,
      notes,
    },
    QUEUED,
  );
}

// ── running on approval ─────────────────────────────────────────────────────

interface ApprovedRow {
  id: string;
  payload: unknown;
}

async function runArticleTopic(
  supabase: AdminClient,
  action: ApprovedRow,
): Promise<Json> {
  const p = action.payload as ArticleTopicPayload;
  const existing = await calendarEntryForKeyword(supabase, p.target_keyword);
  if (existing)
    throw new ProposalRefused(
      `"${p.target_keyword}" is already on the calendar: ${existing.title}`,
    );
  const { data, error } = await supabase
    .from("content_calendar")
    .insert({
      title: p.title,
      target_keyword: p.target_keyword,
      search_query: p.target_keyword,
      keyword_cluster: p.keyword_cluster,
      pillar_topic: p.pillar_topic,
      priority: p.priority,
      status: "approved",
      // The column's agent vocabulary predates named keys; the note names who proposed it.
      created_by: "content_agent",
      notes: `[Proposed by ${p.proposed_by} over MCP, approved by the owner] ${p.notes || "No notes."}`,
    })
    .select("id, status")
    .single();
  if (error?.code === "23505")
    throw new ProposalRefused(
      `"${p.target_keyword}" is already on the calendar`,
    );
  if (error || !data)
    throw new Error(
      `Could not file the topic: ${error?.message || "no row returned"}`,
    );
  return { calendar_entry_id: data.id, status: data.status };
}

/** Runs an approved agent proposal. Null when the row is not one. */
export async function executeAgentProposal(
  supabase: AdminClient,
  action: ApprovedRow,
): Promise<Json | null> {
  switch (agentProposalKind(action.payload)) {
    case "article_topic":
      return runArticleTopic(supabase, action);
    default:
      return null;
  }
}
