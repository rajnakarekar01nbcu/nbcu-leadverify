export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed. Use POST." });
  }

  const serperKey = process.env.SERPER_API_KEY || "";
  const tiingoKey = process.env.TIINGO_API_KEY || "";

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Invalid JSON body." });
    }
  }

  const company = String(body?.company || "").trim();
  const role = String(body?.role || "CEO").trim();
  const name = String(body?.name || "").trim();

  if (!company) {
    return res.status(400).json({ ok: false, error: "company is required." });
  }

  const result = {
    ok: true,
    company,
    role,
    name,
    exchange: { isPublic: false, label: "Private", exchange: "", ticker: "", note: "Private" },
    search: { provider: "none", incumbent: "", snippet: "", sourceUrl: "" },
    verdict: "CHECK MANUAL",
    serverKeysConfigured: Boolean(serperKey || tiingoKey)
  };

  if (tiingoKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const url = `https://api.tiingo.com/tiingo/utilities/search?query=${encodeURIComponent(company)}&token=${encodeURIComponent(tiingoKey)}`;
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data) && data.length > 0) {
          const best = data.find((d) => !d.assetType || String(d.assetType).toLowerCase() === "stock") || data[0];
          if (best?.ticker) {
            const exch = String(best.exchangeCode || "LISTED").toUpperCase();
            result.exchange = {
              isPublic: true,
              label: `${exch}: ${best.ticker}`,
              exchange: exch,
              ticker: best.ticker,
              note: `${exch}: ${best.ticker}${best.name ? ` (${best.name})` : ""}`
            };
          }
        }
      }
    } catch {}
  }

  if (serperKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const q = `current ${role} of ${company}`;
      const resp = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": serperKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ q, num: 3 }),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (resp.ok) {
        const data = await resp.json();
        const top = data?.organic?.[0];
        if (top) {
          result.search = {
            provider: "serper",
            incumbent: top.title || "",
            snippet: top.snippet || "",
            sourceUrl: top.link || ""
          };
        }
      }
    } catch {}
  }

  const hay = `${result.search.incumbent} ${result.search.snippet}`.toLowerCase();
  if (name && hay.includes(name.toLowerCase())) {
    result.verdict = "VERIFIED LEAD";
  } else if (result.search.incumbent) {
    result.verdict = "CHECK MANUAL";
  } else if (!serperKey && !tiingoKey) {
    result.verdict = "NO SERVER KEYS";
  }

  return res.status(200).json(result);
}
