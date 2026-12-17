const PROVIDERS = {
  gemini: {
    label: "Gemini",
    envKey: () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "",
    defaultModel: () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  },
  groq: {
    label: "Groq",
    envKey: () => process.env.GROQ_API_KEY || "",
    defaultModel: () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
  },
  openai: {
    label: "OpenAI",
    envKey: () => process.env.OPENAI_API_KEY || "",
    defaultModel: () => process.env.OPENAI_MODEL || "gpt-4o-mini",
    endpoint: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1/chat/completions",
  },
  openrouter: {
    label: "OpenRouter",
    envKey: () => process.env.OPENROUTER_API_KEY || "",
    defaultModel: () => process.env.OPENROUTER_MODEL || "google/gemini-2.0-flash-exp:free",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
  },
};

export async function GET() {
  const providers = {};
  for (const [id, cfg] of Object.entries(PROVIDERS)) {
    providers[id] = {
      label: cfg.label,
      configured: Boolean(cfg.envKey()),
      model: cfg.defaultModel(),
    };
  }
  return Response.json({
    configured: providers.gemini.configured,
    provider: "gemini",
    model: providers.gemini.model,
    providers,
  });
}

function buildNdjsonStream(upstream, extractDelta, model, signal) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream({
    async start(controller) {
      const reader = upstream.body.getReader();
      let buf = "";
      let acc = "";
      try {
        for (;;) {
          if (signal?.aborted) break;
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload);
              const chunk = extractDelta(json);
              if (chunk) {
                acc += chunk;
                controller.enqueue(encoder.encode(JSON.stringify({ t: acc, done: false }) + "\n"));
              }
            } catch {}
          }
        }
        controller.enqueue(encoder.encode(JSON.stringify({ end: true, t: acc, model }) + "\n"));
        controller.close();
      } catch (err) {
        if (err?.name !== "AbortError") {
          controller.enqueue(
            encoder.encode(JSON.stringify({ error: String(err?.message || err).slice(0, 200) }) + "\n")
          );
        }
        controller.close();
      }
    },
  });
}

const STREAM_HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
};

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "잘못된 JSON 요청입니다." }, { status: 400 });
  }

  const providerId = typeof body?.provider === "string" && PROVIDERS[body.provider] ? body.provider : "gemini";
  const cfg = PROVIDERS[providerId];
  const headerKey = (request.headers.get("x-api-key") || "").trim();
  const apiKey = headerKey || cfg.envKey();

  if (!apiKey) {
    return Response.json(
      {
        error: `${cfg.label} API 키가 설정되지 않았습니다. .env.local에 키를 넣거나 상단 설정 팝오버에 임시 키를 입력해 바로 테스트하세요.`,
      },
      { status: 503 }
    );
  }

  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const cleanMessages = messages
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .slice(-16)
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));

  if (cleanMessages.length === 0) {
    return Response.json({ error: "유효한 메시지가 없습니다." }, { status: 400 });
  }

  const temp = Math.max(0.1, Math.min(2.0, Number(body?.temp ?? 0.9)));
  const maxTokens = Math.max(64, Math.min(4096, Number(body?.maxTokens ?? 1024)));
  const model = typeof body?.model === "string" && body.model.trim() ? body.model.trim() : cfg.defaultModel();
  const systemPrompt = typeof body?.systemPrompt === "string" ? body.systemPrompt.trim().slice(0, 2000) : "";

  let upstream;
  try {
    if (providerId === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
      upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
          contents: cleanMessages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
        }),
        signal: request.signal,
      });
    } else {
      const oaMessages = [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        ...cleanMessages,
      ];
      upstream = await fetch(cfg.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: oaMessages,
          temperature: temp,
          max_tokens: maxTokens,
          stream: true,
        }),
        signal: request.signal,
      });
    }
  } catch (err) {
    return Response.json(
      { error: `${cfg.label} 연결 실패: ${String(err?.message || err).slice(0, 200)}` },
      { status: 502 }
    );
  }

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "");
    let msg = `${cfg.label} HTTP ${upstream.status}`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed?.error?.message || parsed?.message || msg;
    } catch {}
    return Response.json({ error: msg.slice(0, 300) }, { status: upstream.status || 502 });
  }

  const extractDelta =
    providerId === "gemini"
      ? (json) => (json?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("")
      : (json) => json?.choices?.[0]?.delta?.content || "";

  return new Response(buildNdjsonStream(upstream, extractDelta, model, request.signal), {
    headers: STREAM_HEADERS,
  });
}
