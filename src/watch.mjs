import { watch } from "node:fs";
import { appendAudit, runBrain } from "./brain.mjs";
import { enrichCurrentGraphWithAi } from "./ai-enrichment.mjs";
import { reviewContradictionsWithAi } from "./ai-reviewer.mjs";

export function watchCorpus(corpusDir = "sample-corpus", options = {}) {
  const debounceMs = Number(options.debounceMs ?? 1200);
  let timer = null;
  let running = false;
  let queued = false;

  console.log(`Knowledge Brain watching ${corpusDir}`);
  console.log("Press Ctrl+C to stop.");

  const watcher = watch(corpusDir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void runCycle();
    }, debounceMs);
  });

  async function runCycle() {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      await appendAudit("watch.change", `Detected source change in ${corpusDir}.`);
      const result = await runBrain(corpusDir, { reason: "watch_change" });
      if (result.graph.health.contradictions) {
        await reviewContradictionsWithAi({ allowPending: true });
      }
      if (options.enrich) {
        await enrichCurrentGraphWithAi();
      }
      console.log(`[watch] updated: ${result.graph.nodes.length} nodes, ${result.graph.edges.length} edges, status=${result.graph.health.status}`);
    } catch (error) {
      console.error(`[watch] failed: ${error.stack ?? error.message ?? String(error)}`);
    } finally {
      running = false;
      if (queued) {
        queued = false;
        void runCycle();
      }
    }
  }

  return watcher;
}
