import https from "node:https";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { appendAudit } from "./brain.mjs";
import { compactText, hashText, slugify } from "./utils.mjs";

export async function ingestSource(target, corpusDir = "sample-corpus") {
  const rawDir = path.join(corpusDir, "ingested");
  await mkdir(rawDir, { recursive: true });

  let result;
  if (/^https?:\/\//i.test(target)) {
    result = await ingestUrl(target, rawDir);
  } else {
    result = await ingestLocalFile(target, rawDir);
  }

  await appendAudit("ingest.source", `Ingested ${target} into ${result.relativePath}.`, { target, output: result.relativePath });
  return result;
}

async function ingestUrl(url, rawDir) {
  const body = await fetchText(url);
  const title = inferTitle(body) || url;
  const filename = `${slugify(title).slice(0, 70) || hashText(url).slice(0, 12)}.md`;
  const out = path.join(rawDir, filename);
  const markdown = `# ${title}

source_url: ${url}
captured_at: ${new Date().toISOString()}

## Summary

${compactText(stripHtml(body), 900)}

## Raw Extract

${stripHtml(body).slice(0, 8000)}
`;
  await writeFile(out, markdown, "utf8");
  return { path: out, relativePath: out.replaceAll("\\", "/") };
}

async function ingestLocalFile(file, rawDir) {
  const full = path.resolve(file);
  const info = await stat(full);
  const content = await readFile(full, "utf8");
  const filename = `${slugify(path.basename(file, path.extname(file))).slice(0, 70)}.md`;
  const out = path.join(rawDir, filename);
  await writeFile(out, `# ${path.basename(file)}

source_file: ${full}
captured_at: ${new Date().toISOString()}
bytes: ${info.size}

${content.slice(0, 12000)}
`, "utf8");
  return { path: out, relativePath: out.replaceAll("\\", "/") };
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        "user-agent": "KnowledgeBrain/0.1"
      }
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        resolve(fetchText(new URL(res.headers.location, url).toString()));
        return;
      }
      if ((res.statusCode ?? 0) >= 400) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        text += chunk;
      });
      res.on("end", () => resolve(text));
    }).on("error", reject);
  });
}

function inferTitle(body) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1];
  return decodeEntities(stripHtml(title || "")).trim();
}

function stripHtml(value = "") {
  return decodeEntities(String(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim());
}

function decodeEntities(value) {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}
