import { writeFile } from "node:fs/promises";
import { GRAPH_FILE, RUNS_FILE, appendAudit } from "./brain.mjs";
import { createOpenAIResponse } from "./openai-client.mjs";
import { nowIso, readJson } from "./utils.mjs";

export async function generateBrief() {
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) return { ok: false, reason: "No graph found." };
  const runs = await readJson(RUNS_FILE, []);
  const reviewEdges = (graph.edges ?? []).filter((edge) => edge.relation === "contradicts" || edge.confidence === "AMBIGUOUS");
  const reviewNodes = (graph.nodes ?? []).filter((node) => node.tags?.includes("needs-review"));
  const aiNodes = (graph.nodes ?? []).filter((node) => node.tags?.includes("ai-enriched"));

  const fallback = renderFallbackBrief(graph, runs, reviewNodes, reviewEdges, aiNodes);
  const ai = await createOpenAIResponse({
    instructions: [
      "Write a concise project intelligence brief for an autonomous knowledge agent dashboard.",
      "Use only the provided graph/run facts.",
      "Include: current state, key risks, suggested next actions, and what changed.",
      "Keep it under 350 words."
    ].join("\n"),
    input: JSON.stringify({
      graph: {
        files: graph.stats?.files,
        nodes: graph.nodes?.length,
        edges: graph.edges?.length,
        health: graph.health,
        aiNodes: aiNodes.map(pickNode).slice(0, 10),
        reviewNodes: reviewNodes.map(pickNode).slice(0, 10),
        reviewEdges: reviewEdges.map((edge) => ({
          relation: edge.relation,
          confidence: edge.confidence,
          review: edge.meta?.aiReview
        })).slice(0, 10)
      },
      runs: runs.slice(-5)
    }, null, 2),
    maxOutputTokens: 700,
    temperature: 0.2
  });

  const brief = ai.ok && ai.text ? ai.text : fallback;
  await writeFile("brain-out/brief.md", brief, "utf8");
  await appendAudit("brief.generate", `Generated project intelligence brief${ai.ok ? " with AI" : " with fallback"}.`, { model: ai.model, fallback: !ai.ok });
  return { ok: true, brief, mode: ai.ok ? "openai" : "fallback", reason: ai.reason };
}

function pickNode(node) {
  return {
    id: node.id,
    type: node.type,
    label: node.label,
    summary: node.summary,
    sourcePath: node.sourcePath,
    tags: node.tags
  };
}

function renderFallbackBrief(graph, runs, reviewNodes, reviewEdges, aiNodes) {
  return `# Knowledge Brain Brief

Generated: ${nowIso()}

## Current State

Knowledge Brain is tracking ${graph.stats?.files ?? 0} source files with ${graph.nodes?.length ?? 0} graph nodes and ${graph.edges?.length ?? 0} edges. Current health is ${graph.health?.status ?? "unknown"}.

## Review Queue

There are ${reviewNodes.length} nodes needing review and ${reviewEdges.length} ambiguous or contradiction edges.

## AI Enrichment

The graph contains ${aiNodes.length} AI-enriched semantic nodes.

## Recent Runs

${runs.slice(-3).map((run) => `- ${run.reason}: ${run.graph?.nodes ?? 0} nodes, ${run.graph?.edges ?? 0} edges`).join("\n") || "- No runs recorded."}

## Suggested Next Action

Open the repair proposals, resolve the contradiction, and rerun the watcher to verify the vault/dashboard update.
`;
}
