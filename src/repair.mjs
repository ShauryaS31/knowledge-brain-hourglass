import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { appendAudit, GRAPH_FILE, VAULT_DIR } from "./brain.mjs";
import { exportObsidianVault } from "./obsidian.mjs";
import { nowIso, readJson, slugify, writeJson } from "./utils.mjs";

export async function proposeRepairs() {
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) return { ok: false, reason: "No graph found." };

  const proposals = [];
  for (const edge of graph.edges.filter((item) => item.relation === "contradicts")) {
    const source = graph.nodes.find((node) => node.id === edge.source);
    const target = graph.nodes.find((node) => node.id === edge.target);
    const review = edge.meta?.aiReview;
    proposals.push({
      id: `repair_${slugify(edge.id).slice(0, 80)}`,
      edgeId: edge.id,
      status: "proposed",
      classification: review?.classification ?? "needs_human_review",
      title: `Resolve conflict: ${source?.label ?? edge.source}`,
      summary: review?.explanation ?? "Two claims appear to contradict each other.",
      recommendedAction: review?.recommendedAction ?? "Review both claims and mark the outdated or incorrect one.",
      sourceNode: summarize(source),
      targetNode: summarize(target),
      createdAt: nowIso()
    });
  }

  await writeJson("brain-out/repair-proposals.json", { generatedAt: nowIso(), proposals });
  await mkdir(path.join(VAULT_DIR, "Review", "Resolutions"), { recursive: true });
  for (const proposal of proposals) {
    await writeFile(path.join(VAULT_DIR, "Review", "Resolutions", `${slugify(proposal.title).slice(0, 70)}.md`), renderProposal(proposal), "utf8");
  }
  await appendAudit("repair.propose", `Generated ${proposals.length} repair proposal(s).`);
  return { ok: true, proposals };
}

export async function applyRepair(proposalId) {
  const graph = await readJson(GRAPH_FILE, null);
  const data = await readJson("brain-out/repair-proposals.json", { proposals: [] });
  const proposal = data.proposals.find((item) => item.id === proposalId) ?? data.proposals[0];
  if (!graph || !proposal) return { ok: false, reason: "No repair proposal found." };

  const resolutionNode = {
    id: `resolution_${slugify(proposal.id)}`,
    type: "resolution",
    label: proposal.title,
    summary: `Resolution proposal applied: ${proposal.recommendedAction}`,
    sourcePath: "repair-proposals",
    sourceHash: null,
    evidence: [],
    stale: false,
    tags: ["resolution", "agent-action", "ai-reviewed"],
    meta: { proposal },
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  graph.nodes.push(resolutionNode);
  const conflictEdge = graph.edges.find((edge) => edge.id === proposal.edgeId);
  if (conflictEdge) {
    conflictEdge.relation = "resolved_contradiction";
    conflictEdge.confidence = "REVIEWED";
    conflictEdge.meta = {
      ...(conflictEdge.meta ?? {}),
      resolvedBy: resolutionNode.id,
      resolvedAt: nowIso()
    };
  }
  for (const nodeId of [proposal.sourceNode?.id, proposal.targetNode?.id]) {
    const node = graph.nodes.find((item) => item.id === nodeId);
    if (!node) continue;
    node.tags = [...new Set((node.tags ?? []).filter((tag) => tag !== "needs-review").concat("resolved-review"))];
    node.updatedAt = nowIso();
  }
  graph.edges.push({
    id: `${resolutionNode.id}__resolves__${proposal.edgeId}`,
    source: resolutionNode.id,
    target: proposal.sourceNode.id,
    relation: "resolves",
    confidence: "INFERRED",
    confidenceScore: 0.8,
    evidence: []
  });
  graph.stats = {
    ...graph.stats,
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    reviewNodes: graph.nodes.filter((node) => node.tags?.includes("needs-review")).length,
    resolutions: (graph.stats?.resolutions ?? 0) + 1
  };
  graph.health = {
    ...(graph.health ?? {}),
    contradictions: graph.edges.filter((edge) => edge.relation === "contradicts").length,
    status: graph.edges.some((edge) => edge.relation === "contradicts" || edge.relation === "ambiguous") ? "needs_review" : "healthy"
  };
  graph.generatedAt = nowIso();

  proposal.status = "applied";
  proposal.appliedAt = nowIso();
  await writeJson(GRAPH_FILE, graph);
  await writeJson("brain-out/repair-proposals.json", data);
  await appendAudit("repair.apply", `Applied repair proposal ${proposal.id}.`, { proposalId: proposal.id });
  await exportObsidianVault(graph, VAULT_DIR);
  return { ok: true, proposal, graph };
}

function summarize(node) {
  return {
    id: node?.id,
    label: node?.label,
    summary: node?.summary,
    sourcePath: node?.sourcePath,
    evidence: node?.evidence
  };
}

function renderProposal(proposal) {
  return `# ${proposal.title}

> [!warning] ${proposal.classification}
> ${proposal.summary}

## Recommended Action

${proposal.recommendedAction}

## Source Claim

${proposal.sourceNode?.label}

${proposal.sourceNode?.summary}

## Conflicting Claim

${proposal.targetNode?.label}

${proposal.targetNode?.summary}

## Status

${proposal.status}
`;
}
