import { readFile } from "node:fs/promises";

let cachedEnv = null;

export async function loadLocalEnv(file = ".env") {
  if (cachedEnv) return cachedEnv;
  const env = {};

  try {
    const text = await readFile(file, "utf8");
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const index = line.indexOf("=");
      if (index === -1) continue;
      const key = line.slice(0, index).trim();
      let value = line.slice(index + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      env[key] = value;
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // Missing .env is valid. The app falls back to deterministic mode.
  }

  cachedEnv = env;
  return env;
}

export async function getOpenAIConfig() {
  const local = await loadLocalEnv();
  const apiKey = process.env.OPENAI_API_KEY || process.env.openai_API_KEY || local.OPENAI_API_KEY || local.openai_API_KEY;
  const model = process.env.OPENAI_MODEL || local.OPENAI_MODEL || "gpt-5.4-mini";
  return {
    apiKey,
    model,
    enabled: Boolean(apiKey && apiKey !== "your_API_key")
  };
}
