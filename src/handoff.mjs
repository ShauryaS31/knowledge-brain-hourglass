import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { GRAPH_FILE } from "./brain.mjs";
import { nowIso, readJson } from "./utils.mjs";

export async function generateHandoffPack(options = {}) {
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) return { ok: false, reason: "No graph found. Run build or autopilot first." };

  const outDir = options.outDir ?? ".knowledge-brain";
  await mkdir(outDir, { recursive: true });

  const context = summarizeGraph(graph);
  await writeFile(path.join(outDir, "AGENT_HANDOFF.md"), renderAgentHandoff(context), "utf8");
  await writeFile(path.join(outDir, "REPO_MAP.md"), renderRepoMap(context), "utf8");
  await writeFile(path.join(outDir, "IMPORTANT_FILES.md"), renderImportantFiles(context), "utf8");
  await writeFile(path.join(outDir, "RISKS_AND_OPEN_QUESTIONS.md"), renderRisks(context), "utf8");
  await writeFile(path.join(outDir, "NEXT_AGENT_PROMPT.md"), renderNextAgentPrompt(), "utf8");
  const graphOut = path.join(outDir, "graph.json");
  if (path.resolve(GRAPH_FILE) !== path.resolve(graphOut)) {
    await copyFile(GRAPH_FILE, graphOut);
  }

  return {
    ok: true,
    outDir,
    files: [
      "AGENT_HANDOFF.md",
      "REPO_MAP.md",
      "IMPORTANT_FILES.md",
      "RISKS_AND_OPEN_QUESTIONS.md",
      "NEXT_AGENT_PROMPT.md",
      "graph.json"
    ],
    summary: context.stats
  };
}

function summarizeGraph(graph) {
  const nodes = graph.nodes ?? [];
  const edges = graph.edges ?? [];
  const degree = edges.reduce((acc, edge) => {
    acc.set(edge.source, (acc.get(edge.source) ?? 0) + 1);
    acc.set(edge.target, (acc.get(edge.target) ?? 0) + 1);
    return acc;
  }, new Map());

  const byType = nodes.reduce((acc, node) => {
    acc[node.type] ??= [];
    acc[node.type].push(node);
    return acc;
  }, {});

  const rankedNodes = [...nodes]
    .filter(isUsefulHandoffNode)
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree));

  const topNodes = [
    ...rankedNodes.filter((node) => !["concept", "entity"].includes(node.type)),
    ...rankedNodes.filter((node) => ["concept", "entity"].includes(node.type))
  ].slice(0, 18);

  const sources = [...(byType.source ?? [])]
    .filter(isUsefulHandoffNode)
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 24);

  const codeSymbols = [...(byType.symbol ?? [])]
    .filter(isUsefulHandoffNode)
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 16);

  const claims = [...(byType.claim ?? [])]
    .filter(isUsefulClaim)
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 18);

  const architectureClaims = claims
    .filter((node) => /readme|architecture|docs|how-it-works|guide|overview|plan|brief/i.test(node.sourcePath ?? ""))
    .slice(0, 10);

  const risks = nodes
    .filter((node) => isUsefulHandoffNode(node) && (node.type === "risk" || /risk|stale|contradict|delete|uncertain|review/i.test(`${node.label} ${node.summary}`)))
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 18);
  const questions = nodes
    .filter((node) => isUsefulHandoffNode(node) && (node.type === "question" || /question|open|unresolved/i.test(`${node.label} ${node.summary}`)))
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 12);
  const decisions = nodes
    .filter((node) => isUsefulHandoffNode(node) && node.type === "decision")
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 14);
  const resolutions = nodes
    .filter((node) => isUsefulHandoffNode(node) && node.type === "resolution")
    .sort((a, b) => handoffScore(b, degree) - handoffScore(a, degree))
    .slice(0, 10);

  return {
    generatedAt: nowIso(),
    stats: {
      files: graph.stats?.files ?? 0,
      nodes: nodes.length,
      edges: edges.length,
      status: graph.health?.status ?? "unknown",
      reviewNodes: graph.stats?.reviewNodes ?? 0,
      contradictions: graph.health?.contradictions ?? 0,
      resolutions: graph.stats?.resolutions ?? 0
    },
    topNodes,
    sources,
    codeSymbols,
    claims,
    architectureClaims,
    risks,
    questions,
    decisions,
    resolutions,
    degree
  };
}

const LOW_VALUE_LABELS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "do",
  "for",
  "from",
  "if",
  "in",
  "is",
  "it",
  "no",
  "not",
  "of",
  "on",
  "or",
  "readme",
  "se",
  "step",
  "the",
  "ti",
  "to",
  "use",
  "with",
  "you"
]);

function isUsefulHandoffNode(node) {
  if (!node) return false;
  if (node.type === "source") return Boolean(node.sourcePath || node.label);
  if (node.type === "symbol") return isUsefulSymbol(node);
  if (node.type === "claim") return isUsefulClaim(node);
  if (["decision", "risk", "question", "resolution", "section"].includes(node.type)) {
    return hasUsefulLabel(node.label) || hasUsefulLabel(node.summary);
  }
  if (node.type === "concept" || node.type === "entity") {
    const label = String(node.label ?? "").toLowerCase();
    return hasUsefulLabel(node.label) && String(node.label).length >= 4 && !LOW_VALUE_LABELS.has(label);
  }
  return hasUsefulLabel(node.label) || hasUsefulLabel(node.summary);
}

function isUsefulSymbol(node) {
  const label = String(node?.label ?? "").trim();
  if (!hasUsefulLabel(label, { allowShort: true })) return false;
  const lower = label.toLowerCase();
  if (LOW_VALUE_LABELS.has(lower)) return false;
  if (["child", "children", "item", "items", "only", "here", "there", "value", "values", "data", "node", "nodes", "edge", "edges", "path", "paths", "text", "line", "lines", "esc"].includes(lower)) return false;
  return label.length >= 5 || label.startsWith("_") || /^[A-Z]/.test(label) || /[a-z][A-Z]/.test(label);
}

function isUsefulClaim(node) {
  const label = String(node?.label ?? "").trim();
  const summary = String(node?.summary ?? "").trim();
  if (!hasUsefulLabel(label) && !hasUsefulLabel(summary)) return false;
  const text = `${label} ${summary}`.trim();
  if (text.length < 24) return false;
  if (/^(if|for|while|return|import|from|class|def|const|let|var|function)\b/i.test(label)) return false;
  if (/^[{}()[\].,;:=+\-*/'"`\\|<>]+/.test(label)) return false;
  return true;
}

function hasUsefulLabel(value, options = {}) {
  const raw = String(value ?? "").trim();
  if (!raw) return false;
  const compact = raw.toLowerCase().replace(/[^a-z0-9_./-]+/g, " ").trim();
  if (!compact) return false;
  if (!options.allowShort && compact.length < 3) return false;
  if (LOW_VALUE_LABELS.has(compact)) return false;
  if (/^[a-z]{1,2}$/i.test(raw) && !options.allowShort) return false;
  const letters = (raw.match(/[a-z]/gi) ?? []).length;
  if (raw.length > 8 && letters / raw.length < 0.35) return false;
  return true;
}

function handoffScore(node, degree) {
  const linkScore = degree.get(node.id) ?? 0;
  const typeBoost = {
    source: 110,
    symbol: 85,
    decision: 70,
    risk: 65,
    question: 60,
    resolution: 60,
    claim: 45,
    section: 35,
    concept: 8,
    entity: 8
  }[node.type] ?? 0;
  return linkScore + typeBoost + sourcePathBoost(node.sourcePath ?? node.label ?? "");
}

function sourcePathBoost(value) {
  const p = String(value ?? "").replace(/\\/g, "/").toLowerCase();
  if (!p) return 0;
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

function renderAgentHandoff(context) {
  return `# Agent Handoff

Generated: ${context.generatedAt}

This folder is the compact project memory pack for a new AI coding agent. Read this file first, then use the other files in this folder before scanning the whole repository.

## Current Graph State

- Files indexed: ${context.stats.files}
- Knowledge nodes: ${context.stats.nodes}
- Edges: ${context.stats.edges}
- Health: ${context.stats.status}
- Review nodes: ${context.stats.reviewNodes}
- Contradictions: ${context.stats.contradictions}
- Resolutions: ${context.stats.resolutions}

## How To Use This Pack

1. Read \`.knowledge-brain/REPO_MAP.md\` for the project map.
2. Read \`.knowledge-brain/IMPORTANT_FILES.md\` before opening raw files.
3. Read \`.knowledge-brain/RISKS_AND_OPEN_QUESTIONS.md\` before editing risky areas.
4. Use \`.knowledge-brain/graph.json\` for exact nodes, edges, citations, and source paths.
5. If you modify project knowledge, ask the user to rerun Knowledge Brain.

## Repository Orientation

${renderOrientation(context)}

## Most Connected Knowledge Nodes

${renderNodeList(context.topNodes, context.degree)}

## Useful Questions To Ask

- What is this project trying to build?
- What files should I inspect first?
- What decisions already exist?
- What needs review?
- What changed since the last handoff?
- What risks should I know before editing?
`;
}

function renderRepoMap(context) {
  return `# Repo Map

## Primary Source Files

${renderNodeList(context.sources, context.degree)}

## Code Symbols To Inspect

${renderNodeList(context.codeSymbols, context.degree) || "No code symbols were extracted from the current graph."}

## Architecture / Product Claims

${renderNodeList(context.architectureClaims, context.degree) || "No high-confidence architecture claims were extracted from docs yet."}

## Important Claims

${renderNodeList(context.claims, context.degree)}

## Decisions

${renderNodeList(context.decisions, context.degree)}

## Resolutions

${renderNodeList(context.resolutions, context.degree)}
`;
}

function renderImportantFiles(context) {
  return `# Important Files

These are the files and source nodes with the most graph connections. Start here before reading the whole repository.

${renderNodeList(context.sources.length ? context.sources : context.topNodes, context.degree)}
`;
}

function renderOrientation(context) {
  const firstReads = context.sources.slice(0, 8);
  const symbols = context.codeSymbols.slice(0, 8);
  const claims = context.architectureClaims.length ? context.architectureClaims : context.claims.slice(0, 6);

  return [
    "### Read These Files First",
    "",
    renderNodeList(firstReads, context.degree) || "No source files were found.",
    "",
    "### Then Inspect These Code Symbols",
    "",
    renderNodeList(symbols, context.degree) || "No code symbols were extracted yet.",
    "",
    "### Project Facts Worth Carrying Forward",
    "",
    renderNodeList(claims, context.degree) || "No high-confidence project facts were extracted yet."
  ].join("\n");
}

function renderRisks(context) {
  return `# Risks And Open Questions

## Risks / Review Areas

${renderNodeList(context.risks, context.degree) || "No risk-like nodes were found in the current graph."}

## Open Questions

${renderNodeList(context.questions, context.degree) || "No open-question nodes were found in the current graph."}
`;
}

function renderNextAgentPrompt() {
  return `Before touching code, read:

1. .knowledge-brain/AGENT_HANDOFF.md
2. .knowledge-brain/REPO_MAP.md
3. .knowledge-brain/IMPORTANT_FILES.md
4. .knowledge-brain/RISKS_AND_OPEN_QUESTIONS.md

Use those as the compact project memory. Avoid scanning the whole repo until you know which files matter. When you cite project facts, cite the source paths from the handoff or graph.
`;
}

function renderNodeList(nodes, degree) {
  return nodes.map((node) => {
    const source = node.sourcePath ? ` (${node.sourcePath})` : "";
    const links = degree ? ` - ${degree.get(node.id) ?? 0} links` : "";
    return `- **${escapeMarkdown(node.label)}**${source}${links}\n  ${escapeMarkdown(node.summary ?? "")}`;
  }).join("\n");
}

function escapeMarkdown(value) {
  return String(value ?? "").replace(/\|/g, "\\|");
}
