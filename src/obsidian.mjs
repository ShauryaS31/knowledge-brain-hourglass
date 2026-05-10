import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ensureDir, readJson, slugify } from "./utils.mjs";

export async function exportObsidianVault(graph, vaultDir) {
  await rm(vaultDir, { recursive: true, force: true });
  await ensureDir(vaultDir);
  for (const folder of ["Concepts", "Claims", "Sources", "Review", "Review/Resolutions", "Decisions", "Risks", "Rationales", "Questions", "Insights", "Symbols", "Sections", "Communities", "Demo"]) {
    await ensureDir(path.join(vaultDir, folder));
  }

  const noteById = new Map();
  const usedPaths = new Set();
  for (const node of graph.nodes) {
    const folder = folderFor(node);
    const filename = uniqueFilename(node, usedPaths, folder);
    const notePath = path.join(folder, filename).replaceAll("\\", "/");
    noteById.set(node.id, notePath);
  }

  for (const node of graph.nodes) {
    const notePath = path.join(vaultDir, noteById.get(node.id));
    await ensureDir(path.dirname(notePath));
    await writeFile(notePath, renderNodeNote(node, graph, noteById), "utf8");
  }

  await writeFile(path.join(vaultDir, "index.md"), renderIndex(graph, noteById), "utf8");
  await writeFile(path.join(vaultDir, "Review", "repair-report.md"), renderVaultRepair(graph, noteById), "utf8");
  await writeFile(path.join(vaultDir, "Review", "review-dashboard.md"), renderReviewDashboard(graph, noteById), "utf8");
  await writeRepairProposalNotes(vaultDir);
  await writeFile(path.join(vaultDir, "Communities", "graph-communities.md"), renderCommunities(graph, noteById), "utf8");
  await writeFile(path.join(vaultDir, "Decisions", "project-decisions.md"), renderTypedHub(graph, noteById, "decision", "Project Decisions"), "utf8");
  await writeFile(path.join(vaultDir, "Risks", "risk-register.md"), renderTypedHub(graph, noteById, "risk", "Risk Register"), "utf8");
  await writeFile(path.join(vaultDir, "Questions", "open-questions.md"), renderTypedHub(graph, noteById, "question", "Open Questions"), "utf8");
  await writeFile(path.join(vaultDir, "Demo", "submission-guide.md"), renderDemoGuide(graph), "utf8");
  await writeFile(path.join(vaultDir, "Knowledge Brain Map.canvas"), JSON.stringify(renderCanvas(graph, noteById), null, 2), "utf8");
}

function folderFor(node) {
  if (node.tags?.includes("needs-review")) return "Review";
  if (node.type === "resolution") return "Review/Resolutions";
  if (node.type === "claim") return "Claims";
  if (node.type === "source") return "Sources";
  if (node.type === "decision") return "Decisions";
  if (node.type === "risk") return "Risks";
  if (node.type === "rationale") return "Rationales";
  if (node.type === "question") return "Questions";
  if (node.type === "insight") return "Insights";
  if (node.type === "symbol") return "Symbols";
  if (node.type === "section") return "Sections";
  return "Concepts";
}

function renderNodeNote(node, graph, noteById) {
  const outgoing = highSignalEdges(graph.edges.filter((edge) => edge.source === node.id), node);
  const incoming = highSignalEdges(graph.edges.filter((edge) => edge.target === node.id), node);
  const lines = [];
  lines.push("---");
  lines.push(`id: ${node.id}`);
  lines.push(`type: ${node.type}`);
  lines.push(`source: ${JSON.stringify(node.sourcePath ?? "")}`);
  lines.push(`stale: ${Boolean(node.stale)}`);
  lines.push(`tags: [${vaultTags(node).map((tag) => JSON.stringify(tag)).join(", ")}]`);
  lines.push(`aliases: [${JSON.stringify(readableAlias(node.label))}]`);
  lines.push("---");
  lines.push("");
  lines.push(`# ${node.label}`);
  lines.push("");
  lines.push(node.summary || "No summary yet.");
  lines.push("");
  if (node.tags.includes("needs-review")) {
    lines.push("> [!warning] Needs review");
    lines.push("> Knowledge Brain flagged this note because it is ambiguous, contradictory, or weakly connected.");
    lines.push("");
  }
  if (node.tags.includes("ai-enriched")) {
    lines.push("> [!info] AI enriched");
    lines.push(`> Created by semantic enrichment${node.meta?.model ? ` using ${node.meta.model}` : ""}.`);
    lines.push("");
  }
  const reviews = reviewsForNode(node, graph);
  if (reviews.length) {
    lines.push("## AI Review");
    lines.push("");
    for (const review of reviews) {
      lines.push(`> [!warning] ${review.classification}`);
      lines.push(`> ${review.explanation}`);
      lines.push(`> Action: ${review.recommendedAction}`);
      lines.push("");
    }
  }
  if (node.evidence?.length) {
    lines.push("## Evidence");
    lines.push("");
    for (const evidence of node.evidence) {
      const line = evidence.lineStart ? `:${evidence.lineStart}` : "";
      lines.push(`- ${evidence.sourcePath}${line}${evidence.quote ? ` - "${evidence.quote}"` : ""}`);
    }
    lines.push("");
  }
  if (outgoing.length || incoming.length) {
    lines.push("## Links");
    lines.push("");
    for (const edge of outgoing) {
      const target = graph.nodes.find((item) => item.id === edge.target);
      if (target) lines.push(`- ${edge.relation} -> [[${withoutExt(noteById.get(target.id))}|${target.label}]] (${edge.confidence}, ${edge.confidenceScore})`);
    }
    for (const edge of incoming) {
      const source = graph.nodes.find((item) => item.id === edge.source);
      if (source) lines.push(`- [[${withoutExt(noteById.get(source.id))}|${source.label}]] -> ${edge.relation} (${edge.confidence}, ${edge.confidenceScore})`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function renderIndex(graph, noteById) {
  const lines = [];
  lines.push("# Knowledge Brain Vault");
  lines.push("");
  lines.push(`Generated: ${graph.generatedAt}`);
  lines.push("");
  lines.push("## Health");
  lines.push("");
  lines.push(`- Status: ${graph.health?.status ?? "unknown"}`);
  lines.push(`- Nodes: ${graph.nodes.length}`);
  lines.push(`- Edges: ${graph.edges.length}`);
  lines.push(`- Contradictions: ${graph.health?.contradictions ?? 0}`);
  lines.push(`- Review nodes: ${graph.stats?.reviewNodes ?? 0}`);
  lines.push("");
  lines.push("## Start Here");
  lines.push("");
  for (const node of graph.nodes.filter((item) => item.type === "source").slice(0, 12)) {
    lines.push(`- [[${withoutExt(noteById.get(node.id))}|${node.label}]]`);
  }
  lines.push("");
  lines.push("## Review");
  lines.push("");
  lines.push("- [[Review/repair-report|Repair report]]");
  lines.push("- [[Review/review-dashboard|Review dashboard]]");
  lines.push("- [[Communities/graph-communities|Graph communities]]");
  for (const node of graph.nodes.filter((item) => item.tags.includes("needs-review")).slice(0, 12)) {
    lines.push(`- [[${withoutExt(noteById.get(node.id))}|${node.label}]]`);
  }
  return lines.join("\n");
}

function renderTypedHub(graph, noteById, type, title) {
  const lines = [];
  lines.push(`# ${title}`);
  lines.push("");
  const nodes = graph.nodes.filter((node) => node.type === type || node.tags.includes(type));
  if (!nodes.length) {
    lines.push(`No ${title.toLowerCase()} have been generated yet. Run AI enrichment to create higher-level semantic nodes.`);
    return lines.join("\n");
  }
  for (const node of nodes) {
    lines.push(`- [[${withoutExt(noteById.get(node.id))}|${node.label}]] - ${node.summary}`);
  }
  return lines.join("\n");
}

function renderDemoGuide(graph) {
  return `# Demo Guide

## Story

Knowledge Brain is a self-healing knowledge agent. It watches a messy source folder, builds a graph, writes an Obsidian vault, answers with citations, and flags contradictions when the source material changes.

## Current State

- Files: ${graph.stats?.files ?? 0}
- Nodes: ${graph.nodes?.length ?? 0}
- Edges: ${graph.edges?.length ?? 0}
- Review nodes: ${graph.stats?.reviewNodes ?? 0}
- Contradictions: ${graph.health?.contradictions ?? 0}

## Record This

1. Run \`npm run full-demo\`.
2. Open the dashboard with \`npm run serve\`.
3. Ask "what needs review?"
4. Open [[Review/review-dashboard]].
5. Open [[Knowledge Brain Map.canvas]].
6. Show that the raw graph exists, but use this Canvas as the explanation layer.
`;
}

function renderVaultRepair(graph, noteById) {
  const lines = [];
  lines.push("# Repair Report");
  lines.push("");
  lines.push(`Status: ${graph.health?.status ?? "unknown"}`);
  lines.push("");
  lines.push("## Needs Review");
  lines.push("");
  const review = graph.nodes.filter((node) => node.tags.includes("needs-review"));
  if (!review.length) lines.push("- Nothing needs review.");
  for (const node of review) {
    lines.push(`- [[${withoutExt(noteById.get(node.id))}|${node.label}]]`);
  }
  lines.push("");
  lines.push("## Repair Proposals");
  lines.push("");
  lines.push("- [[Review/Resolutions/repair-proposals|Repair proposals]]");
  return lines.join("\n");
}

async function writeRepairProposalNotes(vaultDir) {
  const data = await readJson("brain-out/repair-proposals.json", { proposals: [] });
  const proposals = data.proposals ?? [];
  const lines = [];
  lines.push("# Repair Proposals");
  lines.push("");
  if (!proposals.length) {
    lines.push("No repair proposals have been generated yet.");
  }
  for (const proposal of proposals) {
    const filename = `${slugify(proposal.title).slice(0, 70)}.md`;
    lines.push(`- [[Review/Resolutions/${withoutExt(filename)}|${proposal.title}]] - ${proposal.status}`);
    await writeFile(path.join(vaultDir, "Review", "Resolutions", filename), renderRepairProposal(proposal), "utf8");
  }
  await writeFile(path.join(vaultDir, "Review", "Resolutions", "repair-proposals.md"), lines.join("\n"), "utf8");
}

function renderRepairProposal(proposal) {
  const lines = [];
  lines.push(`# ${proposal.title}`);
  lines.push("");
  lines.push("---");
  lines.push(`status: ${proposal.status}`);
  lines.push(`classification: ${proposal.classification}`);
  lines.push(`edge: ${proposal.edgeId}`);
  lines.push("---");
  lines.push("");
  lines.push(`> [!warning] ${proposal.classification}`);
  lines.push(`> ${proposal.summary}`);
  lines.push("");
  lines.push("## Recommended Action");
  lines.push("");
  lines.push(proposal.recommendedAction);
  lines.push("");
  lines.push("## Source Claim");
  lines.push("");
  lines.push(proposal.sourceNode?.summary ?? "");
  lines.push("");
  lines.push("## Conflicting Claim");
  lines.push("");
  lines.push(proposal.targetNode?.summary ?? "");
  lines.push("");
  lines.push("## Status");
  lines.push("");
  lines.push(proposal.status);
  return lines.join("\n");
}

function renderReviewDashboard(graph, noteById) {
  const lines = [];
  lines.push("# Review Dashboard");
  lines.push("");
  lines.push(`Status: ${graph.health?.status ?? "unknown"}`);
  lines.push(`AI-reviewed contradictions: ${graph.health?.aiReviewedContradictions ?? 0}`);
  lines.push(`True contradictions: ${graph.health?.trueContradictions ?? 0}`);
  lines.push(`Stale contradictions: ${graph.health?.staleContradictions ?? 0}`);
  lines.push(`Needs human review: ${graph.health?.needsHumanReview ?? 0}`);
  lines.push("");
  lines.push("## Possible Contradictions");
  lines.push("");
  const contradictionEdges = graph.edges.filter((edge) => edge.relation === "contradicts");
  if (!contradictionEdges.length) lines.push("- None.");
  for (const edge of contradictionEdges) {
    const source = graph.nodes.find((node) => node.id === edge.source);
    const target = graph.nodes.find((node) => node.id === edge.target);
    const review = edge.meta?.aiReview;
    lines.push(`- [[${withoutExt(noteById.get(source?.id))}|${source?.label ?? edge.source}]] conflicts with [[${withoutExt(noteById.get(target?.id))}|${target?.label ?? edge.target}]]`);
    if (review) {
      lines.push(`  - Classification: ${review.classification}`);
      lines.push(`  - Action: ${review.recommendedAction}`);
    }
  }
  lines.push("");
  lines.push("## Ambiguous Edges");
  lines.push("");
  const ambiguous = graph.edges.filter((edge) => edge.confidence === "AMBIGUOUS").slice(0, 30);
  if (!ambiguous.length) lines.push("- None.");
  for (const edge of ambiguous) {
    const source = graph.nodes.find((node) => node.id === edge.source);
    const target = graph.nodes.find((node) => node.id === edge.target);
    lines.push(`- ${edge.relation}: [[${withoutExt(noteById.get(source?.id))}|${source?.label ?? edge.source}]] -> [[${withoutExt(noteById.get(target?.id))}|${target?.label ?? edge.target}]]`);
  }
  return lines.join("\n");
}

function renderCommunities(graph, noteById) {
  const components = connectedComponents(graph).slice(0, 12);
  const lines = [];
  lines.push("# Graph Communities");
  lines.push("");
  lines.push("These communities are generated from connected components in the graph so Obsidian has hub notes that visibly join related areas.");
  lines.push("");
  components.forEach((component, index) => {
    const nodes = component
      .map((id) => graph.nodes.find((node) => node.id === id))
      .filter(Boolean)
      .slice(0, 25);
    lines.push(`## Community ${index + 1}`);
    lines.push("");
    for (const node of nodes) {
      lines.push(`- [[${withoutExt(noteById.get(node.id))}|${node.label}]]`);
    }
    lines.push("");
  });
  return lines.join("\n");
}

function uniqueFilename(node, usedPaths, folder) {
  const base = slugify(readableAlias(node.label)).slice(0, 72) || slugify(node.id).slice(0, 40);
  let filename = `${base}.md`;
  let key = `${folder}/${filename}`;
  if (!usedPaths.has(key)) {
    usedPaths.add(key);
    return filename;
  }
  filename = `${base}-${slugify(node.id).slice(0, 8)}.md`;
  key = `${folder}/${filename}`;
  usedPaths.add(key);
  return filename;
}

function readableAlias(label) {
  return String(label)
    .replace(/^\[\[|\]\]$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

function vaultTags(node) {
  return [...new Set([
    node.type,
    ...(node.tags ?? []),
    node.tags?.includes("needs-review") ? "needs-review" : null,
    node.sourcePath ? "has-source" : null
  ].filter(Boolean))];
}

function highSignalEdges(edges, node) {
  const ranked = edges
    .filter((edge) => {
      if (edge.relation !== "contains") return true;
      return node.type === "source" || edge.confidence === "AMBIGUOUS";
    })
    .sort((a, b) => edgeRank(b) - edgeRank(a));
  const containsBudget = node.type === "source" ? 8 : 3;
  let containsCount = 0;
  const out = [];
  for (const edge of ranked) {
    if (edge.relation === "contains") {
      containsCount++;
      if (containsCount > containsBudget) continue;
    }
    out.push(edge);
    if (out.length >= 18) break;
  }
  return out;
}

function edgeRank(edge) {
  if (edge.relation === "contradicts") return 100;
  if (edge.meta?.aiReview) return 95;
  if (edge.confidence === "AMBIGUOUS") return 90;
  if (["supports", "updates", "explains", "depends_on"].includes(edge.relation)) return 80;
  if (edge.relation === "duplicates") return 60;
  if (edge.relation === "references") return 50;
  if (edge.relation === "contains") return 10;
  return 30;
}

function reviewsForNode(node, graph) {
  return graph.edges
    .filter((edge) => (edge.source === node.id || edge.target === node.id) && edge.meta?.aiReview)
    .map((edge) => edge.meta.aiReview);
}

function connectedComponents(graph) {
  const adjacency = new Map();
  for (const node of graph.nodes) adjacency.set(node.id, new Set());
  for (const edge of graph.edges) {
    if (!adjacency.has(edge.source) || !adjacency.has(edge.target)) continue;
    adjacency.get(edge.source).add(edge.target);
    adjacency.get(edge.target).add(edge.source);
  }

  const seen = new Set();
  const components = [];
  for (const node of graph.nodes) {
    if (seen.has(node.id)) continue;
    const stack = [node.id];
    const component = [];
    seen.add(node.id);
    while (stack.length) {
      const id = stack.pop();
      component.push(id);
      for (const next of adjacency.get(id) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length);
}

function renderCanvas(graph, noteById) {
  const nodes = [];
  const edges = [];
  const addText = (id, text, x, y, width = 360, height = 160, color = "1") => {
    nodes.push({ id, type: "text", text, x, y, width, height, color });
  };
  const addFile = (id, nodeId, x, y, width = 280, height = 120, color = "4") => {
    const notePath = noteById.get(nodeId);
    if (!notePath) return false;
    const source = graph.nodes.find((node) => node.id === nodeId);
    nodes.push({ id, type: "file", file: notePath, x, y, width, height, color });
    return source;
  };
  const addEdge = (fromNode, toNode, label = "") => {
    edges.push({
      id: `${fromNode}_${toNode}`.slice(0, 64),
      fromNode,
      fromSide: "right",
      toNode,
      toSide: "left",
      label
    });
  };

  addText("problem", "# Problem\nProject knowledge gets stale, contradictory, and hard to inspect across tools.", -1020, -160, 320, 160, "2");
  addText("agent", "# Knowledge Brain\nIngests sources, builds a graph, answers with citations, reviews contradictions, and regenerates an Obsidian vault.", -540, -160, 360, 180, "4");
  addText("outputs", "# Outputs\n- graph.json\n- dashboard\n- Obsidian vault\n- audit trail\n- review reports", -40, -160, 300, 190, "5");
  addText("demo", "# Demo Moment\nInject contradictory feedback, then show the review dashboard and updated graph.", 480, -160, 340, 160, "6");
  addEdge("problem", "agent", "watch");
  addEdge("agent", "outputs", "writes");
  addEdge("outputs", "demo", "shows");

  const sourceNodes = graph.nodes.filter((node) => node.type === "source").slice(0, 4);
  sourceNodes.forEach((node, index) => {
    const id = `source_${index}`;
    if (addFile(id, node.id, -1020 + index * 300, 180, 260, 110, "3")) {
      addEdge(id, "agent", "input");
    }
  });

  const reviewNodes = graph.nodes.filter((node) => node.tags.includes("needs-review")).slice(0, 2);
  reviewNodes.forEach((node, index) => {
    const id = `review_${index}`;
    if (addFile(id, node.id, 900, 80 + index * 160, 360, 130, "1")) {
      addEdge("agent", id, "flags");
    }
  });

  const hubFiles = [
    ["vault_index", "index.md", -1020, 460, "4"],
    ["review_dashboard", "Review/review-dashboard.md", -620, 460, "1"],
    ["communities", "Communities/graph-communities.md", -220, 460, "5"],
    ["repairs", "Review/Resolutions/repair-proposals.md", 220, 460, "1"],
    ["submission", "Demo/submission-guide.md", 620, 460, "6"]
  ];
  for (const [id, file, x, y, color] of hubFiles) {
    nodes.push({ id, type: "file", file, x, y, width: 320, height: 120, color });
    addEdge("outputs", id, "open");
  }

  return { nodes, edges };
}

function withoutExt(notePath = "") {
  return notePath.replace(/\.md$/i, "");
}
