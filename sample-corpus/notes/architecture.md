# Architecture Decisions

The MVP uses a local file-system graph because the demo must run without cloud infrastructure.

The first version should not require Neo4j.

The agent should update only changed sources when possible.

The system uses Markdown notes as the durable human interface.

[[Knowledge Brain]] depends on confidence labels to separate extracted facts from inferred relationships.

Knowledge Brain should keep exact count questions deterministic so the agent does not hallucinate statistics.

OpenAI should be used for open-ended synthesis, semantic enrichment, and contradiction review.
