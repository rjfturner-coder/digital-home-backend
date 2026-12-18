/**
 * The MCP tool belt's public half: every tool's name, description, argument
 * schema, scopes (all required; none = any key) and approval class. The
 * handlers live beside it (./home.ts, ./content.ts, ...) and ./index.ts joins
 * the two.
 *
 * Pure on purpose, so `node --test` can check the whole belt: scopes in the
 * vocabulary, no `outward` tool, schemas the validator understands.
 *
 * Approval classes: `none` reads. `proposes` only queues an agent_actions row for the
 * owner's explicit decision in Buzz (src/lib/agent/proposals.ts runs it on approval).
 * Nothing here sends, publishes, spends or deletes.
 */

import type { McpToolSpec } from "../types.ts";

const CALENDAR_STATUSES = [
  "planned",
  "approved",
  "writing",
  "draft",
  "published",
  "archived",
] as const;
const ACTION_STATUSES = [
  "proposed",
  "approved",
  "rejected",
  "executed",
  "failed",
] as const;

const NO_ARGS = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

export const MCP_TOOL_SPECS: readonly McpToolSpec[] = [
  {
    name: "home.info",
    title: "About this Home",
    description:
      "What this Digital Home is: version, available capabilities, applied migrations and whether safe mode is on. Read it first.",
    inputSchema: NO_ARGS,
    scopes: [],
    approval: "none",
    readOnly: true,
  },
  {
    name: "home.guide",
    title: "The Home's route guide",
    description:
      "The machine-readable guide to this Home's HTTP routes (home_guide_v1): each route's purpose, scope and approval class, how to sign requests, and the house rules for agents.",
    inputSchema: NO_ARGS,
    scopes: [],
    approval: "none",
    readOnly: true,
  },
  {
    name: "calendar.list",
    title: "The content calendar",
    description:
      "The article calendar, newest first: planned and approved topics, articles being written, drafts in review, published pieces. Filter by status.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: CALENDAR_STATUSES },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Default 20",
        },
      },
      additionalProperties: false,
    },
    scopes: ["content:read"],
    approval: "none",
    readOnly: true,
  },
  {
    name: "article.propose",
    title: "Propose an article",
    description:
      "Propose an article topic: queues a proposal record in the owner's approvals queue. Approving files it on the content calendar as approved, ready for the owner's own Claude to write; rejecting files nothing. Refused when the keyword (ignoring case) is already on the calendar or already proposed.",
    inputSchema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          minLength: 3,
          maxLength: 200,
          description: "A specific, search-worthy title",
        },
        target_keyword: {
          type: "string",
          minLength: 2,
          maxLength: 120,
          description: "The search phrase it should rank for",
        },
        keyword_cluster: { type: "string", maxLength: 80 },
        pillar_topic: {
          type: "string",
          maxLength: 80,
          description: "The content pillar it argues, if the Home uses pillars",
        },
        priority: {
          type: "string",
          enum: ["high", "medium", "low"],
          description: "Default medium",
        },
        notes: {
          type: "string",
          maxLength: 2000,
          description: "Angle and context for the writer",
        },
        reason: {
          type: "string",
          maxLength: 500,
          description: "One line for the owner: why this article",
        },
      },
      required: ["title", "target_keyword"],
      additionalProperties: false,
    },
    scopes: ["content:write"],
    approval: "proposes",
    readOnly: false,
  },
  {
    name: "brand.playbook.get",
    title: "The Brand Playbook",
    description:
      "The owner's Brand Playbook: audience, positioning, voice and standing rules. Read it before writing anything in their name. slug defaults to 'current'; the answer lists the archived slugs too.",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          minLength: 1,
          maxLength: 120,
          description: "Default current",
        },
      },
      additionalProperties: false,
    },
    scopes: ["brand:read"],
    approval: "none",
    readOnly: true,
  },
  {
    name: "approvals.list",
    title: "The approvals queue",
    description:
      "The owner's approvals queue, newest first: what is waiting for a yes, and what was approved, rejected, executed or failed. Titles and summaries need leads:read too (they name leads); without it you get each item's type, status and time only.",
    inputSchema: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ACTION_STATUSES,
          description: "proposed = waiting for a yes; omit for all",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Default 25",
        },
      },
      additionalProperties: false,
    },
    scopes: ["approvals:propose"],
    approval: "none",
    readOnly: true,
  },
  {
    name: "approvals.mine",
    title: "My proposals",
    description:
      "The proposals your key queued (articles), newest first, with their payload, the owner's decision and the result of running them.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ACTION_STATUSES },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          description: "Default 25",
        },
      },
      additionalProperties: false,
    },
    scopes: [],
    approval: "none",
    readOnly: true,
  },
];
