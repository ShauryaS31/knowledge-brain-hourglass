# Knowledge Brain Submission

## One-Line Pitch

Knowledge Brain is a portable project memory layer for humans and AI coding agents. It turns a repository into a cited graph, a compact agent handoff pack, a dashboard, and an Obsidian-readable vault so the next Claude/Codex/Cursor/Gemini session can understand the project without rereading everything.

## Why This Fits The Knowledge Brain Track

The project is not a generic RAG chatbot. It maintains a knowledge base over time and makes it reusable across AI agents:

1. Ingest project files, notes, code, JSON, references, and meeting docs.
2. Extract sources, claims, concepts, decisions, risks, symbols, and relationships.
3. Persist the graph as `brain-out/graph.json`.
4. Generate `.knowledge-brain/` handoff files for new AI coding sessions.
5. Install lightweight agent instructions for Codex, Claude Code, Cursor, and Gemini.
6. Answer questions with deterministic routing for exact facts and OpenAI-backed synthesis for open-ended questions.
7. Detect changed files, stale claims, ambiguous edges, and contradictions.
8. Use OpenAI to review contradictions and enrich the graph when an API key is present.
9. Propose and apply repair actions.
10. Export an Obsidian vault and Canvas map so the knowledge remains human-readable.
11. Write audit logs and proof reports for every maintenance loop.

## Stack

- Node.js ESM, no required runtime dependencies.
- Local file-system graph persistence.
- OpenAI Responses API when `.env` includes `openai_API_KEY`.
- Plain HTML/CSS/JavaScript dashboard.
- Obsidian-compatible Markdown and Canvas export.

## Autonomy Loop

The strongest command is:

```bash
npm run autopilot
```

It runs the complete loop:

baseline build -> inject new contradictory feedback -> rebuild graph -> AI review -> AI enrichment -> repair proposal -> apply repair -> regenerate Obsidian vault -> write `brain-out/autopilot-report.md`.

The same loop is exposed in the dashboard through the `Run Agent Loop` button.

## Agent Handoff Workflow

The practical workflow is:

```bash
knowledge-brain init .
```

That builds the graph, writes `.knowledge-brain/`, and installs agent-native instruction files:

- `AGENTS.md` for Codex and compatible agents.
- `CLAUDE.md` and `.claude/commands/brain.md` for Claude Code.
- `.cursor/rules/knowledge-brain.mdc` for Cursor.
- `GEMINI.md` for Gemini CLI.

Then a user can switch agents and say:

```text
/brain explain this repository before touching code
```

The next agent reads `.knowledge-brain/AGENT_HANDOFF.md`, `REPO_MAP.md`, `IMPORTANT_FILES.md`, and `RISKS_AND_OPEN_QUESTIONS.md` before scanning raw files.

## What To Show

- Dashboard first screen: autonomous loop proof cards, review queue, project intelligence brief.
- Agent Handoff Pack: generated files and copyable next-agent prompt.
- Graph Evidence: zoom, pan, filters, selected-node evidence, graph evidence cards.
- Obsidian: `brain-vault/index.md`, `Review/review-dashboard.md`, `Review/Resolutions/`, and `Knowledge Brain Map.canvas`.
- Proof artifacts: `brain-out/autopilot-report.md`, `brain-out/ai-review-report.md`, `brain-out/repair-proposals.json`, `brain-out/audit-log.jsonl`.

## Why It Is Interesting

Most knowledge graph demos stop at extraction. Knowledge Brain answers a sharper AI-builder problem: what happens when a new agent session needs to understand a repo without burning thousands of tokens? The handoff pack gives it a compact map. The maintenance loop then handles the harder follow-up: what happens after the project changes and the knowledge base becomes wrong?

## Current Limits

- The extractor is intentionally local and deterministic for the submission demo.
- OpenAI calls are optional and fall back when unavailable.
- The graph layout is custom SVG, not a full graph engine.
- PDF/image/video ingestion is planned but not required for this submission path.

## Reviewer Commands

```bash
npm install
npm run autopilot
npm run brain -- init . --no-install
npm run query -- "What changed?"
npm run query -- "What needs review?"
npm run serve
```

Open `http://localhost:4173`.
