# Knowledge Brain Two-Minute Demo Script

## Recommended Submission Story

Lead with the agent-handoff problem:

"When you run out of context or switch from Claude to Codex to Cursor, every new agent has to relearn the repo. Knowledge Brain turns a repo into a cited memory pack, graph, Obsidian vault, and repair loop so the next agent can start with project memory instead of raw token-heavy files."

## Before Recording

Run:

```powershell
npm run autopilot
npm run brain -- handoff .knowledge-brain
npm run serve
```

Open:

```text
http://localhost:4173
```

## Minute 0:00-0:25 - The Product

Show the dashboard top section.

Say:

"This is Knowledge Brain: autonomous memory ops for messy project knowledge. It watches source files, builds a cited graph, detects contradictions, proposes repairs, exports an Obsidian vault, and generates a compact handoff pack for the next AI coding agent."

Point at:

- Health/status badge.
- File/node/edge metrics.
- Run Agent Loop panel.

## Minute 0:25-0:55 - The Autonomous Loop

Click or show the `Run Agent Loop` proof cards.

Say:

"The loop is not just extraction. It builds a baseline, injects new contradictory feedback, detects drift, reviews the conflict, proposes a repair, applies it, and regenerates the vault and reports."

Show:

- Before: no contradictions.
- After change: contradiction appears.
- After repair: contradiction returns to zero and a resolution exists.

## Minute 0:55-1:20 - Ask The Brain

Ask:

```text
Explain this project to a new AI coding agent.
```

Then ask:

```text
How many files are there?
```

Say:

"Open-ended questions can use AI when the key is present, but exact questions like file counts are deterministic so the system does not hallucinate basic facts."

Show citations under the answer.

## Minute 1:20-1:40 - The Handoff Pack

Scroll to Agent Handoff Pack.

Say:

"This is the part built for real agent workflows. Knowledge Brain writes `.knowledge-brain` with an agent handoff, repo map, important files, risks, next-agent prompt, and graph JSON. A new Claude, Codex, Cursor, or Gemini session can read this before scanning the whole repo."

Show:

- `.knowledge-brain/AGENT_HANDOFF.md`
- `.knowledge-brain/NEXT_AGENT_PROMPT.md`

## Minute 1:40-2:00 - The Graph And Obsidian

Scroll to Graph Evidence.

Click `Handoff`, then `Fit`, then click one node.

Say:

"The graph is not the product by itself. It is the evidence layer. It shows sources, code, claims, decisions, risks, and repairs as linked knowledge with source citations. The same memory is exported to Obsidian so humans can inspect it outside the dashboard."

End with:

"The big use case: when project memory changes or an agent runs out of context, Knowledge Brain gives the next agent a compact, cited, self-healing memory layer."

## Optional Real-Repo Proof

For the Graphify proof, run:

```powershell
npm run brain -- init references\graphify --no-install
npm run query -- "Explain graphify to a new AI coding agent."
```

Expected result:

- 170 source files indexed.
- 6,500 graph nodes.
- 18,110 graph edges.
- Handoff pack generated at `references/graphify/.knowledge-brain`.

Use this only if you want to show scale. For the two-minute submission, the sample autopilot story is cleaner.
