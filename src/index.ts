/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Bind resources to your worker in `wrangler.jsonc`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);

    // Serve the dashboard (static file) at /
    if (url.pathname === "/" && request.method === "GET") {
      // If your template uses Assets, this will work:
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call
      return env.ASSETS.fetch(request);
    }

    // Existing demo routes
    if (url.pathname === "/message") return new Response("Hello, World!");
    if (url.pathname === "/random") return new Response(crypto.randomUUID());

    // Helpers
    const json = (data: unknown, init: ResponseInit = {}) =>
      new Response(JSON.stringify(data), {
        ...init,
        headers: { "content-type": "application/json", ...(init.headers || {}) },
      });

    const readJson = async () => {
      const text = await request.text();
      return text ? JSON.parse(text) : {};
    };

    // 1) Ingest feedback
    if (url.pathname === "/api/ingest" && request.method === "POST") {
      const body = await readJson();
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();

      const source = body.source ?? "mock";
      const title = body.title ?? null;
      const text = body.body ?? "";
      const author = body.author ?? null;
      const link = body.url ?? null;

      await env.DB.prepare(
        `INSERT INTO feedback (id, source, created_at, title, body, author, url, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new')`
      )
        .bind(id, source, createdAt, title, text, author, link)
        .run();

      return json({ ok: true, id });
    }

    // 2) Analyze now (Queue replacement)
    if (url.pathname === "/api/analyze" && request.method === "POST") {
      const n = Number(url.searchParams.get("n") ?? "10");

      const { results } = await env.DB.prepare(
        `SELECT id, source, title, body
         FROM feedback
         WHERE status = 'new'
         ORDER BY created_at DESC
         LIMIT ?`
      )
        .bind(n)
        .all();

      let analyzed = 0;

      for (const row of results as any[]) {
        const prompt = `
Return JSON ONLY with keys:
summary (1-2 sentences),
sentiment ("positive"|"neutral"|"negative"),
urgency (1-5),
themes (array of 1-5 short strings).

Feedback:
Source: ${row.source}
Title: ${row.title ?? ""}
Body: ${row.body}
`;

        const aiRes = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
          messages: [
            { role: "system", content: "Output valid JSON only." },
            { role: "user", content: prompt },
          ],
        });

        const textOut =
          typeof aiRes === "string"
            ? aiRes
            : (aiRes.response ?? JSON.stringify(aiRes));

        let parsed: any;
        try {
          parsed = JSON.parse(textOut);
        } catch {
          const start = textOut.indexOf("{");
          const end = textOut.lastIndexOf("}");
          parsed = JSON.parse(textOut.slice(start, end + 1));
        }

        await env.DB.prepare(
          `INSERT INTO analysis (feedback_id, sentiment, urgency, themes, summary, analyzed_at, model)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(feedback_id) DO UPDATE SET
             sentiment=excluded.sentiment,
             urgency=excluded.urgency,
             themes=excluded.themes,
             summary=excluded.summary,
             analyzed_at=excluded.analyzed_at,
             model=excluded.model`
        )
          .bind(
            row.id,
            parsed.sentiment ?? null,
            parsed.urgency ?? null,
            JSON.stringify(parsed.themes ?? []),
            parsed.summary ?? null,
            new Date().toISOString(),
            "@cf/meta/llama-3.1-8b-instruct"
          )
          .run();

        await env.DB.prepare(`UPDATE feedback SET status='done' WHERE id=?`)
          .bind(row.id)
          .run();

        analyzed++;
      }

      return json({ ok: true, analyzed });
    }

    // 3) List feedback + analysis
    if (url.pathname === "/api/feedback" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT f.id, f.source, f.created_at, f.title, f.body, f.status,
                a.sentiment, a.urgency, a.themes, a.summary
         FROM feedback f
         LEFT JOIN analysis a ON a.feedback_id = f.id
         ORDER BY f.created_at DESC
         LIMIT 50`
      ).all();

      return json({ ok: true, results });
    }

    return new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;