import https from "node:https";
import { getOpenAIConfig } from "./env.mjs";

const RESPONSES_HOST = "api.openai.com";
const RESPONSES_PATH = "/v1/responses";

export async function getAiStatus() {
  const config = await getOpenAIConfig();
  return {
    enabled: config.enabled,
    provider: "openai",
    model: config.model
  };
}

export async function createOpenAIResponse({ instructions, input, maxOutputTokens = 900, temperature = 0.2, textFormat = null }) {
  const config = await getOpenAIConfig();
  if (!config.enabled) {
    return { ok: false, reason: "OpenAI API key is not configured." };
  }

  let data;
  try {
    data = await requestJson({
      apiKey: config.apiKey,
      body: {
        model: config.model,
        instructions,
        input,
        max_output_tokens: maxOutputTokens,
        temperature,
        store: false,
        ...(textFormat ? { text: { format: textFormat } } : {})
      }
    });
  } catch (error) {
    return {
      ok: false,
      reason: `Could not reach OpenAI API: ${error.message || error.code || String(error)}`
    };
  }

  if (data.statusCode < 200 || data.statusCode >= 300) {
    return {
      ok: false,
      reason: data.body?.error?.message || `OpenAI request failed with ${data.statusCode}.`,
      status: data.statusCode,
      raw: data.body
    };
  }

  return {
    ok: true,
    text: extractText(data.body),
    raw: data.body,
    model: config.model
  };
}

function requestJson({ apiKey, body }) {
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: RESPONSES_HOST,
      path: RESPONSES_PATH,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(payload),
        authorization: `Bearer ${apiKey}`,
        connection: "close"
      },
      timeout: 60000
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        text += chunk;
      });
      res.on("end", () => {
        try {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: text ? JSON.parse(text) : {}
          });
        } catch {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: { error: { message: text || "OpenAI returned an empty non-JSON response." } }
          });
        }
      });
    });

    req.on("timeout", () => {
      req.destroy(new Error("OpenAI request timed out."));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function extractText(data) {
  if (typeof data.output_text === "string") return data.output_text;
  const chunks = [];
  for (const item of data.output ?? []) {
    for (const content of item.content ?? []) {
      if (content.type === "output_text" && content.text) chunks.push(content.text);
      if (content.type === "text" && content.text) chunks.push(content.text);
    }
  }
  return chunks.join("\n").trim();
}
