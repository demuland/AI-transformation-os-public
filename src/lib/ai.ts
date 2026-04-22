type JsonSchemaFormat = {
  type: "json_schema";
  name: string;
  strict: boolean;
  schema: any;
};

export async function callOpenAIJson<T>(args: {
  system: string;
  user: string;
  schemaName: string;
  schema: any;
  model?: string;
}): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY");

  const model = args.model ?? "gpt-4o-mini";
  const body = {
    model,
    input: [
      { role: "system", content: args.system },
      { role: "user", content: args.user },
    ],
    text: {
      format: {
        type: "json_schema",
        name: args.schemaName,
        strict: true,
        schema: args.schema,
      } as JsonSchemaFormat,
    },
  };

  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    throw new Error(`OpenAI error ${r.status}: ${txt}`);
  }

  const data: any = await r.json();

  // Responses API can return parsed output depending on SDK,
  // but with raw fetch we pull the text content and JSON.parse it.
  const outText =
    data?.output?.[0]?.content?.find((c: any) => c?.type === "output_text")?.text ??
    data?.output_text ??
    null;

  if (!outText || typeof outText !== "string") {
    throw new Error("No output_text found in OpenAI response");
  }

  return JSON.parse(outText) as T;
}
