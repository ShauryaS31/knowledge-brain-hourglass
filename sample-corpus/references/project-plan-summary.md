# Knowledge Brain Project Plan

Knowledge Brain is planned as a self-healing knowledge agent.

The project plan defines three synchronized outputs: graph JSON, Obsidian vault, and dashboard.

The project plan says the agent should observe changes, validate the graph, repair what it can, and mark ambiguity for review.

## Source Excerpt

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
