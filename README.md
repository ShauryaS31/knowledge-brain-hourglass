# Knowledge Brain

Knowledge Brain is a self-healing project-memory agent built for the Hourglass AI builder application.

It turns messy project notes and code into:

- a cited knowledge graph
- an Obsidian-readable vault
- a local dashboard with graph search and evidence
- a `.knowledge-brain` handoff pack for the next Claude, Codex, Cursor, Gemini, or other AI coding agent

The core idea: when you run out of context or switch agents, the next agent should not relearn the whole repo from scratch. It should inherit compact, cited project memory.

## Quick Start

Requires Node.js 20+.

```bash
git clone https://github.com/ShauryaS31/knowledge-brain-hourglass.git
cd knowledge-brain-hourglass
```

Optional AI mode:

```bash
cp .env.example .env
```

Then edit `.env`:

```env
OPENAI_API_KEY="your_openai_api_key_here"
OPENAI_MODEL="gpt-5.4-mini"
```

No dependencies are required for the current MVP.

Run the full autonomous demo:

```bash
npm run autopilot
npm run brain -- handoff .knowledge-brain
npm run serve
```

Open:

```text
http://localhost:4173/?fresh=20260510c
```

Try these questions in the dashboard or CLI:

```bash
npm run query -- "Explain this project to a new AI coding agent."
npm run query -- "How many files are there?"
npm run query -- "What needs review?"
```

## What The Demo Shows

`npm run autopilot` runs the autonomous maintenance loop:

1. reset the sample project corpus
2. build a baseline graph
3. inject contradictory feedback
4. rebuild and detect the contradiction
5. run AI review when an OpenAI key is available
6. propose a repair
7. apply the repair
8. regenerate the Obsidian vault and proof reports

The dashboard shows:

- autonomous loop proof cards
- cited question answering
- an animated Obsidian-style graph
- review and repair queue
- `.knowledge-brain` agent handoff files
- audit timeline and repair report

If OpenAI is unavailable, exact questions and fallback graph retrieval still work deterministically.

## Environment Safety

Do not commit `.env`.

This repository includes only a safe `.env.example` placeholder. Add your real key locally in `.env`.

## Fastest Submission Run

Run the full autonomous maintenance loop:

```bash
npm run autopilot
```

This resets the sample corpus, builds the baseline graph, injects contradictory feedback, detects the change, runs AI contradiction review when available, proposes a repair, applies it, regenerates the Obsidian vault, and writes:

- `brain-out/autopilot-report.md`
- `brain-out/autopilot-run.json`
- `brain-out/repair-proposals.json`
- `brain-out/ai-review-report.md`
- `brain-out/brief.md`
- `brain-vault/`

Then start the dashboard:

```bash
npm run serve
```

Open `http://localhost:4173`. The first screen includes an autonomous loop panel, project brief, review queue, graph camera, runs, audit timeline, and selected-node evidence.

## Install As An Agent Command

For real use on another repository, install Knowledge Brain as a command and handoff pack, similar to Graphify:

```bash
npm link
knowledge-brain build .
knowledge-brain handoff
knowledge-brain install-agent all .
```

Or run the combined command:

```bash
knowledge-brain init .
```

Refresh after edits:

```bash
knowledge-brain update .
```

This writes:

- `.knowledge-brain/AGENT_HANDOFF.md`
- `.knowledge-brain/REPO_MAP.md`
- `.knowledge-brain/IMPORTANT_FILES.md`
- `.knowledge-brain/RISKS_AND_OPEN_QUESTIONS.md`
- `.knowledge-brain/NEXT_AGENT_PROMPT.md`
- `.knowledge-brain/graph.json`

It also installs lightweight agent instructions for:

- Codex: `AGENTS.md`
- Claude Code: `CLAUDE.md` and `.claude/commands/brain.md`
- Cursor: `.cursor/rules/knowledge-brain.mdc`
- Gemini CLI: `GEMINI.md`

Then in a coding agent, ask:

```text
/brain explain this repository before touching code
```

For Codex, `$brain` also works as a natural skill-style trigger when the installed `AGENTS.md` is present.

If you do not want to globally link the command yet, use the local project form:

```bash
npm run brain -- build "C:\path\to\repo"
npm run brain -- handoff
npm run brain -- install-agent all "C:\path\to\repo"
```

## Run The Demo Pieces Manually

```bash
npm run demo
```

This creates `sample-corpus/`, builds the graph, writes `brain-out/`, and exports `brain-vault/`.

To reset the sample back to a clean starting point:

```bash
npm run brain -- reset-demo
```

Then simulate a real-world knowledge change:

```bash
npm run brain -- break
```

This adds conflicting client feedback, rebuilds the graph, and marks contradictions for review.

Ask the graph a question:

```bash
npm run query -- "what needs review?"
```

Add AI semantic enrichment to the graph:

```bash
npm run brain -- ai-enrich
```

This asks OpenAI to add grounded decision, risk, rationale, question, and insight nodes. It writes `brain-out/ai-enrichment.json`, `brain-out/ai-enrichment-report.md`, updates `brain-out/graph.json`, and regenerates `brain-vault/`.

Ask AI to review possible contradictions:

```bash
npm run brain -- ai-review
```

This classifies each contradiction as `true_contradiction`, `stale_information`, `duplicate_wording`, `compatible_context`, or `needs_human_review`, then writes `brain-out/ai-review.json` and `brain-out/ai-review-report.md`.

Start the dashboard:

```bash
npm run serve
```

Open:

```text
http://localhost:4173
```

Run the full scripted demo:

```bash
npm run full-demo
```

This resets the demo corpus, builds a clean graph, asks a question, injects conflicting feedback, runs contradiction review, attempts AI enrichment, regenerates the Obsidian vault, and writes `brain-out/demo-run.md`.
It also writes `brain-out/submission-guide.md` with a two-minute recording script.

## Agent Commands

Watch a corpus and automatically rebuild/review when files change:

```bash
npm run watch -- sample-corpus
```

Ingest a URL or local file into the corpus:

```bash
npm run brain -- ingest https://example.com
npm run brain -- ingest ./some-notes.md sample-corpus
```

Generate and apply repair proposals:

```bash
npm run brain -- repair propose
npm run brain -- repair apply
```

Generate an executive intelligence brief:

```bash
npm run brain -- brief
```

Run the autonomous loop from the CLI:

```bash
npm run brain -- autopilot
npm run brain -- autopilot --no-reset
npm run brain -- autopilot --no-apply
```

Repair proposal notes are written to:

```text
brain-vault/Review/Resolutions/
```

## Outputs

- `brain-out/graph.json`: canonical graph.
- `brain-out/autopilot-report.md`: before/change/repair proof.
- `brain-out/repair-report.md`: self-healing report.
- `brain-out/audit-log.jsonl`: append-only agent event log.
- `brain-vault/`: Obsidian-compatible generated vault.

## Dashboard Features

- One-click agent loop: build, detect, review, repair, vault export, proof report.
- Graph-only zoom, pan, fit, reset, semantic clustering, filters, and selected-node inspection.
- Review queue with repair proposal cards.
- Project intelligence brief.
- Agent run history and audit timeline.
- Grounded question answering with source citations.

## Reference Repos

- `references/graphify`: ingestion, graph persistence, confidence labels, Obsidian/wiki export inspiration.
- `references/Understand-Anything`: dashboard, guided exploration, diff/ripple analysis inspiration.
