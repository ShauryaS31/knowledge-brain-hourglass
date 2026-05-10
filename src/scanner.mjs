import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { hashText, listFiles, relative } from "./utils.mjs";

const SUPPORTED = new Set([
  ".md", ".mdx", ".txt", ".json", ".yml", ".yaml",
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".py", ".go", ".rs", ".java", ".cs", ".rb", ".php",
  ".sql", ".toml"
]);

const IGNORED_DIRS = [
  ".git",
  "node_modules",
  "brain-out",
  "brain-vault",
  "references",
  "dist",
  "build",
  ".next",
  ".turbo"
];

export function detectKind(extension) {
  if ([".md", ".mdx"].includes(extension)) return "markdown";
  if ([".txt"].includes(extension)) return "text";
  if ([".json"].includes(extension)) return "json";
  if ([".yml", ".yaml", ".toml"].includes(extension)) return "config";
  if ([".sql"].includes(extension)) return "data";
  return "code";
}

export async function scanCorpus(rootDir) {
  const root = path.resolve(rootDir);
  const files = await listFiles(root, { ignoredDirs: IGNORED_DIRS });
  const sources = [];

  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    if (!SUPPORTED.has(extension)) continue;
    const stats = await stat(file);
    if (stats.size > 1024 * 1024) continue;
    const content = await readFile(file, "utf8");
    const relativePath = relative(root, file);
    sources.push({
      id: `source_${hashText(relativePath).slice(0, 12)}`,
      kind: detectKind(extension),
      path: file,
      relativePath,
      extension,
      bytes: stats.size,
      mtimeMs: stats.mtimeMs,
      hash: hashText(content),
      content
    });
  }

  return {
    root,
    scannedAt: new Date().toISOString(),
    totalFiles: sources.length,
    sources
  };
}
