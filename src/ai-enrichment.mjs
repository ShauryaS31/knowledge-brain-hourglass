import { appendFile, writeFile } from "node:fs/promises";
import { AUDIT_FILE, GRAPH_FILE, VAULT_DIR } from "./brain.mjs";
import { exportObsidianVault } from "./obsidian.mjs";
import { createOpenAIResponse } from "./openai-client.mjs";
import { edgeId, nowIso, readJson, slugify, writeJson } from "./utils.mjs";

export async function enrichCurrentGraphWithAi() {
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) {
    return { ok: false, reason: "No graph found. Run npm run demo or npm run brain -- build first." };
  }

  const context = buildEnrichmentContext(graph);
  let ai = await createOpenAIResponse({
    instructions: [
      "You are the semantic enrichment agent for Knowledge Brain.",
      "Read the deterministic graph summary and add only high-value semantic nodes.",
      "Focus on decisions, risks, rationales, unresolved questions, and demo-relevant insights.",
      "Return at most 6 nodes and at most 12 edges.",
      "Return strict JSON only. No markdown, no commentary.",
      "Every node must be grounded in at least one existing graph node id."
    ].join("\n"),
    input: JSON.stringify({
      task: "Create semantic graph enrichment.",
      schema: {
        nodes: [
          {
            id: "ai_short_snake_case",
            type: "decision|risk|rationale|question|insight",
            label: "Human label",
            summary: "Grounded one-sentence summary.",
            groundedNodeIds: ["existing_node_id"],
            tags: ["ai", "decision"]
          }
        ],
        edges: [
          {
            source: "ai_short_snake_case",
            target: "existing_node_id",
            relation: "explains|supports|questions|updates|related",
            confidence: "INFERRED|AMBIGUOUS",
            confidenceScore: 0.7
          }
        ]
      },
      graph: context
    }, null, 2),
    maxOutputTokens: 4000,
    temperature: 0.1,
    textFormat: enrichmentSchema()
  });

  if (!ai.ok) {
    ai = await createOpenAIResponse({
      instructions: [
        "You are the semantic enrichment agent for Knowledge Brain.",
        "Return JSON only. No markdown, no commentary.",
        "The JSON must contain top-level keys nodes and edges.",
        "Return at most 6 nodes and at most 12 edges.",
        "Every node must be grounded in at least one existing graph node id."
      ].join("\n"),
      input: JSON.stringify({
        task: "Create semantic graph enrichment.",
        graph: context
      }, null, 2),
      maxOutputTokens: 4000,
      temperature: 0,
      textFormat: { type: "json_object" }
    });
  }

  if (!ai.ok) return ai;

  let parsed = parseJson(ai.text);
  if (!parsed) {
    await writeFile("brain-out/ai-enrichment-raw.txt", ai.text || "", "utf8");
    const repaired = await repairJson({
      label: "semantic enrichment",
      rawText: ai.text,
      schemaDescription: "Return JSON with top-level keys nodes and edges. nodes is an array of semantic nodes. edges is an array of semantic edges."
    });
    if (repaired.ok) parsed = repaired.json;
  }
  if (!parsed) {
    return { ok: false, reason: "OpenAI returned non-JSON enrichment output. Raw output saved to brain-out/ai-enrichment-raw.txt.", raw: ai.text };
  }

  const enriched = mergeEnrichment(graph, parsed, ai.model);
  await writeJson(GRAPH_FILE, enriched.graph);
  await writeJson("brain-out/ai-enrichment.json", parsed);
  await writeFile("brain-out/ai-enrichment-report.md", renderEnrichmentReport(enriched.addedNodes, enriched.addedEdges, ai.model), "utf8");
  await appendFile(AUDIT_FILE, `${JSON.stringify({
    id: `ai.enrichment_${Date.now()}`,
    type: "ai.enrichment",
    message: `Added ${enriched.addedNodes.length} AI semantic node(s) and ${enriched.addedEdges.length} AI edge(s).`,
    model: ai.model,
    createdAt: nowIso()
  })}\n`, "utf8");
  await exportObsidianVault(enriched.graph, VAULT_DIR);

  return {
    ok: true,
    model: ai.model,
    nodes: enriched.addedNodes.length,
    edges: enriched.addedEdges.length
  };
}

function buildEnrichmentContext(graph) {
  const priorityNodes = (graph.nodes ?? [])
    .filter((node) => node.type === "claim" || node.type === "source" || node.tags?.includes("needs-review"))
    .slice(0, 60)
    .map((node) => ({
      id: node.id,
      type: node.type,
      label: node.label,
      summary: node.summary,
      sourcePath: node.sourcePath,
      tags: node.tags,
      evidence: node.evidence
    }));

  const priorityIds = new Set(priorityNodes.map((node) => node.id));
  const edges = (graph.edges ?? [])
    .filter((edge) => priorityIds.has(edge.source) || priorityIds.has(edge.target))
    .slice(0, 80)
    .map((edge) => ({
      source: edge.source,
      target: edge.target,
      relation: edge.relation,
      confidence: edge.confidence,
      confidenceScore: edge.confidenceScore
    }));

  return {
    health: graph.health,
    stats: graph.stats,
    nodes: priorityNodes,
    edges
  };
}

function mergeEnrichment(graph, enrichment, model) {
  const existingIds = new Set((graph.nodes ?? []).map((node) => node.id));
  const addedNodes = [];
  const addedEdges = [];

  for (const raw of enrichment.nodes ?? []) {
    const id = normalizeAiId(raw.id || raw.label);
    if (existingIds.has(id)) continue;
    const grounded = (raw.groundedNodeIds ?? []).filter((nodeId) => existingIds.has(nodeId));
    if (!grounded.length) continue;
    const evidence = grounded
      .map((nodeId) => graph.nodes.find((node) => node.id === nodeId)?.evidence?.[0])
      .filter(Boolean);
    addedNodes.push({
      id,
      type: raw.type || "insight",
      label: raw.label || id,
      summary: raw.summary || raw.label || id,
      sourcePath: "ai-enrichment",
      sourceHash: null,
      evidence,
      stale: false,
      tags: [...new Set([...(raw.tags ?? []), "ai-enriched"])],
      meta: {
        model,
        groundedNodeIds: grounded
      },
      createdAt: nowIso(),
      updatedAt: nowIso()
    });
    existingIds.add(id);
  }

  const knownIds = new Set([...existingIds]);
  for (const raw of enrichment.edges ?? []) {
    const source = normalizeAiId(raw.source);
    const target = raw.target;
    if (!knownIds.has(source) || !knownIds.has(target)) continue;
    const edge = {
      id: edgeId(source, raw.relation || "related", target),
      source,
      target,
      relation: raw.relation || "related",
      confidence: raw.confidence === "AMBIGUOUS" ? "AMBIGUOUS" : "INFERRED",
      confidenceScore: Number(raw.confidenceScore ?? 0.7),
      evidence: []
    };
    addedEdges.push(edge);
  }

  const graphWithAi = {
    ...graph,
    generatedAt: nowIso(),
    nodes: [...graph.nodes, ...addedNodes],
    edges: dedupeEdges([...graph.edges, ...addedEdges])
  };
  graphWithAi.stats = {
    ...graphWithAi.stats,
    nodes: graphWithAi.nodes.length,
    edges: graphWithAi.edges.length,
    aiNodes: (graphWithAi.nodes ?? []).filter((node) => node.tags?.includes("ai-enriched")).length
  };

  return { graph: graphWithAi, addedNodes, addedEdges };
}

function normalizeAiId(value) {
  const raw = String(value || "ai_insight");
  return raw.startsWith("ai_") ? slugify(raw) : `ai_${slugify(raw)}`;
}

function dedupeEdges(edges) {
  const seen = new Set();
  const out = [];
  for (const edge of edges) {
    if (seen.has(edge.id)) continue;
    seen.add(edge.id);
    out.push(edge);
  }
  return out;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return salvagePartialEnrichment(text);
    try {
      return JSON.parse(match[0]);
    } catch {
      return salvagePartialEnrichment(match[0]);
    }
  }
}

async function repairJson({ label, rawText, schemaDescription }) {
  if (!rawText) return { ok: false };
  const repaired = await createOpenAIResponse({
    instructions: [
      `Convert the following ${label} output into valid JSON.`,
      "Return JSON only. No markdown. No commentary.",
      schemaDescription
    ].join("\n"),
    input: rawText.slice(0, 12000),
    maxOutputTokens: 4000,
    temperature: 0,
    textFormat: { type: "json_object" }
  });
  if (!repaired.ok) return { ok: false, reason: repaired.reason };
  const json = parseJson(repaired.text);
  if (!json) {
    await writeFile("brain-out/ai-enrichment-repair-raw.txt", repaired.text || "", "utf8");
    return { ok: false };
  }
  return { ok: true, json };
}

function salvagePartialEnrichment(text = "") {
  const nodes = parseArrayProperty(text, "nodes");
  const edges = parseArrayProperty(text, "edges");
  if (!nodes?.length && !edges?.length) return null;
  return {
    nodes: nodes ?? [],
    edges: edges ?? []
  };
}

function parseArrayProperty(text, key) {
  const keyIndex = text.indexOf(`"${key}"`);
  if (keyIndex === -1) return null;
  const start = text.indexOf("[", keyIndex);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === "[") depth++;
    if (char === "]") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return parseCompleteObjectsFromArrayPrefix(text.slice(start + 1));
}

function parseCompleteObjectsFromArrayPrefix(prefix) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;
  for (let i = 0; i < prefix.length; i++) {
    const char = prefix[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\") {
      escape = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === "{") {
      if (depth === 0) start = i;
      depth++;
    }
    if (char === "}") {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          objects.push(JSON.parse(prefix.slice(start, i + 1)));
        } catch {
          // Ignore malformed tail objects.
        }
      }
    }
  }
  return objects.length ? objects : null;
}

function renderEnrichmentReport(nodes, edges, model) {
  const lines = [];
  lines.push("# AI Enrichment Report");
  lines.push("");
  lines.push(`Generated: ${nowIso()}`);
  lines.push(`Model: ${model}`);
  lines.push("");
  lines.push(`Added semantic nodes: ${nodes.length}`);
  lines.push(`Added semantic edges: ${edges.length}`);
  lines.push("");
  lines.push("## Nodes");
  lines.push("");
  if (!nodes.length) lines.push("- No nodes were added.");
  for (const node of nodes) {
    lines.push(`- ${node.label} (${node.type}): ${node.summary}`);
  }
  return lines.join("\n");
}

function enrichmentSchema() {
  return {
    type: "json_schema",
    name: "knowledge_brain_enrichment",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["nodes", "edges"],
      properties: {
        nodes: {
          type: "array",
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "type", "label", "summary", "groundedNodeIds", "tags"],
            properties: {
              id: { type: "string" },
              type: { type: "string", enum: ["decision", "risk", "rationale", "question", "insight"] },
              label: { type: "string" },
              summary: { type: "string" },
              groundedNodeIds: { type: "array", items: { type: "string" } },
              tags: { type: "array", items: { type: "string" } }
            }
          }
        },
        edges: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["source", "target", "relation", "confidence", "confidenceScore"],
            properties: {
              source: { type: "string" },
              target: { type: "string" },
              relation: { type: "string", enum: ["explains", "supports", "questions", "updates", "related"] },
              confidence: { type: "string", enum: ["INFERRED", "AMBIGUOUS"] },
              confidenceScore: { type: "number" }
            }
          }
        }
      }
    }
  };
}
