# Knowledge Brain

## One-line Pitch

Knowledge Brain is a self-healing agent that turns messy project knowledge into a living graph, an Obsidian-readable vault, and a searchable dashboard that explains what changed, what is stale, and what needs human attention.

## Why This Project

Hourglass asked for an autonomous agent that ingests information, constructs a structured knowledge base, provides retrieval, and self-heals over time. Most submissions in this track will likely be RAG apps with a graph visualizer. This project is designed to stand out by proving that the knowledge base can maintain itself when the real world changes.

The demo should show the agent doing four things without hand-holding:

1. Ingest a messy corpus of code, notes, docs, screenshots, and links.
2. Build a structured graph with confidence labels and source evidence.
3. Answer questions through graph traversal and semantic retrieval.
4. Detect stale or contradictory knowledge after a source changes, then repair the graph and Obsidian notes.

## Core Product Idea

Knowledge Brain watches a folder of raw knowledge and maintains three synchronized outputs:

- A machine graph for agent retrieval and reasoning.
- An Obsidian vault for human inspection, editing, and backlink navigation.
- A web dashboard for demo-friendly exploration, search, impact/ripple analysis, and repair logs.

The agent is not just an extractor. It has an operating loop:

1. Observe changed files and new sources.
2. Extract entities, claims, concepts, and relationships.
3. Validate the graph for dangling links, duplicate nodes, missing citations, stale facts, and contradictions.
4. Repair what can be repaired automatically.
5. Mark ambiguous items for human review.
6. Write back clean notes and an audit trail.

## Reference Projects

### Graphify

Repository: https://github.com/safishamsi/graphify

We use Graphify as the inspiration for the ingestion and persistent graph layer. The useful ideas are:

- Mixed input ingestion across code, docs, PDFs, images, videos, and URLs.
- Persistent `graph.json` output.
- Confidence tags: `EXTRACTED`, `INFERRED`, and `AMBIGUOUS`.
- Graph reports with god nodes, surprising connections, and suggested questions.
- Obsidian/wiki export.
- Incremental updates and watch mode.

### Understand Anything

Repository: https://github.com/Lum1104/Understand-Anything

We use Understand Anything as inspiration for the teaching and exploration layer. The useful ideas are:

- Interactive graph dashboard.
- Guided tours and plain-English node explanations.
- Fuzzy and semantic search.
- Diff impact analysis.
- Domain and knowledge views.
- Multi-agent analysis pipeline with validation/review.

## What We Are Building

### MVP Name

Knowledge Brain: Self-Healing Obsidian Agent

### MVP Inputs

- Markdown notes
- Plain text files
- Source code files
- JSON files
- Web links saved in source manifests

PDF, screenshot, and video support can be added after the core loop works.

### MVP Outputs

- `brain-out/graph.json`: canonical graph data.
- `brain-out/audit-log.jsonl`: every ingest, validation, contradiction, and repair event.
- `brain-out/repair-report.md`: human-readable self-healing report.
- `brain-vault/`: Obsidian-compatible Markdown notes generated from graph nodes.
- Web dashboard: graph, search, answer panel, source evidence, stale nodes, contradictions, and repair actions.

## Architecture

```mermaid
flowchart LR
    A[Raw Sources] --> B[Ingestion Agent]
    B --> C[Extraction Pipeline]
    C --> D[Knowledge Graph]
    D --> E[Retriever]
    D --> F[Self-Healing Agent]
    F --> C
    F --> G[Audit Log]
    D --> H[Obsidian Vault Export]
    D --> I[Dashboard]
    E --> I
    G --> I
```

## Agent Responsibilities

### Ingestion Agent

- Scans a corpus directory.
- Detects supported file types.
- Computes content hashes.
- Skips unchanged files.
- Emits source records with paths, timestamps, and metadata.

### Extraction Agent

- Extracts nodes for files, headings, functions, classes, concepts, claims, entities, and sources.
- Extracts edges such as `contains`, `references`, `depends_on`, `supports`, `contradicts`, `updates`, and `duplicates`.
- Attaches source evidence to every extracted or inferred relationship.

### Retrieval Agent

- Answers questions using graph neighborhoods and text search.
- Returns cited sources and related nodes.
- Avoids answering from unsupported graph data.

### Self-Healing Agent

- Detects stale nodes when their source hash changes.
- Finds duplicate or near-duplicate concepts.
- Finds possible contradictions between claims.
- Repairs dangling edges.
- Regenerates affected Obsidian notes.
- Writes an audit trail explaining what happened.

## Data Model

### Node

```ts
type Node = {
  id: string;
  type: "source" | "file" | "section" | "symbol" | "concept" | "claim" | "entity";
  label: string;
  summary: string;
  sourcePath?: string;
  sourceHash?: string;
  evidence?: Evidence[];
  stale?: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};
```

### Edge

```ts
type Edge = {
  id: string;
  source: string;
  target: string;
  relation:
    | "contains"
    | "references"
    | "depends_on"
    | "supports"
    | "contradicts"
    | "duplicates"
    | "updates"
    | "explains"
    | "related";
  confidence: "EXTRACTED" | "INFERRED" | "AMBIGUOUS";
  confidenceScore: number;
  evidence?: Evidence[];
};
```

### Evidence

```ts
type Evidence = {
  sourcePath: string;
  lineStart?: number;
  lineEnd?: number;
  quote?: string;
};
```

## Tech Stack

- Node.js ES modules for the local agent and web app.
- Dependency-free HTML, CSS, and browser JavaScript for the dashboard.
- File-system graph persistence for fast demo iteration.
- Markdown export for Obsidian.
- Optional later integration with Graphify CLI outputs.
- Optional later import adapter for Understand Anything graph JSON.

## Demo Story

### Scene 1: Build the Brain

The user points the agent at a messy folder. The agent scans it, extracts concepts and claims, builds a graph, writes an Obsidian vault, and opens the dashboard.

### Scene 2: Ask a Real Question

The user asks: "What are the biggest unresolved decisions in this project?" The agent answers with cited claims and source notes.

### Scene 3: Break Reality

The user edits a source note so it contradicts a prior decision or changes a key fact.

### Scene 4: Self-Heal

The agent detects the changed hash, marks affected nodes stale, re-extracts only the changed source, identifies the contradiction, repairs graph links, updates Obsidian notes, and writes a repair report.

### Scene 5: Show the Ripple

The dashboard highlights affected nodes and explains which answers changed.

## Implementation Phases

### Phase 1: Working Local Brain

- Create a TypeScript project.
- Implement scanner, hash manifest, graph schema, extraction, and persistence.
- Support Markdown, text, JSON, and code files.
- Generate `brain-out/graph.json`.

### Phase 2: Self-Healing Loop

- Detect changed sources.
- Mark stale graph nodes.
- Detect changed files and rebuild the graph deterministically for the current MVP.
- Remove dangling edges.
- Detect contradictions and duplicates.
- Write `repair-report.md` and `audit-log.json`.

### Phase 3: Obsidian Export

- Export one note per concept/claim/source.
- Add YAML frontmatter.
- Add backlinks for relationships.
- Add evidence sections.
- Add review callouts for ambiguous or contradictory claims.

### Phase 4: Dashboard

- Build graph exploration view.
- Add search and answer panel.
- Add node detail drawer with evidence.
- Add review/claim/source filters.
- Add repair report and cited answer panel.

### Phase 5: Demo Polish

- Seed a realistic corpus.
- Add a scripted demo command.
- Record a two-minute video:
  - ingest
  - ask
  - edit source
  - heal
  - inspect Obsidian/dashboard

## Success Criteria

- The agent can run locally with one command.
- The graph persists across runs.
- Unchanged files are skipped.
- Changed files trigger targeted repair.
- Every answer includes source evidence.
- The dashboard shows the knowledge ripple after a change.
- Obsidian notes are readable and useful without the dashboard.

## Risks

- Building full Graphify and Understand Anything replacements is too large for the deadline.
- The MVP should focus on the self-healing loop, not full multimodal ingestion.
- The dashboard should be demo-sharp, not feature-complete.
- Obsidian integration should be file-based first; plugin/API integration can come later.

## Immediate Build Plan

1. Clone Graphify and Understand Anything into `references/` for study.
2. Create the TypeScript workspace for Knowledge Brain.
3. Implement local graph schema and source scanner.
4. Implement deterministic Markdown/text extraction.
5. Implement self-healing update logic.
6. Export Obsidian vault notes.
7. Build a Vite dashboard around generated graph data.
8. Create a sample corpus and demo script.

## Execution Tracker

### Completed Features

- Reference repositories cloned into `references/`.
- `project.md` created as the product and build plan.
- Local Node.js project scaffolded.
- Corpus scanner implemented for Markdown, text, JSON, config, SQL, and code files.
- Deterministic graph extraction implemented for sources, sections, symbols, concepts, claims, dependencies, duplicates, and contradictions.
- Persistent graph output implemented at `brain-out/graph.json`.
- Self-healing report implemented at `brain-out/repair-report.md`.
- Append-only audit log implemented at `brain-out/audit-log.jsonl`.
- Obsidian vault export implemented at `brain-vault/`.
- Dashboard implemented with graph view, health panel, selected-node panel, repair report, and query box.
- Demo corpus and contradiction simulation implemented with `reset-demo` and `break` commands.
- Structured query routing implemented for file count, graph size, review queue, and health questions.
- OpenAI API configuration and safe `.env` loading.
- AI-backed graph-grounded answers with citations.
- AI extraction pass for richer concepts, decisions, risks, rationales, and unresolved questions.
- AI contradiction reviewer to classify conflicts as true contradiction, stale information, duplicate wording, compatible context, or needs human review.
- Dashboard indicator showing whether AI mode or deterministic fallback mode is active.
- Query result panel that shows cited nodes and evidence.
- Demo script for the two-minute application video.
- Obsidian review workflow for ambiguous and contradictory claims.
- Rich demo corpus using Graphify, Understand Anything, project plan, client constraints, and submission story notes.
- Dashboard story strip and agent timeline.
- Submission guide artifact for recording the two-minute demo.
- Watch mode that rebuilds and reviews the corpus when files change.
- URL/local-file ingestion command.
- Repair proposal and resolution workflow with Obsidian notes.
- Dashboard graph camera with SVG-only zoom, pan, fit, reset, semantic force layout, reduced label noise, and clickable evidence cards.
- One-command autonomous loop implemented with `npm run autopilot`.
- Dashboard `Run Agent Loop` control implemented for build, drift detection, AI review, enrichment, repair, vault export, and proof report.
- Autopilot proof artifacts implemented at `brain-out/autopilot-run.json` and `brain-out/autopilot-report.md`.
- Richer messy project corpus added with meeting notes, launch checklist, support escalation, stale onboarding, API contract, and memory-store code.
- Submission write-up added at `submission.md`.
- Reliability pass completed for `npm run autopilot`, `npm run full-demo`, `ai-review`, `repair propose`, `repair apply`, `brief`, exact count query, dashboard API, and generated Obsidian artifacts.
- Portable agent command workflow added with `knowledge-brain init`, `knowledge-brain update`, `knowledge-brain handoff`, and `knowledge-brain install-agent`.
- Agent instruction installers added for Codex/AGENTS.md, Claude slash commands, Cursor rules, and Gemini handoff files.
- `.knowledge-brain` handoff pack implemented with `AGENT_HANDOFF.md`, `REPO_MAP.md`, `IMPORTANT_FILES.md`, `RISKS_AND_OPEN_QUESTIONS.md`, `NEXT_AGENT_PROMPT.md`, and `graph.json`.
- Dashboard handoff panel added so the app now shows the next-agent memory pack, not only the visual graph.
- Large-repo proof run completed on `references/graphify`: 170 files indexed, 6,500 nodes, 18,110 edges, and a generated handoff pack at `references/graphify/.knowledge-brain`.
- Repo-orientation query route added for questions like "Explain this repo to a new AI coding agent" and "What files should I inspect first?"
- Handoff ranking improved to prioritize README/architecture docs, entrypoints, core source files, and meaningful code symbols over noisy extracted concepts.
- Dashboard graph polish completed with Handoff mode, pruned evidence edges, semantic graph regions, cleaner source/code/claim filters, and readable Fit/Reset camera controls.
- Two-minute submission recording script added at `DEMO_SCRIPT.md`.

### Planned Features

- Submission MVP is complete. Remaining work is recording and submitting the two-minute video.

### Post-MVP Optimizations

- Incremental rebuild optimization that re-extracts only changed files for very large corpora.
