#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { installAgentCommand } from "./agent-install.mjs";
import { enrichCurrentGraphWithAi } from "./ai-enrichment.mjs";
import { reviewContradictionsWithAi } from "./ai-reviewer.mjs";
import { runAutopilot } from "./autopilot.mjs";
import { runBrain, GRAPH_FILE, REPORT_FILE } from "./brain.mjs";
import { generateBrief } from "./brief.mjs";
import { breakDemoCorpus, ensureDemoCorpus, resetDemoCorpus } from "./demo-data.mjs";
import { runFullDemo } from "./demo-runner.mjs";
import { buildAnswerWithAi } from "./healer.mjs";
import { generateHandoffPack } from "./handoff.mjs";
import { ingestSource } from "./ingest.mjs";
import { applyRepair, proposeRepairs } from "./repair.mjs";
import { readJson } from "./utils.mjs";
import { watchCorpus } from "./watch.mjs";

const [command, ...args] = process.argv.slice(2);

if (!command || command === "help") {
  printHelp();
  process.exit(0);
}

if (command === "demo") {
  await ensureDemoCorpus();
  const result = await runBrain("sample-corpus");
  printRunSummary(result);
  process.exit(0);
}

if (command === "reset-demo") {
  await resetDemoCorpus();
  const result = await runBrain("sample-corpus");
  printRunSummary(result);
  console.log("Demo corpus reset to the clean starting state.");
  process.exit(0);
}

if (command === "break") {
  await breakDemoCorpus();
  const result = await runBrain("sample-corpus");
  printRunSummary(result);
  console.log("Demo corpus was intentionally changed to create review-worthy conflicts.");
  process.exit(0);
}

if (command === "full-demo") {
  const result = await runFullDemo();
  if (!result.ok) {
    console.log(`Full demo failed: ${result.reason}`);
    process.exit(1);
  }
  console.log("Full demo complete.");
  console.log(`Graph: ${result.graph.nodes.length} nodes, ${result.graph.edges.length} edges, status=${result.graph.health?.status ?? "unknown"}`);
  console.log("Demo report: brain-out/demo-run.md");
  process.exit(0);
}

if (command === "autopilot") {
  const result = await runAutopilot({
    reset: !args.includes("--no-reset"),
    apply: !args.includes("--no-apply"),
    corpus: args.find((item) => !item.startsWith("--")) ?? "sample-corpus"
  });
  if (!result.ok) {
    console.log(`Autopilot failed: ${result.reason}`);
    process.exit(1);
  }
  console.log("Autopilot loop complete.");
  console.log(`Before: ${result.run.before.nodes} nodes, ${result.run.before.contradictions} contradiction(s).`);
  console.log(`After change: ${result.run.afterChange.nodes} nodes, ${result.run.afterChange.contradictions} contradiction(s).`);
  console.log(`After repair: ${result.run.afterRepair.nodes} nodes, ${result.run.afterRepair.contradictions} contradiction(s), ${result.run.afterRepair.resolutions} resolution(s).`);
  console.log("Proof report: brain-out/autopilot-report.md");
  process.exit(0);
}

if (command === "init" || command === "update") {
  const target = args.find((item) => !item.startsWith("--")) ?? ".";
  const install = !args.includes("--no-install");
  const platform = valueAfter(args, "--platform") ?? "all";
  const build = await runBrain(target, { reason: command === "init" ? "init" : "update" });
  const handoff = await generateHandoffPack({ outDir: path.join(target, ".knowledge-brain") });
  if (!handoff.ok) {
    console.log(`${command} failed during handoff: ${handoff.reason}`);
    process.exit(1);
  }
  let installResult = null;
  if (install) {
    installResult = await installAgentCommand(platform, target);
    if (!installResult.ok) {
      console.log(`${command} failed during agent install: ${installResult.reason}`);
      process.exit(1);
    }
  }
  console.log(`Knowledge Brain ${command} complete.`);
  console.log(`Graph: ${build.graph.nodes.length} nodes, ${build.graph.edges.length} edges, status=${build.graph.health?.status ?? "unknown"}`);
  console.log(`Handoff pack: ${path.join(target, ".knowledge-brain")}`);
  if (installResult) console.log(`Agent instructions installed for ${platform}.`);
  process.exit(0);
}

if (command === "build") {
  const corpus = args[0] ?? "sample-corpus";
  const result = await runBrain(corpus);
  printRunSummary(result);
  process.exit(0);
}

if (command === "handoff") {
  const result = await generateHandoffPack({ outDir: args[0] ?? ".knowledge-brain" });
  if (!result.ok) {
    console.log(`Handoff failed: ${result.reason}`);
    process.exit(1);
  }
  console.log(`Agent handoff pack written to ${result.outDir}`);
  for (const file of result.files) console.log(`- ${path.join(result.outDir, file)}`);
  process.exit(0);
}

if (command === "install-agent" || command === "install") {
  const platform = args[0] ?? "all";
  const target = args[1] ?? ".";
  const result = await installAgentCommand(platform, target);
  if (!result.ok) {
    console.log(`Install failed: ${result.reason}`);
    process.exit(1);
  }
  console.log(`Knowledge Brain agent command installed for ${platform} in ${result.root}`);
  for (const file of result.written) console.log(`- ${file}`);
  process.exit(0);
}

if (command === "ingest") {
  const target = args[0];
  const corpus = args[1] ?? "sample-corpus";
  if (!target) {
    console.log("Pass a URL or local file path to ingest.");
    process.exit(1);
  }
  const result = await ingestSource(target, corpus);
  console.log(`Ingested into ${result.relativePath}`);
  const build = await runBrain(corpus, { reason: "ingest" });
  printRunSummary(build);
  process.exit(0);
}

if (command === "watch") {
  const corpus = args[0] ?? "sample-corpus";
  watchCorpus(corpus, { enrich: args.includes("--enrich") });
}

if (command === "query") {
  const question = args.join(" ").trim();
  if (!question) {
    console.log("Pass a question, for example: npm run query -- \"what is stale?\"");
    process.exit(1);
  }
  const graph = await readJson(GRAPH_FILE, null);
  if (!graph) {
    console.log("No graph found yet. Run npm run demo first.");
    process.exit(1);
  }
  const result = await buildAnswerWithAi(graph, question);
  console.log(result.answer);
  process.exit(0);
}

if (command === "ai-enrich") {
  const result = await enrichCurrentGraphWithAi();
  if (!result.ok) {
    console.log(`AI enrichment failed: ${result.reason}`);
    process.exit(1);
  }
  console.log(`AI enrichment complete with ${result.model}: ${result.nodes} nodes, ${result.edges} edges added.`);
  process.exit(0);
}

if (command === "ai-review") {
  const result = await reviewContradictionsWithAi({ allowPending: true });
  if (!result.ok) {
    console.log(`AI review failed: ${result.reason}`);
    process.exit(1);
  }
  console.log(`AI contradiction review complete${result.model ? ` with ${result.model}` : result.pending ? " with pending fallback" : ""}: ${result.reviews} review(s).`);
  if (result.pending && result.reason) {
    console.log(`Reason: ${result.reason}`);
  }
  process.exit(0);
}

if (command === "repair") {
  const subcommand = args[0] ?? "propose";
  if (subcommand === "propose") {
    const result = await proposeRepairs();
    if (!result.ok) {
      console.log(`Repair proposal failed: ${result.reason}`);
      process.exit(1);
    }
    console.log(`Generated ${result.proposals.length} repair proposal(s).`);
    process.exit(0);
  }
  if (subcommand === "apply") {
    const result = await applyRepair(args[1]);
    if (!result.ok) {
      console.log(`Repair apply failed: ${result.reason}`);
      process.exit(1);
    }
    console.log(`Applied repair proposal ${result.proposal.id}.`);
    process.exit(0);
  }
}

if (command === "brief") {
  const result = await generateBrief();
  if (!result.ok) {
    console.log(`Brief failed: ${result.reason}`);
    process.exit(1);
  }
  console.log(`Brief generated (${result.mode}): brain-out/brief.md`);
  process.exit(0);
}

if (command === "report") {
  try {
    console.log(await readFile(REPORT_FILE, "utf8"));
  } catch {
    console.log("No repair report found yet. Run npm run demo first.");
  }
  process.exit(0);
}

console.log(`Unknown command: ${command}`);
printHelp();
process.exit(1);

function printHelp() {
  console.log(`Knowledge Brain

Commands:
  npm run demo              Create sample corpus, build graph, export vault
  npm run brain -- reset-demo
  npm run brain -- break    Add conflicting feedback, rebuild, show repair queue
  npm run brain -- full-demo
  npm run brain -- autopilot
  npm run brain -- init [path] [--platform all|codex|claude|cursor|gemini] [--no-install]
  npm run brain -- update [path] [--platform all|codex|claude|cursor|gemini] [--no-install]
  npm run brain -- build    Build from sample-corpus
  npm run brain -- build <path>
  npm run brain -- handoff  Write .knowledge-brain agent handoff pack
  npm run brain -- install-agent [all|codex|claude|cursor|gemini] [path]
  npm run brain -- ingest <url-or-file> [corpus]
  npm run brain -- watch [corpus] [--enrich]
  npm run query -- <text>   Ask the current graph a question
  npm run brain -- ai-enrich
  npm run brain -- ai-review
  npm run brain -- repair propose
  npm run brain -- repair apply [proposal-id]
  npm run brain -- brief
  npm run serve             Open local dashboard server

Outputs:
  ${path.normalize(GRAPH_FILE)}
  brain-vault/
  ${path.normalize(REPORT_FILE)}
`);
}

function printRunSummary(result) {
  const { graph, changes } = result;
  console.log("Knowledge Brain rebuilt.");
  console.log(`Files: ${graph.stats.files} (${changes.added.length} added, ${changes.changed.length} changed, ${changes.unchanged.length} unchanged, ${changes.deleted.length} deleted)`);
  console.log(`Graph: ${graph.nodes.length} nodes, ${graph.edges.length} edges`);
  console.log(`Health: ${graph.health.status}, contradictions=${graph.health.contradictions}, reviewNodes=${graph.stats.reviewNodes}`);
  console.log("Outputs: brain-out/graph.json, brain-out/repair-report.md, brain-vault/");
}

function valueAfter(items, flag) {
  const index = items.indexOf(flag);
  if (index === -1) return null;
  return items[index + 1] ?? null;
}
