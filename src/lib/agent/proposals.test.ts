import assert from "node:assert/strict";
import test from "node:test";
import type { AdminClient } from "../supabase/admin-client.ts";
import { FakeSupabase } from "../testing/fake-supabase.ts";
import { Marked } from "marked";
import { isDecisionAction } from "./decision-kinds.ts";
import { renderSafeMarkdown } from "./safe-markdown.ts";
import { executeAgentProposal, proposeArticle } from "./proposals.ts";

function home() {
  const fake = new FakeSupabase(
    {
      agent_actions: [],
      content_calendar: [],
    },
    {
      defaults: { agent_actions: { status: "proposed" } },
      unique: { content_calendar: [["search_query", "target_keyword"]] },
    },
  );
  return { fake, db: fake as unknown as AdminClient };
}

const SIMON = { agent: "simon", runId: "run-1" };

test("an article proposal queues a decision; approval files it as approved", async () => {
  const { fake, db } = home();
  const filed = await proposeArticle(
    db,
    { title: "Own your home", target_keyword: "Digital Home", notes: "angle" },
    SIMON,
  );
  assert.equal(filed.title, "Article: Own your home");
  assert.equal(
    fake.tables.content_calendar.length,
    0,
    "nothing on the calendar until approved",
  );
  await assert.rejects(
    proposeArticle(
      db,
      { title: "Again", target_keyword: "digital home" },
      SIMON,
    ),
    /already waiting/,
  );

  const result = await executeAgentProposal(
    db,
    fake.tables.agent_actions[0] as { id: string; payload: unknown },
  );
  assert.equal((result as { status: string }).status, "approved");
  assert.equal(fake.tables.content_calendar[0].status, "approved");
  assert.match(
    String(fake.tables.content_calendar[0].notes),
    /Proposed by simon over MCP, approved by the owner/,
  );

  // Already on the calendar now (decideAgentAction marks the row executed): a fresh proposal is refused up front.
  fake.tables.agent_actions[0].status = "executed";
  await assert.rejects(
    proposeArticle(
      db,
      { title: "Third", target_keyword: "Digital Home" },
      SIMON,
    ),
    /already on the calendar/,
  );
});

test("approving an article whose keyword landed meanwhile is refused cleanly", async () => {
  const { fake, db } = home();
  await proposeArticle(
    db,
    { title: "Own your home", target_keyword: "digital home" },
    SIMON,
  );
  fake.tables.content_calendar.push({
    id: "c1",
    title: "x",
    status: "planned",
    search_query: "digital home",
    target_keyword: "digital home",
  });
  await assert.rejects(
    executeAgentProposal(
      db,
      fake.tables.agent_actions[0] as { id: string; payload: unknown },
    ),
    /already on the calendar/,
  );
});

test("rows that are not agent proposals are left to the caller", async () => {
  const { db } = home();
  assert.equal(
    await executeAgentProposal(
      db,
      { id: "x", payload: { alert_kind: "hot_lead" } },
    ),
    null,
  );
});

test("isDecisionAction: executes-on-approve rows are decisions, notices are FYIs", () => {
  assert.equal(isDecisionAction({ type: "email", payload: {} }), true);
  assert.equal(
    isDecisionAction({
      type: "other",
      payload: { alert_kind: "possible_conversion" },
    }),
    true,
  );
  for (const kind of ["article_topic"]) {
    assert.equal(
      isDecisionAction({ type: "other", payload: { kind } }),
      true,
      kind,
    );
  }
  assert.equal(
    isDecisionAction({ type: "other", payload: { alert_kind: "hot_lead" } }),
    false,
  );
  assert.equal(
    isDecisionAction({ type: "other", payload: { kind: "toString" } }),
    false,
  );
  assert.equal(isDecisionAction({ type: "other", payload: null }), false);
});

const HOSTILE =
  'Launch day <img src=x onerror="alert(1)"> [see more](javascript:alert(document.cookie)) <script>alert(2)</script>';

/** Live markup an attacker would need: an element other than marked's plain text tags, or any link or image. */
function assertNoLiveMarkup(html: string, label: string) {
  assert.doesNotMatch(
    html,
    /<(img|script|a|svg|iframe)\b/i,
    `${label}: ${html}`,
  );
  assert.doesNotMatch(html, /<[^>]+\son[a-z]+\s*=/i, `${label}: ${html}`);
  assert.doesNotMatch(html, /<[^>]*\s(href|src)\s*=/i, `${label}: ${html}`);
}

test("agent text in proposal descriptions renders inert, through the safe renderer and even through plain marked", async () => {
  const { fake, db } = home();
  const plain = new Marked({ gfm: true, breaks: true });
  await proposeArticle(
    db,
    {
      title: HOSTILE,
      target_keyword: "launch <b>day</b>",
      notes: HOSTILE,
      pillar_topic: HOSTILE,
      reason: HOSTILE,
    },
    SIMON,
  );
  assert.equal(fake.tables.agent_actions.length, 1);
  for (const row of fake.tables.agent_actions) {
    const description = (row.payload as { description: string }).description;
    assertNoLiveMarkup(renderSafeMarkdown(description), `safe ${row.title}`);
    assertNoLiveMarkup(
      plain.parse(description, { async: false }) as string,
      `plain ${row.title}`,
    );
    assert.match(
      renderSafeMarkdown(description),
      /onerror/,
      "the text itself is still shown to the owner",
    );
  }
});

test("the article duplicate check ignores case, at filing and at approval", async () => {
  const { fake, db } = home();
  fake.tables.content_calendar.push({
    id: "c1",
    title: "Existing",
    status: "planned",
    search_query: "Digital Home",
    target_keyword: "Digital Home",
  });
  await assert.rejects(
    proposeArticle(db, { title: "New", target_keyword: "digital HOME" }, SIMON),
    /already on the calendar: Existing/,
  );
  // Wildcards in a keyword are literal, not patterns.
  await proposeArticle(
    db,
    { title: "Pct", target_keyword: "100% owned" },
    SIMON,
  );
  await proposeArticle(
    db,
    { title: "Under", target_keyword: "Digital_Home" },
    SIMON,
  );
  assert.equal(fake.tables.agent_actions.length, 2);

  const filed = fake.tables.agent_actions[0] as {
    id: string;
    payload: unknown;
  };
  fake.tables.content_calendar.push({
    id: "c2",
    title: "Raced in",
    status: "planned",
    search_query: "x",
    target_keyword: "100% OWNED",
  });
  await assert.rejects(
    executeAgentProposal(db, filed),
    /already on the calendar: Raced in/,
  );
});
