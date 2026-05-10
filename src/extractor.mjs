import path from "node:path";
import {
  compactText,
  edgeId,
  hashText,
  jaccard,
  lineEvidence,
  nowIso,
  slugify,
  termSet,
  uniqueById
} from "./utils.mjs";

const CLAIM_HINT = /\b(is|are|means|should|must|will|uses|depends|supports|replaces|stores|writes|reads|manages|handles|requires|allows|prevents|contradicts|decides|decision|because|not|never|without|avoid)\b/i;
const NEGATIVE = /\b(not|no|never|without|avoid|cannot|can't|doesn't|does not|do not|won't|will not)\b/i;
const SYMBOL_PATTERNS = [
  /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
  /\b(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/g,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g,
  /^\s*def\s+([A-Za-z_][\w]*)/gm,
  /^\s*class\s+([A-Za-z_][\w]*)/gm
];

export function extractGraph(scan) {
  const nodes = [];
  const edges = [];
  const claimNodes = [];

  for (const source of scan.sources) {
    const sourceNode = makeNode({
      id: source.id,
      type: "source",
      label: source.relativePath,
      summary: `${source.kind} source file (${source.bytes} bytes)`,
      sourcePath: source.relativePath,
      sourceHash: source.hash,
      tags: [source.kind]
    });
    nodes.push(sourceNode);

    const lines = source.content.split(/\r?\n/);
    const sections = extractSections(source, lines);
    const symbols = extractSymbols(source);
    const concepts = extractConcepts(source, lines);
    const claims = extractClaims(source, lines);
    const importEdges = extractImportEdges(source, symbols, concepts);

    for (const node of [...sections, ...symbols, ...concepts, ...claims]) {
      nodes.push(node);
      edges.push(makeEdge(source.id, node.id, "contains", "EXTRACTED", 1, node.evidence));
    }

    for (const section of sections) {
      for (const concept of concepts) {
        if (section.summary.toLowerCase().includes(concept.label.toLowerCase())) {
          edges.push(makeEdge(section.id, concept.id, "references", "EXTRACTED", 1, section.evidence));
        }
      }
    }

    for (const claim of claims) {
      claimNodes.push(claim);
      for (const concept of concepts) {
        if (claim.summary.toLowerCase().includes(concept.label.toLowerCase())) {
          edges.push(makeEdge(claim.id, concept.id, "references", "EXTRACTED", 1, claim.evidence));
        }
      }
    }

    for (const edge of importEdges) {
      edges.push(edge);
    }
  }

  edges.push(...detectContradictions(claimNodes));
  edges.push(...detectDuplicateClaims(claimNodes));

  return {
    version: "0.1.0",
    generatedAt: nowIso(),
    corpusRoot: scan.root,
    stats: {
      files: scan.totalFiles,
      nodes: uniqueById(nodes).length,
      edges: uniqueById(edges).length
    },
    nodes: uniqueById(nodes),
    edges: uniqueById(edges)
  };
}

function makeNode(input) {
  return {
    id: input.id,
    type: input.type,
    label: input.label,
    summary: input.summary,
    sourcePath: input.sourcePath,
    sourceHash: input.sourceHash,
    evidence: input.evidence ?? [],
    stale: false,
    tags: input.tags ?? [],
    meta: input.meta ?? {},
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
}

function makeEdge(source, target, relation, confidence = "INFERRED", confidenceScore = 0.7, evidence = []) {
  return {
    id: edgeId(source, relation, target),
    source,
    target,
    relation,
    confidence,
    confidenceScore,
    evidence: Array.isArray(evidence) ? evidence : [evidence]
  };
}

function extractSections(source, lines) {
  if (!["markdown", "text"].includes(source.kind)) return [];
  const sections = [];
  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (!match) return;
    const label = match[2].replace(/[#*_`]/g, "").trim();
    sections.push(makeNode({
      id: `${source.id}_section_${slugify(label)}`,
      type: "section",
      label,
      summary: `Section in ${source.relativePath}: ${label}`,
      sourcePath: source.relativePath,
      sourceHash: source.hash,
      evidence: [lineEvidence(source.relativePath, index + 1, index + 1, line)],
      tags: ["section", source.kind]
    }));
  });
  return sections;
}

function extractSymbols(source) {
  if (source.kind !== "code") return [];
  const nodes = [];
  for (const pattern of SYMBOL_PATTERNS) {
    for (const match of source.content.matchAll(pattern)) {
      const label = match[1];
      const line = lineNumberForIndex(source.content, match.index ?? 0);
      nodes.push(makeNode({
        id: `${source.id}_symbol_${slugify(label)}`,
        type: "symbol",
        label,
        summary: `Code symbol ${label} in ${source.relativePath}`,
        sourcePath: source.relativePath,
        sourceHash: source.hash,
        evidence: [lineEvidence(source.relativePath, line, line, getLine(source.content, line))],
        tags: ["symbol", path.extname(source.relativePath).slice(1)]
      }));
    }
  }
  return nodes;
}

function extractConcepts(source, lines) {
  const labels = new Set();
  const wikilinks = source.content.matchAll(/\[\[([^\]]+)\]\]/g);
  for (const match of wikilinks) labels.add(match[1].split("|")[0].trim());

  const hashtags = source.content.matchAll(/(^|\s)#([A-Za-z][\w-]{2,})/g);
  for (const match of hashtags) labels.add(match[2].trim());

  const technical = source.content.matchAll(/\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+){0,3})\b/g);
  for (const match of technical) {
    const label = match[1].trim();
    if (!["The", "This", "That", "When", "Where", "What", "Why"].includes(label)) labels.add(label);
  }

  if (source.kind === "json") {
    try {
      collectJsonKeys(JSON.parse(source.content), labels);
    } catch {
      labels.add("Malformed JSON");
    }
  }

  return [...labels].slice(0, 40).map((label) => makeNode({
    id: `concept_${slugify(label)}`,
    type: "concept",
    label,
    summary: `Concept mentioned in ${source.relativePath}`,
    sourcePath: source.relativePath,
    sourceHash: source.hash,
    evidence: [lineEvidence(source.relativePath, findLineContaining(lines, label), findLineContaining(lines, label), label)],
    tags: ["concept"]
  }));
}

function extractClaims(source, lines) {
  const claims = [];
  lines.forEach((line, index) => {
    const clean = line.replace(/^[-*]\s+/, "").replace(/^#+\s+/, "").trim();
    if (clean.length < 20 || clean.length > 260) return;
    if (!CLAIM_HINT.test(clean)) return;
    const normalized = clean.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const polarity = NEGATIVE.test(clean) ? "negative" : "positive";
    const subjectKey = [...termSet(clean)].slice(0, 6).join(" ");
    claims.push(makeNode({
      id: `${source.id}_claim_${hashText(normalized).slice(0, 10)}`,
      type: "claim",
      label: compactText(clean, 90),
      summary: clean,
      sourcePath: source.relativePath,
      sourceHash: source.hash,
      evidence: [lineEvidence(source.relativePath, index + 1, index + 1, line)],
      tags: ["claim", polarity],
      meta: { normalized, polarity, subjectKey }
    }));
  });
  return claims;
}

function extractImportEdges(source, symbols, concepts) {
  if (source.kind !== "code") return [];
  const edges = [];
  const importMatches = [
    ...source.content.matchAll(/\bimport\s+.*?\s+from\s+["']([^"']+)["']/g),
    ...source.content.matchAll(/\brequire\(["']([^"']+)["']\)/g),
    ...source.content.matchAll(/^\s*from\s+([\w.]+)\s+import\s+/gm),
    ...source.content.matchAll(/^\s*import\s+([\w.]+)/gm)
  ];

  for (const match of importMatches) {
    const label = match[1];
    const conceptId = `concept_${slugify(label)}`;
    const line = lineNumberForIndex(source.content, match.index ?? 0);
    if (!concepts.some((node) => node.id === conceptId)) {
      concepts.push(makeNode({
        id: conceptId,
        type: "concept",
        label,
        summary: `Imported dependency in ${source.relativePath}`,
        sourcePath: source.relativePath,
        sourceHash: source.hash,
        evidence: [lineEvidence(source.relativePath, line, line, getLine(source.content, line))],
        tags: ["dependency"]
      }));
    }
    const sourceNode = symbols[0]?.id ?? source.id;
    edges.push(makeEdge(sourceNode, conceptId, "depends_on", "EXTRACTED", 1, [lineEvidence(source.relativePath, line, line, getLine(source.content, line))]));
  }
  return edges;
}

function detectContradictions(claims) {
  const edges = [];
  for (let i = 0; i < claims.length; i++) {
    for (let j = i + 1; j < claims.length; j++) {
      const a = claims[i];
      const b = claims[j];
      if (a.sourcePath === b.sourcePath && Math.abs((a.evidence[0]?.lineStart ?? 0) - (b.evidence[0]?.lineStart ?? 0)) < 2) continue;
      if (a.meta.polarity === b.meta.polarity) continue;
      const similarity = jaccard(termSet(a.summary), termSet(b.summary));
      if (similarity < 0.42) continue;
      edges.push(makeEdge(a.id, b.id, "contradicts", "AMBIGUOUS", Number(Math.min(0.85, similarity).toFixed(2)), [...a.evidence, ...b.evidence]));
    }
  }
  return edges.slice(0, 60);
}

function detectDuplicateClaims(claims) {
  const edges = [];
  for (let i = 0; i < claims.length; i++) {
    for (let j = i + 1; j < claims.length; j++) {
      const a = claims[i];
      const b = claims[j];
      if (a.id === b.id) continue;
      const similarity = jaccard(termSet(a.summary), termSet(b.summary));
      if (similarity > 0.78 && a.meta.polarity === b.meta.polarity) {
        edges.push(makeEdge(a.id, b.id, "duplicates", "INFERRED", Number(similarity.toFixed(2)), [...a.evidence, ...b.evidence]));
      }
    }
  }
  return edges.slice(0, 40);
}

function collectJsonKeys(value, labels, prefix = "") {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.slice(0, 5).forEach((item) => collectJsonKeys(item, labels, prefix));
    return;
  }
  for (const key of Object.keys(value).slice(0, 40)) {
    const label = prefix ? `${prefix}.${key}` : key;
    labels.add(label);
    collectJsonKeys(value[key], labels, label);
  }
}

function lineNumberForIndex(content, index) {
  return content.slice(0, index).split(/\r?\n/).length;
}

function getLine(content, lineNumber) {
  return content.split(/\r?\n/)[lineNumber - 1] ?? "";
}

function findLineContaining(lines, label) {
  const needle = label.toLowerCase();
  const index = lines.findIndex((line) => line.toLowerCase().includes(needle));
  return index >= 0 ? index + 1 : undefined;
}
