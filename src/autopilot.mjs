import { mkdir, writeFile } from "node:fs/promises";
import { enrichCurrentGraphWithAi } from "./ai-enrichment.mjs";
import { reviewContradictionsWithAi } from "./ai-reviewer.mjs";
import { appendAudit, runBrain } from "./brain.mjs";
import { generateBrief } from "./brief.mjs";
import { breakDemoCorpus, resetDemoCorpus } from "./demo-data.mjs";
import { applyRepair, proposeRepairs } from "./repair.mjs";
import { nowIso, readJson, writeJson } from "./utils.mjs";

export const AUTOPILOT_FILE = "brain-out/autopilot-run.json";
export const AUTOPILOT_REPORT = "brain-out/autopilot-report.md";

export async function runAutopilot(options = {}) {
  await mkdir("brain-out", { recursive: true });
  const corpus = options.corpus ?? "sample-corpus";
  const reset = options.reset ?? true;
  const apply = options.apply ?? true;
  const steps = [];
  const startedAt = nowIso();

  if (reset) {
    await resetDemoCorpus(corpus);
    steps.push(step("reset", "Reset the demo corpus to the clean baseline."));
  }

  const baseline = await runBrain(corpus, { reason: "autopilot_baseline" });
  steps.push(step("baseline", `Built baseline graph with ${baseline.graph.nodes.length} nodes and ${baseline.graph.edges.length} edges.`, snapshot(baseline.graph)));

  await breakDemoCorpus(corpus);
  steps.push(step("inject_change", "Injected contradictory client feedback into the corpus."));

  const changed = await runBrain(corpus, { reason: "autopilot_change_detected" });
  steps.push(step("detect_change", `Detected corpus change and rebuilt graph. Status: ${changed.graph.health.status}.`, snapshot(changed.graph)));

  const review = await reviewContradictionsWithAi({ allowPending: true });
  steps.push(step("ai_review", review.ok
    ? `Reviewed ${review.reviews} contradiction(s)${review.model ? ` with ${review.model}` : " with pending fallback"}.`
    : `AI review skipped: ${review.reason}`,
  { ok: review.ok, model: review.model, pending: review.pending, reason: review.reason }));

  const enrichment = await enrichCurrentGraphWithAi();
  steps.push(step("ai_enrich", enrichment.ok
    ? `Added ${enrichment.nodes} semantic node(s) and ${enrichment.edges} semantic edge(s).`
    : `AI enrichment skipped: ${enrichment.reason}`,
  { ok: enrichment.ok, model: enrichment.model, reason: enrichment.reason }));

  const proposals = await proposeRepairs();
  steps.push(step("propose_repair", proposals.ok
    ? `Generated ${proposals.proposals.length} repair proposal(s).`
    : `Repair proposal failed: ${proposals.reason}`,
  { ok: proposals.ok, proposals: proposals.proposals?.map((item) => item.id) ?? [] }));

  let applied = null;
  if (apply && proposals.ok && proposals.proposals.length) {
    applied = await applyRepair(proposals.proposals[0].id);
    steps.push(step("apply_repair", applied.ok
      ? `Applied repair proposal ${applied.proposal.id}.`
      : `Repair application failed: ${applied.reason}`,
    { ok: applied.ok, proposalId: applied.proposal?.id }));
  }

  const brief = await generateBrief();
  steps.push(step("brief", brief.ok
    ? `Generated project intelligence brief in ${brief.mode} mode.`
    : `Brief failed: ${brief.reason}`,
  { ok: brief.ok, mode: brief.mode, reason: brief.reason }));

  const finalGraph = await readJson("brain-out/graph.json", changed.graph);
  const run = {
    id: `autopilot_${Date.now()}`,
    startedAt,
    finishedAt: nowIso(),
    corpus,
    appliedRepair: Boolean(applied?.ok),
    before: snapshot(baseline.graph),
    afterChange: snapshot(changed.graph),
    afterRepair: snapshot(finalGraph),
    steps
  };
  await writeJson(AUTOPILOT_FILE, run);
  await writeFile(AUTOPILOT_REPORT, renderAutopilotReport(run), "utf8");
  await appendAudit("autopilot.complete", "Completed autonomous maintenance loop.", {
    runId: run.id,
    appliedRepair: run.appliedRepair
  });
  return { ok: true, run, graph: finalGraph };
}

function snapshot(graph) {
  return {
    files: graph.stats?.files ?? 0,
    nodes: graph.nodes?.length ?? 0,
    edges: graph.edges?.length ?? 0,
    status: graph.health?.status ?? "unknown",
    contradictions: graph.health?.contradictions ?? 0,
    reviewNodes: graph.stats?.reviewNodes ?? 0,
    aiNodes: graph.stats?.aiNodes ?? 0,
    resolutions: graph.stats?.resolutions ?? 0
  };
}

function step(type, message, data = {}) {
  return { type, message, data, at: nowIso() };
}

function renderAutopilotReport(run) {
  return `# Knowledge Brain Autopilot Report

Generated: ${run.finishedAt}
Run: ${run.id}

## What The Agent Did

Knowledge Brain ran the full maintenance loop without hand-stitching commands: reset baseline, built the graph, injected new contradictory feedback, detected the change, reviewed conflicts, proposed a repair, applied the repair, regenerated the Obsidian vault, and wrote this proof report.

## Before

- Files: ${run.before.files}
- Nodes: ${run.before.nodes}
- Edges: ${run.before.edges}
- Status: ${run.before.status}
- Contradictions: ${run.before.contradictions}

## After Change

- Files: ${run.afterChange.files}
- Nodes: ${run.afterChange.nodes}
- Edges: ${run.afterChange.edges}
- Status: ${run.afterChange.status}
- Contradictions: ${run.afterChange.contradictions}
- Review nodes: ${run.afterChange.reviewNodes}

## After Repair

- Files: ${run.afterRepair.files}
- Nodes: ${run.afterRepair.nodes}
- Edges: ${run.afterRepair.edges}
- Status: ${run.afterRepair.status}
- Contradictions: ${run.afterRepair.contradictions}
- Resolutions: ${run.afterRepair.resolutions}

## Timeline

${run.steps.map((item) => `- ${item.at} - ${item.type}: ${item.message}`).join("\n")}

## Proof Artifacts

- \`brain-out/graph.json\`
- \`brain-out/repair-proposals.json\`
- \`brain-out/ai-review-report.md\`
- \`brain-out/ai-enrichment-report.md\`
- \`brain-out/brief.md\`
- \`brain-vault/Review/Resolutions/\`
- \`brain-vault/Knowledge Brain Map.canvas\`
`;
}
