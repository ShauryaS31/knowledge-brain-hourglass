import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileExists } from "./utils.mjs";

const SECTION_START = "<!-- knowledge-brain:start -->";
const SECTION_END = "<!-- knowledge-brain:end -->";

export async function installAgentCommand(platform = "all", targetDir = ".") {
  const root = path.resolve(targetDir);
  await mkdir(root, { recursive: true });
  const platforms = platform === "all" ? ["codex", "claude", "cursor", "gemini"] : [platform];
  const written = [];
  for (const item of platforms) {
    if (item === "codex") written.push(await installCodex(root));
    else if (item === "claude") written.push(...await installClaude(root));
    else if (item === "cursor") written.push(await installCursor(root));
    else if (item === "gemini") written.push(await installGemini(root));
    else return { ok: false, reason: `Unknown platform: ${item}` };
  }
  return { ok: true, root, written: written.filter(Boolean) };
}

async function installCodex(root) {
  const file = path.join(root, "AGENTS.md");
  await upsertSection(file, renderAgentsSection("Codex", "$brain or /brain"));
  return file;
}

async function installClaude(root) {
  const files = [];
  const claudeMd = path.join(root, "CLAUDE.md");
  await upsertSection(claudeMd, renderAgentsSection("Claude Code", "/brain"));
  files.push(claudeMd);

  const commandDir = path.join(root, ".claude", "commands");
  await mkdir(commandDir, { recursive: true });
  const commandFile = path.join(commandDir, "brain.md");
  await writeFile(commandFile, renderSlashCommand(), "utf8");
  files.push(commandFile);
  return files;
}

async function installCursor(root) {
  const dir = path.join(root, ".cursor", "rules");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "knowledge-brain.mdc");
  await writeFile(file, `---
description: Use Knowledge Brain as the compact project memory before answering repository questions.
alwaysApply: true
---

${renderRuleBody("Cursor", "/brain")}
`, "utf8");
  return file;
}

async function installGemini(root) {
  const file = path.join(root, "GEMINI.md");
  await upsertSection(file, renderAgentsSection("Gemini CLI", "/brain"));
  return file;
}

async function upsertSection(file, body) {
  let existing = "";
  if (await fileExists(file)) existing = await readFile(file, "utf8");
  const section = `${SECTION_START}\n${body.trim()}\n${SECTION_END}`;
  const pattern = new RegExp(`${escapeRegExp(SECTION_START)}[\\s\\S]*?${escapeRegExp(SECTION_END)}`);
  const next = pattern.test(existing)
    ? existing.replace(pattern, section)
    : `${existing.trim() ? `${existing.trim()}\n\n` : ""}${section}\n`;
  await writeFile(file, next, "utf8");
}

function renderAgentsSection(platform, trigger) {
  return `## Knowledge Brain

Platform: ${platform}
Trigger: ${trigger}

${renderRuleBody(platform, trigger)}
`;
}

function renderRuleBody(platform, trigger) {
  return `This project can use Knowledge Brain as a portable AI-agent memory layer.

When the user types \`${trigger}\`, or asks you to understand the repository, onboard a new AI agent, find important files, explain architecture, inspect project knowledge, or reduce token-heavy repo scanning:

1. First check whether \`.knowledge-brain/AGENT_HANDOFF.md\` exists.
2. If it exists, read these files before scanning raw source:
   - \`.knowledge-brain/AGENT_HANDOFF.md\`
   - \`.knowledge-brain/REPO_MAP.md\`
   - \`.knowledge-brain/IMPORTANT_FILES.md\`
   - \`.knowledge-brain/RISKS_AND_OPEN_QUESTIONS.md\`
3. If the handoff pack does not exist, run:
   \`\`\`bash
   knowledge-brain build .
   knowledge-brain handoff
   \`\`\`
   If \`knowledge-brain\` is not on PATH, ask the user to run the command from their Knowledge Brain checkout.
4. Use \`.knowledge-brain/graph.json\` for exact graph data, citations, and source paths.
5. Answer using the handoff pack first, then read raw files only when the pack points to them.
6. After meaningful project changes, tell the user to rerun \`knowledge-brain build . && knowledge-brain handoff\`.

Do not pretend the handoff is perfect. If it lacks evidence, say so and inspect the relevant source files.`;
}

function renderSlashCommand() {
  return `Use Knowledge Brain as the repository memory map.

Steps:
1. If .knowledge-brain/AGENT_HANDOFF.md exists, read it first.
2. Then read .knowledge-brain/REPO_MAP.md, IMPORTANT_FILES.md, and RISKS_AND_OPEN_QUESTIONS.md.
3. If the pack is missing, ask the user to run:

\`\`\`bash
knowledge-brain build .
knowledge-brain handoff
\`\`\`

Answer the user's repository question using the Knowledge Brain pack before scanning raw files. Cite source paths when possible.
`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
