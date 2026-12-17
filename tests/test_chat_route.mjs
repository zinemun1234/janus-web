import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const routePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../app/api/chat/route.js");
const { GET, POST } = await import(
  `data:text/javascript;base64,${Buffer.from(fs.readFileSync(routePath, "utf8")).toString("base64")}`
);

function sseResponse(lines) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const ln of lines) {
        controller.enqueue(encoder.encode(ln + "\n"));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

test("GET /api/chat lists all 4 cloud providers", async () => {
  const res = await GET();
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(Object.keys(data.providers).sort(), ["gemini", "groq", "openai", "openrouter"]);
});

test("POST /api/chat returns 503 when key is missing", async () => {
  const req = new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "groq", messages: [{ role: "user", content: "안녕" }] }),
  });
  const res = await POST(req);
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.match(data.error, /Groq/);
});

test("POST /api/chat streams Gemini SSE -> NDJSON with systemPrompt", async () => {
  const origFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = null;
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(init.body);
    return sseResponse([
      'data: {"candidates":[{"content":{"parts":[{"text":"안녕"}]}}]}',
      'data: {"candidates":[{"content":{"parts":[{"text":"하세요!"}]}}]}',
    ]);
  };
  try {
    const req = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": "test-gem-key" },
      body: JSON.stringify({
        provider: "gemini",
        systemPrompt: "짧게 답해줘",
        messages: [{ role: "user", content: "인사해줘" }],
      }),
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    assert.match(capturedUrl, /generativelanguage\.googleapis\.com/);
    assert.match(capturedUrl, /key=test-gem-key/);
    assert.equal(capturedBody.systemInstruction.parts[0].text, "짧게 답해줘");

    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines[0].t, "안녕");
    assert.equal(lines[1].t, "안녕하세요!");
    assert.equal(lines[2].end, true);
    assert.equal(lines[2].t, "안녕하세요!");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("POST /api/chat streams OpenAI-compatible (Groq) SSE -> NDJSON", async () => {
  const origFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedAuth = "";
  let capturedBody = null;
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedAuth = init.headers.Authorization;
    capturedBody = JSON.parse(init.body);
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"반갑"}}]}',
      'data: {"choices":[{"delta":{"content":"습니다!"}}]}',
      "data: [DONE]",
    ]);
  };
  try {
    const req = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": "test-groq-key" },
      body: JSON.stringify({
        provider: "groq",
        systemPrompt: "친절하게",
        messages: [{ role: "user", content: "안녕" }],
      }),
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    assert.equal(capturedUrl, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(capturedAuth, "Bearer test-groq-key");
    assert.equal(capturedBody.messages[0].role, "system");
    assert.equal(capturedBody.messages[0].content, "친절하게");

    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines[0].t, "반갑");
    assert.equal(lines[1].t, "반갑습니다!");
    assert.equal(lines[2].end, true);
    assert.equal(lines[2].t, "반갑습니다!");
  } finally {
    globalThis.fetch = origFetch;
  }
});
