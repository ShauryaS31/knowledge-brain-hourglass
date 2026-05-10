let graph = null;
let aiStatus = null;
let filter = "all";
let graphView = { x: 0, y: 0, scale: 1 };
let graphDrag = null;
let graphBounds = null;
let selectedNodeId = null;
let graphMotion = null;

const GRAPH_STOP_LABELS = new Set(["and", "are", "for", "from", "if", "in", "is", "no", "not", "of", "on", "or", "readme", "se", "step", "the", "ti", "to", "use", "with"]);

const svg = document.querySelector("#graph");
const zoomLevelEl = document.querySelector("#zoomLevel");
const statusEl = document.querySelector("#status");
const graphMeta = document.querySelector("#graphMeta");
const graphListEl = document.querySelector("#graphList");
const storyStrip = document.querySelector("#storyStrip");
const healthEl = document.querySelector("#health");
const detailsEl = document.querySelector("#details");
const answerEl = document.querySelector("#answer");
const citationsEl = document.querySelector("#citations");
const reportEl = document.querySelector("#report");
const briefEl = document.querySelector("#brief");
const timelineEl = document.querySelector("#timeline");
const repairsEl = document.querySelector("#repairs");
const runsEl = document.querySelector("#runs");
const autopilotButton = document.querySelector("#autopilotButton");
const autopilotProofEl = document.querySelector("#autopilotProof");
const handoffFilesEl = document.querySelector("#handoffFiles");
const handoffPromptEl = document.querySelector("#handoffPrompt");

await load();

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-filter]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    filter = button.dataset.filter;
    renderGraph();
  });
});

document.querySelector("#queryForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const q = document.querySelector("#queryInput").value;
  const response = await fetch(`/api/query?q=${encodeURIComponent(q)}`);
  const result = await response.json();
  const mode = result.mode ? `Mode: ${result.mode}${result.model ? ` (${result.model})` : ""}\n\n` : "";
  answerEl.textContent = `${mode}${result.answer}`;
  renderCitations(result.nodes ?? []);
});

autopilotButton?.addEventListener("click", async () => {
  autopilotButton.disabled = true;
  autopilotButton.textContent = "Running...";
  autopilotProofEl.innerHTML = `<div class="proof-card"><strong>Agent is working</strong><span>Building graph, reviewing contradictions, applying repair, and regenerating vault.</span></div>`;
  try {
    const response = await fetch("/api/autopilot", { method: "POST", cache: "no-store" });
    if (!response.ok) throw new Error(`${response.status}`);
    await load();
  } catch (error) {
    autopilotProofEl.innerHTML = `<div class="proof-card danger"><strong>Autopilot failed</strong><span>${escapeHtml(error.message)}</span></div>`;
  } finally {
    autopilotButton.disabled = false;
    autopilotButton.textContent = "Run Agent Loop";
  }
});

document.querySelectorAll("[data-graph-action]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.graphAction === "zoom-in") zoomAtCenter(1.22);
    if (button.dataset.graphAction === "zoom-out") zoomAtCenter(1 / 1.22);
    if (button.dataset.graphAction === "reset") resetGraphView();
    if (button.dataset.graphAction === "fit") fitGraphView();
  });
});

svg.addEventListener("wheel", (event) => {
  event.preventDefault();
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
  const point = svgPoint(event);
  setGraphView({
    scale: clamp(graphView.scale * factor, 0.45, 3.5),
    x: point.x - (point.x - graphView.x) * factor,
    y: point.y - (point.y - graphView.y) * factor
  });
}, { passive: false });

svg.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  svg.setPointerCapture(event.pointerId);
  graphDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
  svg.classList.add("panning");
});

svg.addEventListener("pointermove", (event) => {
  if (!graphDrag || graphDrag.pointerId !== event.pointerId) return;
  const rect = svg.getBoundingClientRect();
  const dx = (event.clientX - graphDrag.x) * 960 / rect.width;
  const dy = (event.clientY - graphDrag.y) * 520 / rect.height;
  graphDrag = { ...graphDrag, x: event.clientX, y: event.clientY };
  setGraphView({ x: graphView.x + dx, y: graphView.y + dy });
});

svg.addEventListener("pointerup", endGraphDrag);
svg.addEventListener("pointercancel", endGraphDrag);

async function load() {
  graph = await fetchJson("/api/graph", { nodes: [], edges: [], health: {}, stats: {} });
  aiStatus = await fetchJson("/api/ai-status", { enabled: false });
  const report = await fetchText("/api/report", "No report yet.");
  const brief = await fetchText("/api/brief", "Run npm run brain -- brief to generate a project intelligence brief.");
  const timeline = await fetchJson("/api/audit", []);
  const runs = await fetchJson("/api/runs", []);
  const repairs = await fetchJson("/api/repairs", { proposals: [] });
  const autopilot = await fetchJson("/api/autopilot", null);
  const handoff = await fetchJson("/api/handoff", { exists: false, files: [] });
  window.__knowledgeBrain = { graph, aiStatus, timeline, runs, repairs, autopilot, handoff };
  reportEl.textContent = report;
  briefEl.textContent = brief;
  renderStatus();
  renderStory();
  renderHealth();
  renderTimeline(timeline);
  renderRepairs(repairs.proposals ?? []);
  renderRuns(runs);
  renderAutopilot(autopilot);
  renderHandoff(handoff);
  renderGraph();
}

async function fetchJson(url, fallback) {
  try {
    const response = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn(`Failed to load ${url}`, error);
    return fallback;
  }
}

async function fetchText(url, fallback) {
  try {
    const response = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`${response.status}`);
    return await response.text();
  } catch (error) {
    console.warn(`Failed to load ${url}`, error);
    return fallback;
  }
}

function renderStatus() {
  const status = graph.health?.status ?? "unknown";
  statusEl.textContent = status.replace("_", " ");
  statusEl.className = `status ${status}`;
  if (aiStatus?.enabled) {
    statusEl.textContent = `${status.replace("_", " ")} - AI ${aiStatus.model}`;
  }
  graphMeta.textContent = `${graph.nodes?.length ?? 0} nodes, ${graph.edges?.length ?? 0} edges, generated ${graph.generatedAt ?? "never"}`;
}

function renderHealth() {
  if (!healthEl) return;
  const health = graph.health ?? {};
  const metrics = [
    ["Files", graph.stats?.files ?? 0],
    ["Nodes", graph.nodes?.length ?? 0],
    ["Edges", graph.edges?.length ?? 0],
    ["Changed", health.changedFiles ?? 0],
    ["Unchanged", health.unchangedFiles ?? 0],
    ["Contradictions", health.contradictions ?? 0],
    ["Review", graph.stats?.reviewNodes ?? 0],
    ["Ambiguous", health.ambiguousEdges ?? 0],
    ["Repaired", health.danglingEdgesRemoved ?? 0]
  ];
  healthEl.innerHTML = metrics.map(([label, value]) => `
    <div class="metric"><strong>${value}</strong><span>${label}</span></div>
  `).join("");
}

function renderStory() {
  const health = graph.health ?? {};
  const items = [
    ["Files watched", graph.stats?.files ?? 0],
    ["Knowledge nodes", graph.nodes?.length ?? 0],
    ["Review queue", graph.stats?.reviewNodes ?? 0],
    ["AI reviews", health.aiReviewedContradictions ?? 0]
  ];
  storyStrip.innerHTML = items.map(([label, value]) => `
    <div class="story-item"><strong>${value}</strong><span>${label}</span></div>
  `).join("");
}

function renderTimeline(items) {
  if (!items.length) {
    timelineEl.innerHTML = `<div class="timeline-item"><strong>No audit events loaded</strong>Run <code>npm run full-demo</code>, then refresh.</div>`;
    return;
  }
  timelineEl.innerHTML = items.slice(0, 6).map((item) => `
    <div class="timeline-item">
      <strong>${escapeHtml(item.type ?? "event")}</strong>
      ${escapeHtml(item.message ?? "")}
    </div>
  `).join("");
}

function renderRepairs(items) {
  if (!items.length) {
    repairsEl.innerHTML = `<div class="timeline-item"><strong>No repair proposals loaded</strong>Run <code>npm run brain -- repair propose</code>, then refresh.</div>`;
    return;
  }
  repairsEl.innerHTML = items.slice(0, 5).map((item) => `
    <div class="repair-card">
      <span class="tag">${escapeHtml(item.status ?? "proposed")}</span>
      <strong>${escapeHtml(item.classification ?? "proposal")}</strong>
      <p>${escapeHtml(item.title ?? "Repair proposal")}</p>
      <p>${escapeHtml(item.recommendedAction ?? item.summary ?? "")}</p>
    </div>
  `).join("");
}

function renderRuns(items) {
  if (!items.length) {
    runsEl.innerHTML = `<div class="run-card"><strong>No agent runs loaded</strong>Run <code>npm run full-demo</code>, then refresh.</div>`;
    return;
  }
  runsEl.innerHTML = items.slice(-6).reverse().map((run) => `
    <div class="run-card">
      <strong>${escapeHtml(run.reason ?? "run")}</strong>
      ${escapeHtml(run.startedAt ?? "")}<br>
      ${run.graph ? `${run.graph.files} files - ${run.graph.nodes} nodes - ${run.graph.edges} edges` : ""}
      <br>${(run.steps ?? []).slice(-2).map((step) => escapeHtml(step.message)).join("<br>")}
    </div>
  `).join("");
}

function renderGraph() {
  cancelGraphMotion();
  const nodes = visibleNodes();
  if (!nodes.length) {
    svg.innerHTML = `<text x="40" y="80" fill="#8e9aa8" font-size="18">No graph nodes loaded. Run npm run full-demo, then refresh.</text>`;
    graphListEl.innerHTML = "";
    return;
  }
  const nodeIds = new Set(nodes.map((node) => node.id));
  const rawEdges = (graph.edges ?? []).filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  const edges = visibleEdges(nodes, rawEdges);
  const positions = layout(nodes, edges);
  const degree = degreeMap(edges);

  svg.innerHTML = "";
  svg.setAttribute("data-rendered-nodes", String(nodes.length));
  svg.setAttribute("data-rendered-edges", String(edges.length));

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  defs.innerHTML = `
    <filter id="nodeGlow" x="-80%" y="-80%" width="260%" height="260%">
      <feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#28c7a6" flood-opacity="0.34"></feDropShadow>
    </filter>
  `;
  svg.appendChild(defs);

  const viewport = document.createElementNS("http://www.w3.org/2000/svg", "g");
  viewport.setAttribute("id", "graphViewport");
  svg.appendChild(viewport);

  const edgeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  edgeLayer.setAttribute("class", "edge-layer");
  viewport.appendChild(edgeLayer);

  const nodeLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
  nodeLayer.setAttribute("class", "node-layer");
  viewport.appendChild(nodeLayer);

  const renderedEdges = [];
  for (const edge of edges) {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (!a || !b) continue;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const curve = Math.min(52, Math.max(-52, hashNumber(edge.id ?? `${edge.source}-${edge.target}`) % 104 - 52));
    path.setAttribute("d", edgePath(a, b, curve));
    const selectedEdge = selectedNodeId && (edge.source === selectedNodeId || edge.target === selectedNodeId);
    path.setAttribute("class", `edge ${edge.relation} ${selectedEdge ? "selected" : ""}`);
    path.setAttribute("stroke", edgeColor(edge));
    path.setAttribute("stroke-width", selectedEdge ? "2.3" : edge.relation === "contradicts" ? "2.4" : "1.05");
    edgeLayer.appendChild(path);
    renderedEdges.push({ edge, path, curve });
  }

  const renderedNodes = [];
  for (const node of nodes) {
    const pos = positions.get(node.id);
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const major = isMajorNode(node, degree);
    group.setAttribute("class", `node ${major ? "major" : ""} ${node.id === selectedNodeId ? "selected" : ""}`);
    group.setAttribute("transform", `translate(${pos.x}, ${pos.y})`);
    group.addEventListener("click", () => {
      selectedNodeId = node.id;
      renderDetails(node);
      renderGraph();
    });

    const halo = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    halo.setAttribute("class", "node-halo");
    halo.setAttribute("r", radiusFor(node) + 8);
    group.appendChild(halo);

    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("r", radiusFor(node));
    circle.setAttribute("fill", colorFor(node));
    circle.setAttribute("data-node-id", node.id);
    group.appendChild(circle);

    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${node.label} - ${node.type} - ${degree.get(node.id) ?? 0} visible links`;
    group.appendChild(title);

    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("class", "node-label");
    text.setAttribute("x", 12);
    text.setAttribute("y", 4);
    text.textContent = trimLabel(node.label);
    group.appendChild(text);
    nodeLayer.appendChild(group);
    renderedNodes.push({ node, group });
  }
  graphBounds = getGraphBounds(positions);
  fitGraphView();
  renderGraphList(nodes, edges);
  startGraphMotion(nodes, edges, positions, renderedNodes, renderedEdges);
}

function renderGraphList(nodes, edges) {
  if (!graphListEl) return;
  const degree = edges.reduce((acc, edge) => {
    acc.set(edge.source, (acc.get(edge.source) ?? 0) + 1);
    acc.set(edge.target, (acc.get(edge.target) ?? 0) + 1);
    return acc;
  }, new Map());
  const featured = [...nodes]
    .sort((a, b) => (degree.get(b.id) ?? 0) + nodePriority(b) - ((degree.get(a.id) ?? 0) + nodePriority(a)))
    .slice(0, 10);
  graphListEl.innerHTML = featured.map((node) => {
    const evidence = node.evidence?.[0];
    const source = evidence?.sourcePath ?? node.sourcePath ?? "graph";
    const line = evidence?.lineStart ? `:${evidence.lineStart}` : "";
    return `
      <button class="graph-card ${node.id === selectedNodeId ? "selected" : ""}" data-node-id="${escapeHtml(node.id)}">
        <span class="node-dot" style="background:${colorFor(node)}"></span>
        <span>
          <strong>${escapeHtml(trimLabel(node.label))}</strong>
          <small>${escapeHtml(node.type)} - ${degree.get(node.id) ?? 0} links - ${escapeHtml(source)}${line}</small>
        </span>
      </button>
    `;
  }).join("");
  graphListEl.querySelectorAll("[data-node-id]").forEach((item) => {
    item.addEventListener("click", () => {
      const node = graph.nodes.find((candidate) => candidate.id === item.dataset.nodeId);
      if (node) {
        selectedNodeId = node.id;
        renderDetails(node);
        renderGraph();
      }
    });
  });
}

function visibleNodes() {
  const nodes = graph.nodes ?? [];
  if (filter === "all") return prioritizeNodes(nodes).slice(0, 72);
  if (filter === "handoff") return handoffNodes(nodes).slice(0, 72);
  if (filter === "needs-review") return nodes.filter((node) => node.tags?.includes("needs-review"));
  return prioritizeNodes(nodes.filter((node) => node.type === filter)).slice(0, 72);
}

function prioritizeNodes(nodes) {
  return [...nodes]
    .filter(isUsefulGraphNode)
    .sort((a, b) => nodePriority(b) - nodePriority(a));
}

function nodePriority(node) {
  let score = 0;
  score += sourceBoost(node.sourcePath ?? node.label);
  if (node.tags?.includes("needs-review")) score += 100;
  if (node.tags?.includes("ai-enriched")) score += 70;
  if (node.type === "source") score += 60;
  if (node.type === "claim") score += 45;
  if (node.type === "resolution") score += 90;
  return score;
}

function handoffNodes(nodes) {
  const useful = prioritizeNodes(nodes);
  const buckets = [
    useful.filter((node) => node.type === "source").slice(0, 14),
    useful.filter((node) => node.type === "symbol").slice(0, 12),
    useful.filter((node) => node.type === "decision").slice(0, 10),
    useful.filter((node) => node.type === "risk").slice(0, 8),
    useful.filter((node) => node.type === "resolution").slice(0, 8),
    useful.filter((node) => node.type === "claim").slice(0, 12)
  ];
  const seen = new Set();
  const selected = buckets.flat().filter((node) => {
    if (seen.has(node.id)) return false;
    seen.add(node.id);
    return true;
  });
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const neighborIds = [];
  for (const edge of graph.edges ?? []) {
    const sourceSelected = seen.has(edge.source);
    const targetSelected = seen.has(edge.target);
    if (!sourceSelected && !targetSelected) continue;
    const otherId = sourceSelected ? edge.target : edge.source;
    if (!seen.has(otherId)) neighborIds.push(otherId);
  }
  for (const id of neighborIds) {
    if (selected.length >= 64) break;
    const node = byId.get(id);
    if (!node || seen.has(node.id) || !isUsefulGraphNode(node)) continue;
    seen.add(node.id);
    selected.push(node);
  }
  return selected;
}

function visibleEdges(nodes, edges) {
  const degree = degreeMap(edges);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const selectedEdges = selectedNodeId
    ? edges.filter((edge) => edge.source === selectedNodeId || edge.target === selectedNodeId)
    : [];
  const backbone = edges
    .filter((edge) => {
      if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return false;
      if (edge.relation === "contradicts" || edge.relation === "resolved_contradiction") return true;
      if (edge.confidence === "AMBIGUOUS") return true;
      return (degree.get(edge.source) ?? 0) >= 2 && (degree.get(edge.target) ?? 0) >= 2;
    })
    .sort((a, b) => edgePriority(b, degree) - edgePriority(a, degree))
    .slice(0, selectedNodeId ? 120 : 110);
  return uniqueEdges([...selectedEdges, ...backbone]);
}

function uniqueEdges(edges) {
  const seen = new Set();
  return edges.filter((edge) => {
    const key = edge.id ?? `${edge.source}:${edge.relation}:${edge.target}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function edgePriority(edge, degree) {
  let score = (degree.get(edge.source) ?? 0) + (degree.get(edge.target) ?? 0);
  if (edge.relation === "contradicts") score += 200;
  if (edge.relation === "resolved_contradiction") score += 180;
  if (edge.relation === "supports") score += 60;
  if (edge.confidence === "AMBIGUOUS") score += 80;
  return score;
}

function degreeMap(edges) {
  return edges.reduce((acc, edge) => {
    acc.set(edge.source, (acc.get(edge.source) ?? 0) + 1);
    acc.set(edge.target, (acc.get(edge.target) ?? 0) + 1);
    return acc;
  }, new Map());
}

function layout(nodes, edges) {
  const positions = new Map();
  const velocities = new Map();
  const center = { x: 480, y: 260 };
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  nodes.forEach((node, index) => {
    const ring = Math.sqrt(index / Math.max(1, nodes.length));
    const angle = index * goldenAngle + (hashNumber(node.id) % 48) / 48;
    const radius = 56 + ring * 245;
    const offset = typeOffsetFor(node.type);
    positions.set(node.id, {
      x: center.x + Math.cos(angle) * radius + offset.x,
      y: center.y + Math.sin(angle) * radius + offset.y
    });
    velocities.set(node.id, { x: 0, y: 0 });
  });

  const edgePairs = edges
    .map((edge) => ({ ...edge, a: positions.get(edge.source), b: positions.get(edge.target) }))
    .filter((edge) => edge.a && edge.b);

  for (let step = 0; step < 120; step += 1) {
    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      const pa = positions.get(a.id);
      const va = velocities.get(a.id);
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        const pb = positions.get(b.id);
        const vb = velocities.get(b.id);
        const dx = pa.x - pb.x || 0.01;
        const dy = pa.y - pb.y || 0.01;
        const d2 = Math.max(360, dx * dx + dy * dy);
        const d = Math.sqrt(d2);
        const push = Math.min(3.8, 1850 / d2);
        va.x += (dx / d) * push;
        va.y += (dy / d) * push;
        vb.x -= (dx / d) * push;
        vb.y -= (dy / d) * push;
      }
    }

    for (const edge of edgePairs) {
      const a = positions.get(edge.source);
      const b = positions.get(edge.target);
      const va = velocities.get(edge.source);
      const vb = velocities.get(edge.target);
      const dx = b.x - a.x || 0.01;
      const dy = b.y - a.y || 0.01;
      const d = Math.hypot(dx, dy);
      const desired = edge.relation === "contradicts" ? 150 : edge.relation === "mentions" ? 118 : 102;
      const pull = (d - desired) * 0.0052;
      va.x += (dx / d) * pull;
      va.y += (dy / d) * pull;
      vb.x -= (dx / d) * pull;
      vb.y -= (dy / d) * pull;
    }

    for (const node of nodes) {
      const pos = positions.get(node.id);
      const velocity = velocities.get(node.id);
      const offset = typeOffsetFor(node.type);
      velocity.x += (center.x + offset.x - pos.x) * 0.004;
      velocity.y += (center.y + offset.y - pos.y) * 0.004;
      pos.x = clamp(pos.x + velocity.x, 40, 920);
      pos.y = clamp(pos.y + velocity.y, 36, 484);
      velocity.x *= 0.78;
      velocity.y *= 0.78;
    }
  }

  return positions;
}

function startGraphMotion(nodes, edges, positions, renderedNodes, renderedEdges) {
  const velocities = new Map(nodes.map((node) => [
    node.id,
    {
      x: ((hashNumber(`${node.id}:vx`) % 80) - 40) / 130,
      y: ((hashNumber(`${node.id}:vy`) % 80) - 40) / 130
    }
  ]));
  const center = { x: 480, y: 260 };
  const edgePairs = edges
    .map((edge) => ({ edge, a: positions.get(edge.source), b: positions.get(edge.target) }))
    .filter((item) => item.a && item.b);
  let frame = 0;

  function animate() {
    frame += 1;
    const alpha = Math.max(0.16, 0.72 * Math.exp(-frame / 260));

    for (let i = 0; i < nodes.length; i += 1) {
      const a = nodes[i];
      const pa = positions.get(a.id);
      const va = velocities.get(a.id);
      for (let j = i + 1; j < nodes.length; j += 1) {
        const b = nodes[j];
        const pb = positions.get(b.id);
        const vb = velocities.get(b.id);
        const dx = pa.x - pb.x || 0.01;
        const dy = pa.y - pb.y || 0.01;
        const d2 = Math.max(420, dx * dx + dy * dy);
        const d = Math.sqrt(d2);
        const push = Math.min(1.45, 680 / d2) * alpha;
        va.x += (dx / d) * push;
        va.y += (dy / d) * push;
        vb.x -= (dx / d) * push;
        vb.y -= (dy / d) * push;
      }
    }

    for (const { edge } of edgePairs) {
      const a = positions.get(edge.source);
      const b = positions.get(edge.target);
      const va = velocities.get(edge.source);
      const vb = velocities.get(edge.target);
      const dx = b.x - a.x || 0.01;
      const dy = b.y - a.y || 0.01;
      const d = Math.hypot(dx, dy) || 1;
      const desired = edge.relation === "contradicts" ? 150 : edge.relation === "mentions" ? 118 : 104;
      const pull = (d - desired) * 0.0026 * alpha;
      va.x += (dx / d) * pull;
      va.y += (dy / d) * pull;
      vb.x -= (dx / d) * pull;
      vb.y -= (dy / d) * pull;
    }

    for (const node of nodes) {
      const pos = positions.get(node.id);
      const velocity = velocities.get(node.id);
      const offset = typeOffsetFor(node.type);
      const driftSeed = hashNumber(node.id) % 360;
      velocity.x += (center.x + offset.x - pos.x) * 0.0022 * alpha;
      velocity.y += (center.y + offset.y - pos.y) * 0.0022 * alpha;
      velocity.x += Math.sin((frame + driftSeed) * 0.026) * 0.018;
      velocity.y += Math.cos((frame + driftSeed) * 0.022) * 0.018;
      pos.x = clamp(pos.x + velocity.x, 40, 920);
      pos.y = clamp(pos.y + velocity.y, 36, 484);
      velocity.x *= 0.86;
      velocity.y *= 0.86;
    }

    updateRenderedGraph(positions, renderedNodes, renderedEdges);
    graphBounds = getGraphBounds(positions);
    graphMotion = requestAnimationFrame(animate);
  }

  graphMotion = requestAnimationFrame(animate);
}

function updateRenderedGraph(positions, renderedNodes, renderedEdges) {
  for (const { node, group } of renderedNodes) {
    const pos = positions.get(node.id);
    if (pos) group.setAttribute("transform", `translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`);
  }
  for (const { edge, path, curve } of renderedEdges) {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (a && b) path.setAttribute("d", edgePath(a, b, curve));
  }
}

function cancelGraphMotion() {
  if (!graphMotion) return;
  cancelAnimationFrame(graphMotion);
  graphMotion = null;
}

function edgePath(a, b, curve) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / dist) * curve;
  const cy = my + (dx / dist) * curve;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

function typeOffsetFor(type) {
  return {
    source: { x: -120, y: 0 },
    section: { x: -70, y: -85 },
    symbol: { x: -80, y: 88 },
    claim: { x: 12, y: 0 },
    rationale: { x: 82, y: -76 },
    decision: { x: 85, y: 78 },
    risk: { x: 35, y: 96 },
    resolution: { x: 135, y: 0 },
    concept: { x: 128, y: -10 },
    community: { x: 120, y: -105 },
    question: { x: 122, y: 88 }
  }[type] ?? { x: 0, y: 0 };
}

function isMajorNode(node, degree) {
  return node.tags?.includes("needs-review")
    || node.type === "resolution"
    || node.tags?.includes("ai-enriched")
    || (node.type === "source" && (degree.get(node.id) ?? 0) >= 7)
    || (degree.get(node.id) ?? 0) >= 9;
}

function fitGraphView() {
  if (!graphBounds) return;
  const padding = 54;
  const width = graphBounds.maxX - graphBounds.minX + padding * 2;
  const height = graphBounds.maxY - graphBounds.minY + padding * 2;
  const scale = clamp(Math.min(960 / width, 520 / height), 0.7, 1.55);
  setGraphView({
    scale,
    x: 480 - ((graphBounds.minX + graphBounds.maxX) / 2) * scale,
    y: 260 - ((graphBounds.minY + graphBounds.maxY) / 2) * scale
  });
}

function resetGraphView() {
  fitGraphView();
}

function zoomAtCenter(factor) {
  const point = { x: 480, y: 260 };
  setGraphView({
    scale: clamp(graphView.scale * factor, 0.45, 3.5),
    x: point.x - (point.x - graphView.x) * factor,
    y: point.y - (point.y - graphView.y) * factor
  });
}

function setGraphView(next) {
  graphView = {
    x: Number.isFinite(next.x) ? next.x : graphView.x,
    y: Number.isFinite(next.y) ? next.y : graphView.y,
    scale: Number.isFinite(next.scale) ? next.scale : graphView.scale
  };
  const viewport = document.querySelector("#graphViewport");
  if (viewport) viewport.setAttribute("transform", `translate(${graphView.x.toFixed(2)} ${graphView.y.toFixed(2)}) scale(${graphView.scale.toFixed(3)})`);
  if (zoomLevelEl) zoomLevelEl.textContent = `${Math.round(graphView.scale * 100)}%`;
}

function svgPoint(event) {
  const rect = svg.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * 960 / rect.width,
    y: (event.clientY - rect.top) * 520 / rect.height
  };
}

function endGraphDrag(event) {
  if (!graphDrag || graphDrag.pointerId !== event.pointerId) return;
  graphDrag = null;
  svg.classList.remove("panning");
}

function getGraphBounds(positions) {
  const points = [...positions.values()];
  return points.reduce((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y)
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

function hashNumber(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function renderDetails(node) {
  selectedNodeId = node.id;
  document.querySelectorAll(".graph-card").forEach((item) => item.classList.toggle("selected", item.dataset.nodeId === node.id));
  const outgoing = (graph.edges ?? []).filter((edge) => edge.source === node.id).slice(0, 8);
  const incoming = (graph.edges ?? []).filter((edge) => edge.target === node.id).slice(0, 8);
  detailsEl.innerHTML = `
    <strong>${escapeHtml(node.label)}</strong>
    <p>${escapeHtml(node.summary)}</p>
    <p><code>${escapeHtml(node.id)}</code></p>
    <p>Type: ${escapeHtml(node.type)}<br>Source: ${escapeHtml(node.sourcePath ?? "graph")}</p>
    <p>Tags: ${(node.tags ?? []).map(escapeHtml).join(", ") || "none"}</p>
    <p><strong>Evidence</strong><br>${renderEvidence(node)}</p>
    <p><strong>Edges</strong><br>${[...outgoing, ...incoming].map((edge) => renderEdge(edge, node.id)).join("<br>") || "No edges"}</p>
  `;
}

function renderAutopilot(run) {
  if (!autopilotProofEl) return;
  if (!run) {
    autopilotProofEl.innerHTML = `
      <div class="proof-card"><strong>Ready</strong><span>Run the loop to create a before/change/repair proof artifact.</span></div>
      <div class="proof-card"><strong>Output</strong><span>Writes brain-out/autopilot-report.md and updates brain-vault/.</span></div>
      <div class="proof-card"><strong>Review</strong><span>AI review is used when available, with deterministic fallback behavior.</span></div>
    `;
    return;
  }
  const items = [
    ["Before", `${run.before?.nodes ?? 0} nodes, ${run.before?.contradictions ?? 0} contradictions`],
    ["After change", `${run.afterChange?.nodes ?? 0} nodes, ${run.afterChange?.contradictions ?? 0} contradictions`],
    ["After repair", `${run.afterRepair?.nodes ?? 0} nodes, ${run.afterRepair?.contradictions ?? 0} contradictions, ${run.afterRepair?.resolutions ?? 0} resolutions`],
    ["Last run", run.finishedAt ?? "unknown"]
  ];
  autopilotProofEl.innerHTML = items.map(([label, value]) => `
    <div class="proof-card">
      <strong>${escapeHtml(label)}</strong>
      <span>${escapeHtml(value)}</span>
    </div>
  `).join("");
}

function renderHandoff(handoff) {
  if (!handoffFilesEl || !handoffPromptEl) return;
  if (!handoff?.exists) {
    handoffFilesEl.innerHTML = `
      <div class="proof-card"><strong>No handoff pack yet</strong><span>Run <code>knowledge-brain init .</code> or <code>npm run brain -- handoff</code>.</span></div>
    `;
    handoffPromptEl.textContent = "No next-agent prompt generated yet.";
    return;
  }
  handoffFilesEl.innerHTML = handoff.files.map((file) => `
    <div class="handoff-file">
      <strong>${escapeHtml(file)}</strong>
      <span>${escapeHtml(handoff.dir)}/${escapeHtml(file)}</span>
    </div>
  `).join("");
  handoffPromptEl.textContent = handoff.nextAgentPrompt || handoff.handoffPreview || "Handoff pack is present.";
}

function renderCitations(nodes) {
  const cited = nodes
    .filter((node) => node.evidence?.length || node.sourcePath)
    .slice(0, 6);
  if (!cited.length) {
    citationsEl.innerHTML = "";
    return;
  }
  citationsEl.innerHTML = cited.map((node) => {
    const evidence = node.evidence?.[0];
    const location = evidence?.sourcePath || node.sourcePath || "graph";
    const line = evidence?.lineStart ? `:${evidence.lineStart}` : "";
    return `
      <div class="citation">
        <strong>${escapeHtml(node.label)}</strong>
        <span>${escapeHtml(node.type)} - ${escapeHtml(location)}${line}</span>
      </div>
    `;
  }).join("");
}

function renderEvidence(node) {
  if (!node.evidence?.length) return "No evidence recorded.";
  return node.evidence.map((item) => `${escapeHtml(item.sourcePath)}${item.lineStart ? `:${item.lineStart}` : ""}`).join("<br>");
}

function renderEdge(edge, currentId) {
  const otherId = edge.source === currentId ? edge.target : edge.source;
  const other = graph.nodes.find((node) => node.id === otherId);
  return `${escapeHtml(edge.relation)} ${escapeHtml(other?.label ?? edge.target)} (${escapeHtml(edge.confidence)})`;
}

function edgeColor(edge) {
  if (edge.relation === "contradicts") return "#f05252";
  if (edge.relation === "resolved_contradiction") return "#28c7a6";
  if (edge.confidence === "AMBIGUOUS") return "#f59e0b";
  if (edge.relation === "supports") return "#60a5fa";
  return "#46515e";
}

function typeLabel(type) {
  return {
    source: "Sources",
    symbol: "Code",
    claim: "Claims",
    decision: "Decisions",
    risk: "Risks",
    resolution: "Repairs",
    concept: "Concepts",
    question: "Questions",
    rationale: "Rationales",
    section: "Sections"
  }[type] ?? type;
}

function colorFor(node) {
  if (node.tags?.includes("needs-review")) return "#f05252";
  if (node.tags?.includes("ai-enriched")) return "#f59e0b";
  if (node.type === "source") return "#60a5fa";
  if (node.type === "claim") return "#a78bfa";
  if (node.type === "symbol") return "#94a3b8";
  if (node.type === "resolution") return "#28c7a6";
  return "#34d399";
}

function radiusFor(node) {
  if (node.tags?.includes("needs-review")) return 10;
  if (node.type === "source") return 9;
  return 7;
}

function isUsefulGraphNode(node) {
  if (node.type === "source" || node.type === "resolution") return true;
  const label = String(node.label ?? "").trim();
  if (!label) return false;
  const lower = label.toLowerCase();
  if (GRAPH_STOP_LABELS.has(lower)) return false;
  if (/^[a-z]{1,2}$/i.test(label)) return false;
  if (node.type === "concept" && label.length < 4) return false;
  if (node.type === "symbol" && ["child", "children", "item", "items", "only", "here", "there", "value", "values", "data", "node", "nodes", "edge", "edges", "path", "paths", "text", "line", "lines", "esc"].includes(lower)) return false;
  return true;
}

function sourceBoost(value) {
  const p = String(value ?? "").replace(/\\/g, "/").toLowerCase();
  if (/(^|\/)readme\.md$/.test(p)) return 120;
  if (/(architecture|overview|project|product|brief|how-it-works|guide)\.(md|mdx|txt)$/.test(p)) return 95;
  if (/(package\.json|pyproject\.toml|requirements\.txt|setup\.py)$/.test(p)) return 70;
  if (/(^|\/)(worked|docs\/translations)\//.test(p)) return -90;
  if (/(^|\/)(src|lib|app|graphify|server|api)\//.test(p)) return 55;
  return 0;
}

function trimLabel(label) {
  return label.length > 28 ? `${label.slice(0, 25)}...` : label;
}

function groupBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item);
    acc[key] ??= [];
    acc[key].push(item);
    return acc;
  }, {});
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[char]);
}
