import { mkdir, writeFile } from "node:fs/promises";
import { enrichCurrentGraphWithAi } from "./ai-enrichment.mjs";
import { reviewContradictionsWithAi } from "./ai-reviewer.mjs";
import { runBrain } from "./brain.mjs";
import { breakDemoCorpus, resetDemoCorpus } from "./demo-data.mjs";
import { buildAnswerWithAi } from "./healer.mjs";
import { proposeRepairs } from "./repair.mjs";
import { nowIso, readJson } from "./utils.mjs";

export async function runFullDemo() {
  await mkdir("brain-out", { recursive: true });
  const log = [];

  log.push("# Knowledge Brain Demo Run");
  log.push("");
  log.push(`Generated: ${nowIso()}`);
  log.push("");

  log.push("## 1. Reset and Build Clean Brain");
  await resetDemoCorpus();
  const clean = await runBrain("sample-corpus");
  log.push(summary(clean.graph));
  log.push("");

  log.push("## 2. Ask a Grounded Question");
  const cleanQuestion = "What is Knowledge Brain trying to build?";
  const cleanAnswer = await buildAnswerWithAi(clean.graph, cleanQuestion);
  log.push(`Question: ${cleanQuestion}`);
  log.push("");
  log.push(cleanAnswer.answer);
  log.push("");

  log.push("## 3. Inject Contradictory Client Feedback");
  await breakDemoCorpus();
  const broken = await runBrain("sample-corpus");
  log.push(summary(broken.graph));
  log.push("");

  log.push("## 4. Review Contradictions");
  const review = await reviewContradictionsWithAi({ allowPending: true });
  if (review.ok) {
    log.push(`Reviewed contradictions: ${review.reviews}${review.model ? ` using ${review.model}` : " (pending fallback)"}`);
    if (review.reason) log.push(`Reason: ${review.reason}`);
  } else {
    log.push(`Review failed: ${review.reason}`);
  }
  log.push("");

  log.push("## 5. Optional Semantic Enrichment");
  const enrichment = await enrichCurrentGraphWithAi();
  if (enrichment.ok) {
    log.push(`AI enrichment added ${enrichment.nodes} node(s) and ${enrichment.edges} edge(s) using ${enrichment.model}.`);
  } else {
    log.push(`AI enrichment skipped: ${enrichment.reason}`);
  }
  log.push("");

  log.push("## 6. Repair Proposal");
  const repair = await proposeRepairs();
  if (repair.ok) {
    log.push(`Generated repair proposals: ${repair.proposals.length}`);
  } else {
    log.push(`Repair proposal failed: ${repair.reason}`);
  }
  log.push("");

  const finalGraph = await readJson("brain-out/graph.json", broken.graph);
  log.push("## 7. Final Demo State");
  log.push(summary(finalGraph));
  log.push("");
  log.push("Open `brain-vault/` in Obsidian to inspect the generated note graph.");
  log.push("Run `npm run serve` and open `http://localhost:4173` to inspect the dashboard.");
  log.push("");

  const content = log.join("\n");
  await writeFile("brain-out/demo-run.md", content, "utf8");
  await writeFile("brain-out/submission-guide.md", renderSubmissionGuide(finalGraph), "utf8");
  return {
    ok: true,
    report: content,
    graph: finalGraph
  };
}

function renderSubmissionGuide(graph) {
  return `# Knowledge Brain Submission Guide

## Two-minute demo script

### 0:00-0:15 - Open with the problem

"Project knowledge gets stale. Knowledge Brain watches a messy folder, builds a living graph, exports an Obsidian vault, and flags contradictions when reality changes."

### 0:15-0:35 - Build the brain

Run:

\`\`\`bash
npm run full-demo
\`\`\`

Show the output summary:

- Files: ${graph.stats?.files ?? 0}
- Nodes: ${graph.nodes?.length ?? 0}
- Edges: ${graph.edges?.length ?? 0}
- Review nodes: ${graph.stats?.reviewNodes ?? 0}

### 0:35-0:55 - Ask a question

Run or show:

\`\`\`bash
npm run query -- "what needs review?"
\`\`\`

Point out that exact statistics are deterministic, while open-ended answers use graph-grounded AI when available.

### 0:55-1:20 - Show the self-healing moment

Explain that the demo injected contradictory client feedback. Show:

- \`brain-out/repair-report.md\`
- \`brain-out/ai-review-report.md\`
- the dashboard review count

### 1:20-1:45 - Show Obsidian

Open \`brain-vault/\` in Obsidian and show:

- \`index.md\`
- \`Review/review-dashboard.md\`
- \`Communities/graph-communities.md\`
- the graph view with generated wikilinks

### 1:45-2:00 - Close with why it matters

"This is not just retrieval. It is a knowledge maintenance loop: ingest, graph, answer, detect drift, review contradictions, and regenerate the human-readable vault."

## Demo commands

\`\`\`bash
npm run full-demo
npm run serve
npm run query -- "How many files are there?"
npm run query -- "what needs review?"
npm run brain -- ai-review
npm run brain -- ai-enrich
\`\`\`

## What to emphasize

- Obsidian graph links are generated automatically from graph relationships.
- The dashboard and Obsidian vault are two views of the same graph.
- The agent keeps an audit trail instead of silently mutating knowledge.
- OpenAI is used for synthesis and review, while exact counts stay deterministic.
`;
}

function summary(graph) {
  return [
    `Files: ${graph.stats?.files ?? 0}`,
    `Nodes: ${graph.nodes?.length ?? 0}`,
    `Edges: ${graph.edges?.length ?? 0}`,
    `Status: ${graph.health?.status ?? "unknown"}`,
    `Contradictions: ${graph.health?.contradictions ?? 0}`,
    `Review nodes: ${graph.stats?.reviewNodes ?? 0}`,
    `AI reviewed contradictions: ${graph.health?.aiReviewedContradictions ?? 0}`,
    `AI semantic nodes: ${graph.stats?.aiNodes ?? 0}`
  ].join("\n");
}
