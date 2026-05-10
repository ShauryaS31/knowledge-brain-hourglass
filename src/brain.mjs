import { appendFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractGraph } from "./extractor.mjs";
import { computeChanges, healGraph } from "./healer.mjs";
import { exportObsidianVault } from "./obsidian.mjs";
import { scanCorpus } from "./scanner.mjs";
import { ensureDir, nowIso, readJson, writeJson } from "./utils.mjs";

export const OUT_DIR = "brain-out";
export const VAULT_DIR = "brain-vault";
export const GRAPH_FILE = path.join(OUT_DIR, "graph.json");
export const MANIFEST_FILE = path.join(OUT_DIR, "manifest.json");
export const AUDIT_FILE = path.join(OUT_DIR, "audit-log.jsonl");
export const REPORT_FILE = path.join(OUT_DIR, "repair-report.md");
export const RUNS_FILE = path.join(OUT_DIR, "agent-runs.json");

export async function runBrain(corpusDir = "sample-corpus", options = {}) {
  await ensureDir(OUT_DIR);
  const run = startRun(options.reason ?? "manual_build", corpusDir);
  const previousGraph = await readJson(GRAPH_FILE, null);
  const previousManifest = await readJson(MANIFEST_FILE, null);
  const scan = await scanCorpus(corpusDir);
  runStep(run, "scan", `Scanned ${scan.totalFiles} supported source file(s).`);
  const changes = computeChanges(previousManifest, scan);
  runStep(run, "diff", `${changes.added.length} added, ${changes.changed.length} changed, ${changes.deleted.length} deleted, ${changes.unchanged.length} unchanged.`);
  const extracted = extractGraph(scan);
  runStep(run, "extract", `Extracted ${extracted.nodes.length} node(s) and ${extracted.edges.length} edge(s).`);
  const healed = healGraph(extracted, previousGraph, changes);
  runStep(run, "heal", `Graph health is ${healed.graph.health.status}; ${healed.graph.health.contradictions} contradiction(s), ${healed.graph.stats.reviewNodes} review node(s).`);

  await writeJson(GRAPH_FILE, healed.graph);
  await writeJson(MANIFEST_FILE, {
    generatedAt: nowIso(),
    corpusRoot: scan.root,
    sources: scan.sources.map(({ content, ...source }) => source)
  });
  await writeFile(REPORT_FILE, healed.report, "utf8");
  for (const event of healed.events) {
    await appendFile(AUDIT_FILE, `${JSON.stringify(event)}\n`, "utf8");
  }
  await exportObsidianVault(healed.graph, VAULT_DIR);
  runStep(run, "export", `Wrote graph, repair report, audit log, and Obsidian vault.`);
  await appendRun({
    ...run,
    finishedAt: nowIso(),
    status: "completed",
    graph: {
      files: healed.graph.stats.files,
      nodes: healed.graph.nodes.length,
      edges: healed.graph.edges.length,
      reviewNodes: healed.graph.stats.reviewNodes,
      contradictions: healed.graph.health.contradictions
    }
  });

  return {
    graph: healed.graph,
    report: healed.report,
    changes,
    events: healed.events
  };
}

export async function appendAudit(type, message, data = {}) {
  await ensureDir(OUT_DIR);
  await appendFile(AUDIT_FILE, `${JSON.stringify({
    id: `${type}_${Date.now()}`,
    type,
    message,
    ...data,
    createdAt: nowIso()
  })}\n`, "utf8");
}

export async function appendRun(run) {
  await ensureDir(OUT_DIR);
  const runs = await readJson(RUNS_FILE, []);
  runs.push(run);
  await writeJson(RUNS_FILE, runs.slice(-50));
}

function startRun(reason, corpusDir) {
  return {
    id: `run_${Date.now()}`,
    reason,
    corpusDir,
    startedAt: nowIso(),
    steps: []
  };
}

function runStep(run, type, message) {
  run.steps.push({
    type,
    message,
    at: nowIso()
  });
}
