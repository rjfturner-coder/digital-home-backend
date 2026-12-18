import type { AdminClient } from "@/lib/supabase/admin-client";
import type { Json } from "@/types/database";
import { executeAgentProposal } from "./proposals";
import { approvalEvent, recordHomeEvent } from "@/lib/events/record";
import type { HomeEventActor } from "@/lib/events/shape";
import {
  decideAction,
  type AgentAction,
  type AgentActionDecision,
} from "./decision";
export { AgentActionDecisionError } from "./decision";
async function executeAgentAction(
  db: AdminClient,
  action: AgentAction,
): Promise<Json> {
  // Email sending was part of the CRM module, which this build does not include.
  if (action.type === "email")
    throw new Error("Email sending is not available in this build");
  if (action.type !== "other") throw new Error("Unsupported action type");
  const result = await executeAgentProposal(db, action);
  if (result === null) throw new Error("Unsupported proposal");
  return result;
}
export function decideAgentAction(
  db: AdminClient,
  id: string,
  decision: AgentActionDecision,
  actor: HomeEventActor,
) {
  return decideAction(
    db,
    id,
    decision,
    actor,
    executeAgentAction,
    async (action, event, who, result) => {
      await recordHomeEvent(db, approvalEvent(action, event, who, result));
    },
  );
}
