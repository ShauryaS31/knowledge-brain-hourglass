import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export const ROOT = process.cwd();

export function nowIso() {
  return new Date().toISOString();
}

export function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 90) || "item";
}

export function hashText(value) {
  return createHash("sha256").update(value).digest("hex");
}

export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

export async function writeJson(file, data) {
  await ensureDir(path.dirname(file));
  await writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

export function relative(root, file) {
  return path.relative(root, file).replaceAll("\\", "/");
}

export function lineEvidence(sourcePath, lineStart, lineEnd = lineStart, quote = "") {
  return {
    sourcePath,
    lineStart,
    lineEnd,
    quote: quote.trim().slice(0, 240)
  };
}

export function uniqueById(items) {
  const byId = new Map();
  for (const item of items) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return [...byId.values()];
}

export function edgeId(source, relation, target) {
  return `${source}__${relation}__${target}`;
}

export function termSet(value) {
  const stop = new Set([
    "the", "and", "for", "with", "from", "that", "this", "into", "onto",
    "are", "was", "were", "will", "must", "should", "can", "our", "your",
    "have", "has", "use", "uses", "using", "not", "does", "doesnt"
  ]);
  return new Set(
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2 && !stop.has(word))
  );
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let overlap = 0;
  for (const item of a) {
    if (b.has(item)) overlap++;
  }
  return overlap / (a.size + b.size - overlap);
}

export function compactText(value, max = 180) {
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

export async function fileExists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

export async function listFiles(root, options = {}) {
  const ignoredDirs = new Set(options.ignoredDirs ?? []);
  const out = [];

  async function visit(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        await visit(full);
      } else if (entry.isFile()) {
        out.push(full);
      }
    }
  }

  await visit(root);
  return out;
}
