export async function callGeminiServerless(
  prompt: string,
  options: { systemInstruction?: string; jsonMode?: boolean } = {}
): Promise<{ text: string; tokenCount: number | null }> {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  const model = (process.env.GEMINI_MODEL || "gemini-flash-latest").trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  };
  if (options.systemInstruction) {
    body.systemInstruction = { parts: [{ text: options.systemInstruction }] };
  }
  if (options.jsonMode) {
    body.generationConfig = { responseMimeType: "application/json" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: controller.signal,
  });
  clearTimeout(timer);

  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Gemini API HTTP ${res.status}: ${errTxt.slice(0, 200)}`);
  }

  const data = (await res.json()) as any;
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }
  const totalTokens = data?.usageMetadata?.totalTokenCount;
  return {
    text,
    tokenCount: typeof totalTokens === "number" ? totalTokens : null,
  };
}
