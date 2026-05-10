import path from "node:path";
import { createOpenAIResponse } from "./openai-client.mjs";
import { edgeId, nowIso, termSet } from "./utils.mjs";

export function computeChanges(previousManifest, scan) {
  const previous = new Map((previousManifest?.sources ?? []).map((source) => [source.relativePath, source]));
  const current = new Map(scan.sources.map((source) => [source.relativePath, source]));

  const added = [];
  const changed = [];
  const unchanged = [];
  const deleted = [];

  for (const source of scan.sources) {
    const old = previous.get(source.relativePath);
    if (!old) added.push(source.relativePath);
    else if (old.hash !== source.hash) changed.push(source.relativePath);
    else unchanged.push(source.relativePath);
  }

  for (const old of previous.values()) {
    if (!current.has(old.relativePath)) deleted.push(old.relativePath);
  }

  return { added, changed, unchanged, deleted };
}

export function healGraph(graph, previousGraph, changes) {
  const events = [];
  const staleSourcePaths = new Set([...changes.changed, ...changes.deleted]);
  const staleNodeIds = [];

  if (previousGraph?.nodes?.length) {
    for (const node of previousGraph.nodes) {
      if (node.sourcePath && staleSourcePaths.has(node.sourcePath)) {
        staleNodeIds.push(node.id);
      }
    }
  }

  const danglingEdges = graph.edges.filter((edge) => {
    const ids = new Set(graph.nodes.map((node) => node.id));
    return !ids.has(edge.source) || !ids.has(edge.target);
  });
  const cleanEdges = graph.edges.filter((edge) => !danglingEdges.some((bad) => bad.id === edge.id));

  const contradictions = cleanEdges.filter((edge) => edge.relation === "contradicts");
  const duplicates = cleanEdges.filter((edge) => edge.relation === "duplicates");
  const ambiguous = cleanEdges.filter((edge) => edge.confidence === "AMBIGUOUS");
  const orphanClaims = findOrphanClaims(graph.nodes, cleanEdges);
  const reviewNodes = flagReviewNodes(graph.nodes, contradictions, ambiguous, orphanClaims);

  if (changes.added.length) {
    events.push(event("ingest.added", `Added ${changes.added.length} new source file(s).`, changes.added));
  }
  if (changes.changed.length) {
    events.push(event("heal.changed", `Rebuilt graph around ${changes.changed.length} changed source file(s).`, changes.changed));
  }
  if (changes.deleted.length) {
    events.push(event("heal.deleted", `Removed knowledge from ${changes.deleted.length} deleted source file(s).`, changes.deleted));
  }
  if (staleNodeIds.length) {
    events.push(event("heal.stale", `Detected ${staleNodeIds.length} stale node(s) from prior graph.`, staleNodeIds.slice(0, 20)));
  }
  if (danglingEdges.length) {
    events.push(event("repair.dangling_edges", `Removed ${danglingEdges.length} dangling edge(s).`, danglingEdges.map((edge) => edge.id).slice(0, 20)));
  }
  if (contradictions.length) {
    events.push(event("review.contradictions", `Found ${contradictions.length} possible contradiction(s).`, contradictions.map((edge) => edge.id).slice(0, 20)));
  }
  if (duplicates.length) {
    events.push(event("repair.duplicates", `Found ${duplicates.length} likely duplicate claim link(s).`, duplicates.map((edge) => edge.id).slice(0, 20)));
  }
  if (orphanClaims.length) {
    events.push(event("review.orphan_claims", `Found ${orphanClaims.length} claim(s) with weak graph support.`, orphanClaims.slice(0, 20)));
  }

  const healed = {
    ...graph,
    generatedAt: nowIso(),
    nodes: reviewNodes,
    edges: cleanEdges,
    health: {
      status: contradictions.length || orphanClaims.length ? "needs_review" : "healthy",
      addedFiles: changes.added.length,
      changedFiles: changes.changed.length,
      unchangedFiles: changes.unchanged.length,
      deletedFiles: changes.deleted.length,
      staleNodesFromPreviousGraph: staleNodeIds.length,
      danglingEdgesRemoved: danglingEdges.length,
      contradictions: contradictions.length,
      duplicateLinks: duplicates.length,
      ambiguousEdges: ambiguous.length,
      orphanClaims: orphanClaims.length
    }
  };

  healed.stats = {
    ...healed.stats,
    nodes: healed.nodes.length,
    edges: healed.edges.length,
    reviewNodes: healed.nodes.filter((node) => node.tags.includes("needs-review")).length
  };

  return {
    graph: healed,
    events,
    report: renderRepairReport(healed, changes, events)
  };
}

function event(type, message, subjects = []) {
  return {
    id: `${type}_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    type,
    message,
    subjects,
    createdAt: nowIso()
  };
}

function findOrphanClaims(nodes, edges) {
  const connected = new Set();
  for (const edge of edges) {
    connected.add(edge.source);
    connected.add(edge.target);
  }
  return nodes
    .filter((node) => node.type === "claim" && !connected.has(node.id))
    .map((node) => node.id);
}

function flagReviewNodes(nodes, contradictions, ambiguous, orphanClaims) {
  const review = new Set(orphanClaims);
  for (const edge of contradictions) {
    review.add(edge.source);
    review.add(edge.target);
  }
  for (const edge of ambiguous) {
    review.add(edge.source);
    review.add(edge.target);
  }

  return nodes.map((node) => {
    if (!review.has(node.id)) return node;
    return {
      ...node,
      tags: [...new Set([...node.tags, "needs-review"])],
      meta: {
        ...node.meta,
        needsReview: true
      }
    };
  });
}

function renderRepairReport(graph, changes, events) {
  const lines = [];
  lines.push("# Knowledge Brain Repair Report");
  lines.push("");
  lines.push(`Generated: ${graph.generatedAt}`);
  lines.push(`Status: ${graph.health.status}`);
  lines.push("");
  lines.push("## Corpus Changes");
  lines.push("");
  lines.push(`- Added files: ${changes.added.length}`);
  lines.push(`- Changed files: ${changes.changed.length}`);
  lines.push(`- Unchanged files: ${changes.unchanged.length}`);
  lines.push(`- Deleted files: ${changes.deleted.length}`);
  lines.push("");
  lines.push("## Graph Health");
  lines.push("");
  lines.push(`- Nodes: ${graph.nodes.length}`);
  lines.push(`- Edges: ${graph.edges.length}`);
  lines.push(`- Possible contradictions: ${graph.health.contradictions}`);
  lines.push(`- Ambiguous edges: ${graph.health.ambiguousEdges}`);
  lines.push(`- Duplicate claim links: ${graph.health.duplicateLinks}`);
  lines.push(`- Orphan claims: ${graph.health.orphanClaims}`);
  lines.push(`- Dangling edges removed: ${graph.health.danglingEdgesRemoved}`);
  lines.push("");
  lines.push("## Agent Events");
  lines.push("");
  if (!events.length) lines.push("- No changes detected. The brain is already current.");
  for (const item of events) {
    lines.push(`- ${item.message}`);
  }
  lines.push("");
  lines.push("## Review Queue");
  lines.push("");
  const reviewNodes = graph.nodes.filter((node) => node.tags.includes("needs-review")).slice(0, 20);
  if (!reviewNodes.length) {
    lines.push("- Nothing needs review.");
  } else {
    for (const node of reviewNodes) {
      lines.push(`- ${node.label} (${node.type}) from ${node.sourcePath ?? "graph"}`);
    }
  }
  return lines.join("\n");
}

export function buildAnswer(graph, question) {
  const statsAnswer = answerStatsQuestion(graph, question);
  if (statsAnswer) return statsAnswer;

  const handoffAnswer = answerRepoOrientationQuestion(graph, question);
  if (handoffAnswer) return handoffAnswer;

  const terms = termSet(question);
  const scored = graph.nodes
    .map((node) => {
      const score = overlapScore(terms, termSet(`${node.label} ${node.summary} ${node.tags.join(" ")}`));
      return { node, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  if (!scored.length) {
    return {
      answer: "I could not find enough graph evidence to answer that yet.",
      nodes: [],
      edges: []
    };
  }

  const nodeIds = new Set(scored.map((item) => item.node.id));
  const relatedEdges = graph.edges.filter((edge) => nodeIds.has(edge.source) || nodeIds.has(edge.target)).slice(0, 12);
  const relatedNodeIds = new Set([...nodeIds]);
  for (const edge of relatedEdges) {
    relatedNodeIds.add(edge.source);
    relatedNodeIds.add(edge.target);
  }
  const relatedNodes = graph.nodes.filter((node) => relatedNodeIds.has(node.id));

  const bullets = scored.slice(0, 4).map(({ node }) => {
    const evidence = node.evidence?.[0];
    const cite = evidence?.sourcePath ? ` [${evidence.sourcePath}${evidence.lineStart ? `:${evidence.lineStart}` : ""}]` : "";
    return `- ${node.label}: ${node.summary}${cite}`;
  });

  const riskLine = graph.health?.contradictions
    ? `\n\nNote: the graph currently has ${graph.health.contradictions} possible contradiction(s), so claims tagged for review should be checked before acting.`
    : "";

  return {
    answer: `Based on the current graph, the strongest relevant evidence is:\n\n${bullets.join("\n")}${riskLine}`,
    nodes: relatedNodes,
    edges: relatedEdges
  };
}

export async function buildAnswerWithAi(graph, question) {
  const statsAnswer = answerStatsQuestion(graph, question);
  if (statsAnswer) return { ...statsAnswer, mode: "deterministic" };

  const handoffAnswer = answerRepoOrientationQuestion(graph, question);
  if (handoffAnswer) return { ...handoffAnswer, mode: "deterministic" };

  const context = buildGraphContext(graph, question);
  const ai = await createOpenAIResponse({
    instructions: [
      "You are Knowledge Brain, an autonomous knowledge-base agent.",
      "Answer only from the provided graph context.",
      "If the graph does not contain enough evidence, say what is missing.",
      "Always include citations using source paths and line numbers when available.",
      "Be concise, direct, and practical."
    ].join("\n"),
    input: [
      `Question: ${question}`,
      "",
      "Graph context:",
      JSON.stringify(context, null, 2)
    ].join("\n"),
    maxOutputTokens: 900,
    temperature: 0.2
  });

  if (ai.ok && ai.text) {
    return {
      answer: ai.text,
      nodes: context.nodes,
      edges: context.edges,
      mode: "openai",
      model: ai.model
    };
  }

  const fallback = buildAnswer(graph, question);
  return {
    ...fallback,
    answer: `${fallback.answer}\n\nAI mode was unavailable, so I used deterministic graph search. Reason: ${ai.reason}`,
    mode: "fallback",
    error: ai.reason
  };
}

function answerStatsQuestion(graph, question) {
  const q = String(question).toLowerCase();
  const sourceNodes = (graph.nodes ?? []).filter((node) => node.type === "source");
  const reviewNodes = (graph.nodes ?? []).filter((node) => node.tags?.includes("needs-review"));
  const contradictions = (graph.edges ?? []).filter((edge) => edge.relation === "contradicts");
  const ambiguous = (graph.edges ?? []).filter((edge) => edge.confidence === "AMBIGUOUS");
  const duplicates = (graph.edges ?? []).filter((edge) => edge.relation === "duplicates");

  if (asksAboutFiles(q)) {
    const fileCount = graph.stats?.files ?? sourceNodes.length;
    const listed = sourceNodes
      .map((node) => `- ${node.sourcePath ?? node.label}`)
      .sort()
      .join("\n");

    return {
      answer: `There are ${fileCount} supported source files in the current corpus.\n\n${listed}`,
      nodes: sourceNodes,
      edges: []
    };
  }

  if (asksAboutGraphSize(q)) {
    return {
      answer: `The current graph has ${graph.nodes?.length ?? 0} nodes and ${graph.edges?.length ?? 0} edges.\n\nIt was generated from ${graph.stats?.files ?? sourceNodes.length} supported source files.`,
      nodes: sourceNodes,
      edges: []
    };
  }

  if (asksAboutReview(q)) {
    const listed = reviewNodes
      .slice(0, 10)
      .map((node) => {
        const evidence = node.evidence?.[0];
        const cite = evidence?.sourcePath ? ` [${evidence.sourcePath}${evidence.lineStart ? `:${evidence.lineStart}` : ""}]` : "";
        return `- ${node.label}${cite}`;
      })
      .join("\n");

    return {
      answer: `There are ${reviewNodes.length} node(s) needing review and ${contradictions.length} possible contradiction(s).\n\n${listed || "No review nodes are currently flagged."}`,
      nodes: reviewNodes,
      edges: contradictions
    };
  }

  if (asksAboutHealth(q)) {
    return {
      answer: [
        `Graph health is ${graph.health?.status ?? "unknown"}.`,
        `Files: ${graph.stats?.files ?? sourceNodes.length}`,
        `Changed files: ${graph.health?.changedFiles ?? 0}`,
        `Unchanged files: ${graph.health?.unchangedFiles ?? 0}`,
        `Contradictions: ${contradictions.length}`,
        `Ambiguous edges: ${ambiguous.length}`,
        `Duplicate links: ${duplicates.length}`,
        `Review nodes: ${reviewNodes.length}`
      ].join("\n"),
      nodes: reviewNodes.length ? reviewNodes : sourceNodes,
      edges: [...contradictions, ...ambiguous, ...duplicates]
    };
  }

  return null;
}

function answerRepoOrientationQuestion(graph, question) {
  const q = String(question).toLowerCase();
  if (!asksAboutRepoOrientation(q)) return null;

  const nodes = graph.nodes ?? [];
  const edges = graph.edges ?? [];
  const degree = buildDegree(edges);
  const sources = nodes
    .filter((node) => node.type === "source" && (node.sourcePath || node.label))
    .sort((a, b) => repoOrientationScore(b, degree) - repoOrientationScore(a, degree))
    .slice(0, 8);
  const symbols = nodes
    .filter((node) => node.type === "symbol" && isUsefulOrientationSymbol(node))
    .sort((a, b) => repoOrientationScore(b, degree) - repoOrientationScore(a, degree))
    .slice(0, 8);
  const facts = nodes
    .filter((node) => node.type === "claim" && isUsefulOrientationClaim(node))
    .sort((a, b) => repoOrientationScore(b, degree) - repoOrientationScore(a, degree))
    .slice(0, 6);

  const selected = [...sources, ...symbols, ...facts];
  const selectedIds = new Set(selected.map((node) => node.id));
  const relatedEdges = edges
    .filter((edge) => selectedIds.has(edge.source) || selectedIds.has(edge.target))
    .slice(0, 24);

  const lines = [
    "Here is the compact repo handoff I would give a fresh AI coding agent.",
    "",
    "Read first:",
    renderOrientationBullets(sources),
    "",
    "Then inspect these code symbols:",
    renderOrientationBullets(symbols),
    "",
    "Carry these project facts forward:",
    renderOrientationBullets(facts)
  ];

  if (graph.health?.contradictions) {
    lines.push("", `Caution: the graph currently has ${graph.health.contradictions} unresolved contradiction(s), so review flagged facts before acting.`);
  }

  return {
    answer: lines.join("\n"),
    nodes: selected,
    edges: relatedEdges
  };
}

function asksAboutFiles(q) {
  return /\b(how many|count|number of|total)\b/.test(q) && /\b(files?|sources?|documents?|docs?)\b/.test(q);
}

function asksAboutGraphSize(q) {
  return /\b(how many|count|number of|total)\b/.test(q) && /\b(nodes?|edges?|graph)\b/.test(q);
}

function asksAboutReview(q) {
  return /\b(review|contradiction|contradictions|conflict|conflicts|flagged|ambiguous)\b/.test(q);
}

function asksAboutHealth(q) {
  return /\b(health|status|changed|unchanged|repaired|stale|summary)\b/.test(q);
}

function asksAboutRepoOrientation(q) {
  return (
    /\b(explain|understand|handoff|onboard|orient|summari[sz]e|map|read first|important files|what files)\b/.test(q) &&
    /\b(repo|repository|codebase|project|agent|coding agent|files|structure)\b/.test(q)
  );
}

function buildDegree(edges) {
  return edges.reduce((acc, edge) => {
    acc.set(edge.source, (acc.get(edge.source) ?? 0) + 1);
    acc.set(edge.target, (acc.get(edge.target) ?? 0) + 1);
    return acc;
  }, new Map());
}

function repoOrientationScore(node, degree) {
  const typeBoost = {
    source: 110,
    symbol: 80,
    claim: 45,
    decision: 65,
    risk: 55
  }[node.type] ?? 0;
  return (degree.get(node.id) ?? 0) + typeBoost + repoPathBoost(node.sourcePath ?? node.label ?? "");
}

function repoPathBoost(value) {
  const p = String(value ?? "").replace(/\\/g, "/").toLowerCase();
  if (/(^|\/)(worked|docs\/translations)\//.test(p)) return -120;
  if (/(^|\/)readme\.md$/.test(p)) return 650;
  if (/(^|\/)(architecture|overview|project|product|brief|how-it-works|guide)\.(md|mdx|txt)$/.test(p)) return 540;
  if (/(^|\/)(package\.json|pyproject\.toml|requirements\.txt|setup\.py|tsconfig\.json)$/.test(p)) return 470;
  if (/(^|\/)(src|lib|app|graphify|server|api)\//.test(p) && /\.(js|mjs|ts|tsx|py|go|rs)$/.test(p)) return 360;
  if (/(^|\/)(docs|examples|sample|samples)\//.test(p)) return 150;
  if (/(^|\/)(test|tests|spec|__tests__)\//.test(p)) return 90;
  if (/\.(md|mdx|txt)$/.test(p)) return 70;
  if (/\.(js|mjs|ts|tsx|py|go|rs|json)$/.test(p)) return 65;
  return 0;
}

function isUsefulOrientationSymbol(node) {
  const label = String(node?.label ?? "").trim();
  if (!hasUsefulOrientationText(label)) return false;
  const lower = label.toLowerCase();
  if (ORIENTATION_STOP_LABELS.has(lower)) return false;
  if (["child", "children", "item", "items", "only", "here", "there", "value", "values", "data", "node", "nodes", "edge", "edges", "path", "paths", "text", "line", "lines", "esc"].includes(lower)) return false;
  return label.length >= 5 || label.startsWith("_") || /^[A-Z]/.test(label) || /[a-z][A-Z]/.test(label);
}

function isUsefulOrientationClaim(node) {
  const text = `${node.label ?? ""} ${node.summary ?? ""}`.trim();
  if (text.length < 24) return false;
  if (/^(if|for|while|return|import|from|class|def|const|let|var|function)\b/i.test(String(node.label ?? ""))) return false;
  if (/^[{}()[\].,;:=+\-*/'"`\\|<>]+/.test(String(node.label ?? ""))) return false;
  return hasUsefulOrientationText(text);
}

function hasUsefulOrientationText(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return false;
  const compact = raw.toLowerCase().replace(/[^a-z0-9_./-]+/g, " ").trim();
  if (compact.length < 3) return false;
  if (ORIENTATION_STOP_LABELS.has(compact)) return false;
  const letters = (raw.match(/[a-z]/gi) ?? []).length;
  return raw.length <= 8 || letters / raw.length >= 0.35;
}

function renderOrientationBullets(nodes) {
  if (!nodes.length) return "- No high-confidence items were found yet.";
  return nodes.map((node) => {
    const cite = node.sourcePath ? ` [${node.sourcePath}${node.evidence?.[0]?.lineStart ? `:${node.evidence[0].lineStart}` : ""}]` : "";
    if (node.type === "claim") return `- ${node.summary || node.label}${cite}`;
    const summary = node.summary && node.summary !== node.label ? ` - ${node.summary}` : "";
    return `- ${node.label}${summary}${cite}`;
  }).join("\n");
}

const ORIENTATION_STOP_LABELS = new Set(["and", "are", "for", "from", "if", "in", "is", "no", "not", "of", "on", "or", "readme", "se", "step", "the", "ti", "to", "use", "with"]);

function buildGraphContext(graph, question) {
  const terms = termSet(question);
  const scored = (graph.nodes ?? [])
    .map((node) => {
      const searchable = termSet(`${node.label} ${node.summary} ${node.tags?.join(" ") ?? ""} ${node.sourcePath ?? ""}`);
      return { node, score: overlapScore(terms, searchable) };
    })
    .filter((item) => item.score > 0 || item.node.tags?.includes("needs-review"))
    .sort((a, b) => {
      const reviewDelta = Number(b.node.tags?.includes("needs-review")) - Number(a.node.tags?.includes("needs-review"));
      return reviewDelta || b.score - a.score;
    })
    .slice(0, 14);

  const nodeIds = new Set(scored.map((item) => item.node.id));
  const edges = (graph.edges ?? [])
    .filter((edge) => nodeIds.has(edge.source) || nodeIds.has(edge.target))
    .slice(0, 24);

  for (const edge of edges) {
    nodeIds.add(edge.source);
    nodeIds.add(edge.target);
  }

  const nodes = (graph.nodes ?? [])
    .filter((node) => nodeIds.has(node.id))
    .slice(0, 24)
    .map((node) => ({
      id: node.id,
      type: node.type,
      label: node.label,
      summary: node.summary,
      sourcePath: node.sourcePath,
      tags: node.tags,
      evidence: node.evidence
    }));

  return {
    health: graph.health,
    stats: graph.stats,
    nodes,
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      relation: edge.relation,
      confidence: edge.confidence,
      confidenceScore: edge.confidenceScore,
      evidence: edge.evidence
    }))
  };
}

function overlapScore(a, b) {
  let score = 0;
  for (const term of a) {
    if (b.has(term)) score++;
  }
  return score;
}
