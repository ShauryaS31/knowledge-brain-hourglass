import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { AUTOPILOT_FILE, AUTOPILOT_REPORT, runAutopilot } from "./autopilot.mjs";
import { GRAPH_FILE, REPORT_FILE, RUNS_FILE } from "./brain.mjs";
import { buildAnswerWithAi } from "./healer.mjs";
import { getAiStatus } from "./openai-client.mjs";
import { readJson } from "./utils.mjs";

const PORT = Number(process.env.PORT ?? 4173);
const PUBLIC_DIR = path.resolve("public");

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/api/graph") {
      return sendJson(res, await readJson(GRAPH_FILE, { nodes: [], edges: [], health: {} }));
    }
    if (url.pathname === "/api/report") {
      return sendText(res, await readFile(REPORT_FILE, "utf8"), "text/markdown");
    }
    if (url.pathname === "/api/brief") {
      return sendText(res, await readFile("brain-out/brief.md", "utf8"), "text/markdown");
    }
    if (url.pathname === "/api/query") {
      const graph = await readJson(GRAPH_FILE, { nodes: [], edges: [] });
      return sendJson(res, await buildAnswerWithAi(graph, url.searchParams.get("q") ?? ""));
    }
    if (url.pathname === "/api/ai-status") {
      return sendJson(res, await getAiStatus());
    }
    if (url.pathname === "/api/audit") {
      return sendJson(res, await readAuditLog());
    }
    if (url.pathname === "/api/runs") {
      return sendJson(res, await readJson(RUNS_FILE, []));
    }
    if (url.pathname === "/api/repairs") {
      return sendJson(res, await readJson("brain-out/repair-proposals.json", { proposals: [] }));
    }
    if (url.pathname === "/api/autopilot" && req.method === "POST") {
      const result = await runAutopilot({ reset: true, apply: true });
      return sendJson(res, result);
    }
    if (url.pathname === "/api/autopilot") {
      return sendJson(res, await readJson(AUTOPILOT_FILE, null));
    }
    if (url.pathname === "/api/autopilot-report") {
      return sendText(res, await readFile(AUTOPILOT_REPORT, "utf8"), "text/markdown");
    }
    if (url.pathname === "/api/handoff") {
      return sendJson(res, await readHandoffStatus());
    }
    if (url.pathname === "/api/debug") {
      const graph = await readJson(GRAPH_FILE, { nodes: [], edges: [] });
      const runs = await readJson(RUNS_FILE, []);
      const repairs = await readJson("brain-out/repair-proposals.json", { proposals: [] });
      const autopilot = await readJson(AUTOPILOT_FILE, null);
      const audit = await readAuditLog();
      return sendJson(res, {
        graph: { nodes: graph.nodes?.length ?? 0, edges: graph.edges?.length ?? 0 },
        runs: runs.length,
        repairs: repairs.proposals?.length ?? 0,
        autopilot: Boolean(autopilot),
        audit: audit.length
      });
    }

    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const full = path.resolve(PUBLIC_DIR, file);
    if (!full.startsWith(PUBLIC_DIR)) return notFound(res);
    const body = await readFile(full);
    sendBuffer(res, body, contentType(full));
  } catch (error) {
    if (error.code === "ENOENT") return notFound(res);
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(error.stack ?? String(error));
  }
});

server.listen(PORT, () => {
  console.log(`Knowledge Brain dashboard: http://localhost:${PORT}`);
});

function sendJson(res, data) {
  res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

async function readHandoffStatus() {
  const dir = ".knowledge-brain";
  try {
    const files = await readdir(dir);
    const handoff = await readFile(path.join(dir, "AGENT_HANDOFF.md"), "utf8").catch(() => "");
    const prompt = await readFile(path.join(dir, "NEXT_AGENT_PROMPT.md"), "utf8").catch(() => "");
    return {
      exists: true,
      dir,
      files: files.filter((file) => !file.startsWith(".")),
      handoffPreview: handoff.split(/\r?\n/).slice(0, 28).join("\n"),
      nextAgentPrompt: prompt.trim()
    };
  } catch {
    return { exists: false, dir, files: [], handoffPreview: "", nextAgentPrompt: "" };
  }
}

function sendText(res, data, type) {
  res.writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  res.end(data);
}

function sendBuffer(res, data, type) {
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  res.end(data);
}

function notFound(res) {
  res.writeHead(404, { "content-type": "text/plain" });
  res.end("Not found");
}

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".json")) return "application/json";
  return "text/plain; charset=utf-8";
}

async function readAuditLog() {
  try {
    const text = await readFile("brain-out/audit-log.jsonl", "utf8");
    return text
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .slice(-20)
      .reverse();
  } catch {
    return [];
  }
}
