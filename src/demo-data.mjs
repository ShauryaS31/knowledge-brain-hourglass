import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileExists } from "./utils.mjs";

export async function ensureDemoCorpus(dir = "sample-corpus") {
  if (await fileExists(path.join(dir, "product-brief.md"))) return;
  await writeDemoCorpus(dir);
}

async function writeDemoCorpus(dir) {
  await mkdir(path.join(dir, "notes"), { recursive: true });
  await mkdir(path.join(dir, "meetings"), { recursive: true });
  await mkdir(path.join(dir, "ops"), { recursive: true });
  await mkdir(path.join(dir, "references"), { recursive: true });
  await mkdir(path.join(dir, "src"), { recursive: true });

  await writeFile(path.join(dir, "product-brief.md"), `# Knowledge Brain Product Brief

Knowledge Brain is a self-healing agent that maintains an Obsidian vault and graph for project knowledge.

The agent should ingest raw notes, source files, and project decisions.

The dashboard must show stale knowledge, contradictions, and repair events.

Knowledge Brain uses Obsidian as the human-readable memory layer.

The graph should not hide uncertainty. Ambiguous relationships must be marked for review.

Knowledge Brain should explain what changed after each source update.

Knowledge Brain should cite source paths and line numbers whenever it answers a question.
`, "utf8");

  await writeFile(path.join(dir, "notes", "architecture.md"), `# Architecture Decisions

The MVP uses a local file-system graph because the demo must run without cloud infrastructure.

The first version should not require Neo4j.

The agent should update only changed sources when possible.

The system uses Markdown notes as the durable human interface.

[[Knowledge Brain]] depends on confidence labels to separate extracted facts from inferred relationships.

Knowledge Brain should keep exact count questions deterministic so the agent does not hallucinate statistics.

OpenAI should be used for open-ended synthesis, semantic enrichment, and contradiction review.
`, "utf8");

  await writeFile(path.join(dir, "notes", "risks.md"), `# Risks

Knowledge Brain should not claim certainty when a source is ambiguous.

The agent must not delete human notes without leaving an audit trail.

The dashboard is useful, but Obsidian is not the primary product UI for the demo.

Knowledge Brain does not use Obsidian as the primary product UI.

The Obsidian graph can become noisy if every low-value extracted edge is rendered as a wikilink.

The demo should show a clear before and after ripple instead of a static graph.
`, "utf8");

  await writeFile(path.join(dir, "notes", "submission-story.md"), `# Submission Story

The two-minute demo should begin with a messy folder of notes, docs, references, and code.

The agent builds a graph, writes an Obsidian vault, and opens a dashboard.

The user asks what needs review and the agent answers with citations.

Then the user adds contradictory client feedback.

The agent detects the contradiction, updates the review dashboard, and regenerates the Obsidian graph.

The strongest moment is showing the same concept linked through sources, claims, review notes, and community hubs.
`, "utf8");

  await writeFile(path.join(dir, "notes", "client-constraints.md"), `# Client Constraints

The system should run locally without a database for the demo.

The system should not require a custom Obsidian plugin.

The system should use normal Markdown links so Obsidian graph view updates automatically.

The agent should show both machine-readable graph output and human-readable notes.

The agent should treat AI output as reviewable evidence, not unquestioned truth.
`, "utf8");

  await writeFile(path.join(dir, "meetings", "kickoff-notes.md"), `# Kickoff Notes

Client wants the demo to feel like a real operating system for project memory, not a static graph visualizer.

The first screen should show what changed, what the agent reviewed, what it repaired, and what still needs a human.

The agent must preserve source citations because the client wants to trust every answer.

The launch demo should use a before and after state that a non-technical reviewer can understand quickly.

The graph should support zooming, panning, filtering, and selected-node inspection.
`, "utf8");

  await writeFile(path.join(dir, "meetings", "design-review.md"), `# Design Review

The dashboard should prioritize operational clarity over decoration.

The review queue should explain why a claim is risky and what action the agent recommends.

The graph should cluster source files, claims, decisions, risks, and repairs into readable neighborhoods.

The Obsidian vault should remain useful even if the dashboard is not open.

The agent should write a concise proof report after each autonomous maintenance run.
`, "utf8");

  await writeFile(path.join(dir, "ops", "launch-checklist.md"), `# Launch Checklist

Run the autonomous maintenance loop from a clean checkout.

Verify the graph file, repair report, AI review report, autopilot report, dashboard, and Obsidian vault all update.

Confirm exact-count questions stay deterministic.

Confirm open-ended answers cite source paths and line numbers.

Confirm the demo can run without a hosted database.
`, "utf8");

  await writeFile(path.join(dir, "ops", "support-escalation.md"), `# Support Escalation

A stakeholder says the product should never expose contradictions because contradictions may make the system look broken.

The product owner disagrees and says contradictions are the point: the agent should surface uncertainty before stale knowledge causes bad decisions.

The correct behavior is to mark contradictions for review, propose a repair, and preserve the original evidence.

The agent should not silently overwrite source notes.
`, "utf8");

  await writeFile(path.join(dir, "ops", "stale-onboarding.md"), `# Stale Onboarding Notes

Old onboarding says the dashboard is only a temporary debugging tool.

Current product direction says the dashboard is the primary demo surface and Obsidian is the durable memory layer.

Old onboarding says repairs can be hidden from users.

Current product direction says every repair must leave a visible audit trail.
`, "utf8");

  await writeFile(path.join(dir, "src", "memory-store.js"), `export class MemoryStore {
  constructor(adapter) {
    this.adapter = adapter;
  }

  async writeAuditEvent(event) {
    return this.adapter.append("audit-log.jsonl", JSON.stringify(event));
  }

  async writeResolution(resolution) {
    await this.writeAuditEvent({ type: "resolution.write", resolution });
    return this.adapter.write("resolutions.json", resolution);
  }
}
`, "utf8");

  await writeFile(path.join(dir, "api-contract.json"), JSON.stringify({
    endpoints: [
      {
        path: "/api/graph",
        purpose: "Return the canonical graph used by the dashboard"
      },
      {
        path: "/api/query",
        purpose: "Answer questions with graph context and citations"
      },
      {
        path: "/api/autopilot",
        purpose: "Run the autonomous maintenance loop and return before-after proof"
      }
    ],
    nonGoals: [
      "No hosted database is required for the submission demo",
      "No custom Obsidian plugin is required"
    ]
  }, null, 2), "utf8");

  await writeFile(path.join(dir, "src", "agent.js"), `export function planRepair(graph) {
  return graph.edges
    .filter((edge) => edge.confidence === "AMBIGUOUS")
    .map((edge) => ({ type: "review", edge }));
}

export class KnowledgeBrainAgent {
  constructor(store) {
    this.store = store;
  }

  async heal() {
    const graph = await this.store.readGraph();
    return planRepair(graph);
  }
}
`, "utf8");

  await writeFile(path.join(dir, "sources.json"), JSON.stringify({
    sources: [
      {
        title: "Graphify",
        url: "https://github.com/safishamsi/graphify",
        reason: "Persistent graph, confidence labels, Obsidian export"
      },
      {
        title: "Understand Anything",
        url: "https://github.com/Lum1104/Understand-Anything",
        reason: "Dashboard, guided tours, diff impact and knowledge analysis"
      }
    ]
  }, null, 2), "utf8");

  await writeFile(path.join(dir, "references", "graphify-summary.md"), await referenceSummary(
    "Graphify",
    "references/graphify/README.md",
    `Graphify inspired the persistent graph, audit trail, confidence labels, and Obsidian export.

Graphify is useful because it can turn mixed project material into graph JSON, reports, and wiki-like notes.

Knowledge Brain borrows the idea of EXTRACTED, INFERRED, and AMBIGUOUS relationships from Graphify.

Graphify's value for the demo is the memory layer: relationships should survive across sessions.`
  ), "utf8");

  await writeFile(path.join(dir, "references", "understand-anything-summary.md"), await referenceSummary(
    "Understand Anything",
    "references/Understand-Anything/README.md",
    `Understand Anything inspired the exploration dashboard, guided comprehension, and graph-as-teaching-tool experience.

Understand Anything is useful because it turns a codebase or knowledge base into an interactive graph that helps the user learn.

Knowledge Brain borrows the idea that a graph should teach, not merely impress.

Understand Anything's value for the demo is the visible learning surface: search, layers, tours, and impact analysis.`
  ), "utf8");

  await writeFile(path.join(dir, "references", "project-plan-summary.md"), await referenceSummary(
    "Knowledge Brain Project Plan",
    "project.md",
    `Knowledge Brain is planned as a self-healing knowledge agent.

The project plan defines three synchronized outputs: graph JSON, Obsidian vault, and dashboard.

The project plan says the agent should observe changes, validate the graph, repair what it can, and mark ambiguity for review.`
  ), "utf8");
}

export async function resetDemoCorpus(dir = "sample-corpus") {
  await rm(dir, { recursive: true, force: true });
  await writeDemoCorpus(dir);
}

export async function breakDemoCorpus(dir = "sample-corpus") {
  await ensureDemoCorpus(dir);
  await mkdir(path.join(dir, "notes"), { recursive: true });
  await writeFile(path.join(dir, "notes", "new-client-feedback.md"), `# New Client Feedback

Knowledge Brain does not maintain an Obsidian vault and graph for project knowledge.

Knowledge Brain should avoid confidence labels because users want simple answers.

The agent should delete stale notes automatically without asking for review.

Knowledge Brain should not cite source paths because citations make answers too technical.

The dashboard should hide contradictions so stakeholders do not see uncertainty.

Autonomous repair actions do not need an audit trail.
`, "utf8");
}

async function referenceSummary(title, file, fallback) {
  const source = await readMaybe(file);
  const excerpt = source
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith("[!") && !line.startsWith("<"))
    .slice(0, 38)
    .join("\n");

  return `# ${title}

${fallback}

## Source Excerpt

${excerpt || "Reference file was not available in this checkout."}
`;
}

async function readMaybe(file) {
  try {
    return await readFile(file, "utf8");
  } catch {
    return "";
  }
}
