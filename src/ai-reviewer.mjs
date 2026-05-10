import { appendFile, writeFile } from "node:fs/promises";
import { AUDIT_FILE, GRAPH_FILE, VAULT_DIR } from "./brain.mjs";
import { exportObsidianVault } from "./obsidian.mjs";
import { createOpenAIResponse } from "./openai-client.mjs";
import { nowIso, readJson, writeJson } from "./utils.mjs";

const CLASSIFICATIONS = new Set([
  "true_contradiction",
  "stale_information",
  "duplicate_wording",
  "compatible_context",
  "needs_human_review"
]);

export async function reviewContradictionsWithAi({ allowPending = false } = {}) {
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) {
    return { ok: false, reason: "No graph found. Run npm run demo or npm run brain -- build first." };
  }

  const contradictions = (graph.edges ?? []).filter((edge) => edge.relation === "contradicts");
  if (!contradictions.length) {
    await writeFile("brain-out/ai-review-report.md", renderReviewReport([], null, "No contradiction edges were found."), "utf8");
    return { ok: true, model: null, reviews: 0 };
  }

  const context = contradictions.slice(0, 20).map((edge) => {
    const source = graph.nodes.find((node) => node.id === edge.source);
    const target = graph.nodes.find((node) => node.id === edge.target);
    return {
      edgeId: edge.id,
      source: summarizeNode(source),
      target: summarizeNode(target),
      heuristicConfidence: edge.confidenceScore
    };
  });

  let ai = await createOpenAIResponse({
    instructions: [
      "You are the contradiction review agent for Knowledge Brain.",
      "Classify each possible contradiction using only the provided source evidence.",
      "Return strict JSON only. No markdown.",
      "Allowed classification values: true_contradiction, stale_information, duplicate_wording, compatible_context, needs_human_review.",
      "Prefer needs_human_review when evidence is insufficient."
    ].join("\n"),
    input: JSON.stringify({
      task: "Review possible contradiction edges.",
      schema: {
        reviews: [
          {
            edgeId: "edge_id",
            classification: "true_contradiction|stale_information|duplicate_wording|compatible_context|needs_human_review",
            explanation: "One sentence grounded in the evidence.",
            recommendedAction: "What the agent or human should do next.",
            confidenceScore: 0.7
          }
        ]
      },
      contradictions: context
    }, null, 2),
    maxOutputTokens: 1400,
    temperature: 0.1,
    textFormat: reviewSchema()
  });

  if (!ai.ok) {
    ai = await createOpenAIResponse({
      instructions: [
        "You are the contradiction review agent for Knowledge Brain.",
        "Return JSON only. No markdown.",
        "The JSON must contain a top-level reviews array.",
        "Allowed classification values: true_contradiction, stale_information, duplicate_wording, compatible_context, needs_human_review."
      ].join("\n"),
      input: JSON.stringify({
        task: "Review possible contradiction edges.",
        contradictions: context
      }, null, 2),
      maxOutputTokens: 1000,
      temperature: 0,
      textFormat: { type: "json_object" }
    });
  }

  if (!ai.ok) {
    if (!allowPending) return ai;
    const pending = context.map((item) => ({
      edgeId: item.edgeId,
      classification: "needs_human_review",
      explanation: "AI review was unavailable, so this contradiction remains pending.",
      recommendedAction: "Review the linked source evidence manually.",
      confidenceScore: 0.1
    }));
    const merged = mergeReviews(graph, pending, "pending");
    await persistReview(merged.graph, pending, null, ai.reason);
    return { ok: true, pending: true, reason: ai.reason, reviews: pending.length };
  }

  let parsed = parseJson(ai.text);
  if (!parsed?.reviews) {
    await writeFile("brain-out/ai-review-raw.txt", ai.text || "", "utf8");
    const repaired = await repairJson({
      rawText: ai.text,
      schemaDescription: "Return JSON with a top-level reviews array. Each review has edgeId, classification, explanation, recommendedAction, and confidenceScore."
    });
    if (repaired.ok) parsed = repaired.json;
  }
  if (!parsed?.reviews) {
    return { ok: false, reason: "OpenAI returned non-JSON review output. Raw output saved to brain-out/ai-review-raw.txt.", raw: ai.text };
  }

  const reviews = parsed.reviews.map(normalizeReview).filter(Boolean);
  const merged = mergeReviews(graph, reviews, ai.model);
  await persistReview(merged.graph, reviews, ai.model);

  return {
    ok: true,
    model: ai.model,
    reviews: reviews.length
  };
}

function summarizeNode(node) {
  return {
    id: node?.id,
    label: node?.label,
    summary: node?.summary,
    sourcePath: node?.sourcePath,
    evidence: node?.evidence
  };
}

function normalizeReview(raw) {
  if (!raw?.edgeId) return null;
  const classification = CLASSIFICATIONS.has(raw.classification) ? raw.classification : "needs_human_review";
  return {
    edgeId: raw.edgeId,
    classification,
    explanation: String(raw.explanation || "No explanation provided.").slice(0, 500),
    recommendedAction: String(raw.recommendedAction || "Review manually.").slice(0, 500),
    confidenceScore: Number(raw.confidenceScore ?? 0.5)
  };
}

function mergeReviews(graph, reviews, model) {
  const byEdge = new Map(reviews.map((review) => [review.edgeId, review]));
  const reviewedNodeIds = new Set();

  const edges = graph.edges.map((edge) => {
    const review = byEdge.get(edge.id);
    if (!review) return edge;
    reviewedNodeIds.add(edge.source);
    reviewedNodeIds.add(edge.target);
    return {
      ...edge,
      meta: {
        ...edge.meta,
        aiReview: {
          ...review,
          model,
          reviewedAt: nowIso()
        }
      }
    };
  });

  const nodes = graph.nodes.map((node) => {
    if (!reviewedNodeIds.has(node.id)) return node;
    return {
      ...node,
      tags: [...new Set([...node.tags, "ai-reviewed"])],
      updatedAt: nowIso()
    };
  });

  const trueContradictions = reviews.filter((review) => review.classification === "true_contradiction").length;
  const stale = reviews.filter((review) => review.classification === "stale_information").length;
  const needsHuman = reviews.filter((review) => review.classification === "needs_human_review").length;

  return {
    graph: {
      ...graph,
      nodes,
      edges,
      generatedAt: nowIso(),
      aiReview: {
        reviewedAt: nowIso(),
        model,
        reviews
      },
      health: {
        ...graph.health,
        aiReviewedContradictions: reviews.length,
        trueContradictions,
        staleContradictions: stale,
        needsHumanReview: needsHuman
      }
    }
  };
}

async function persistReview(graph, reviews, model, warning = null) {
  await writeJson(GRAPH_FILE, graph);
  await writeJson("brain-out/ai-review.json", { model, generatedAt: nowIso(), reviews, warning });
  await writeFile("brain-out/ai-review-report.md", renderReviewReport(reviews, model, warning), "utf8");
  await appendFile(AUDIT_FILE, `${JSON.stringify({
    id: `ai.review_${Date.now()}`,
    type: "ai.review",
    message: `Reviewed ${reviews.length} possible contradiction(s).`,
    model,
    warning,
    createdAt: nowIso()
  })}\n`, "utf8");
  await exportObsidianVault(graph, VAULT_DIR);
}

function renderReviewReport(reviews, model, warning = null) {
  const lines = [];
  lines.push("# AI Contradiction Review");
  lines.push("");
  lines.push(`Generated: ${nowIso()}`);
  if (model) lines.push(`Model: ${model}`);
  if (warning) lines.push(`Warning: ${warning}`);
  lines.push("");
  if (!reviews.length) {
    lines.push("No contradiction reviews were produced.");
    return lines.join("\n");
  }
  for (const review of reviews) {
    lines.push(`## ${review.edgeId}`);
    lines.push("");
    lines.push(`- Classification: ${review.classification}`);
    lines.push(`- Confidence: ${review.confidenceScore}`);
    lines.push(`- Explanation: ${review.explanation}`);
    lines.push(`- Recommended action: ${review.recommendedAction}`);
    lines.push("");
  }
  return lines.join("\n");
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function repairJson({ rawText, schemaDescription }) {
  if (!rawText) return { ok: false };
  const repaired = await createOpenAIResponse({
    instructions: [
      "Convert the following contradiction review output into valid JSON.",
      "Return JSON only. No markdown. No commentary.",
      schemaDescription
    ].join("\n"),
    input: rawText.slice(0, 12000),
    maxOutputTokens: 1000,
    temperature: 0,
    textFormat: { type: "json_object" }
  });
  if (!repaired.ok) return { ok: false, reason: repaired.reason };
  const json = parseJson(repaired.text);
  if (!json) {
    await writeFile("brain-out/ai-review-repair-raw.txt", repaired.text || "", "utf8");
    return { ok: false };
  }
  return { ok: true, json };
}

function reviewSchema() {
  return {
    type: "json_schema",
    name: "knowledge_brain_contradiction_review",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["reviews"],
      properties: {
        reviews: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["edgeId", "classification", "explanation", "recommendedAction", "confidenceScore"],
            properties: {
              edgeId: { type: "string" },
              classification: {
                type: "string",
                enum: ["true_contradiction", "stale_information", "duplicate_wording", "compatible_context", "needs_human_review"]
              },
              explanation: { type: "string" },
              recommendedAction: { type: "string" },
              confidenceScore: { type: "number" }
            }
          }
        }
      }
    }
  };
}
