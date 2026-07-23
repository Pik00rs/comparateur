// api/claude.js
// Serverless function Vercel : garde la cle API cote serveur.
// Le frontend n'appelle QUE cette route, jamais Anthropic directement.

const MODEL = "claude-sonnet-4-6";

// ---- Rate limiting en memoire (par instance) ----
// Suffisant pour un usage modeste. Pour du volume, remplacer par
// Vercel KV / Upstash Redis (voir README).
const buckets = new Map();
const DAY = 24 * 60 * 60 * 1000;

const LIMIT_PER_IP_PER_DAY = parseInt(process.env.LIMIT_PER_IP_PER_DAY || "40", 10);
const LIMIT_GLOBAL_PER_DAY = parseInt(process.env.LIMIT_GLOBAL_PER_DAY || "2000", 10);

let globalCount = 0;
let globalReset = Date.now() + DAY;

function getIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length) return fwd.split(",")[0].trim();
  return req.headers["x-real-ip"] || "unknown";
}

function checkLimits(ip) {
  const now = Date.now();

  if (now > globalReset) {
    globalCount = 0;
    globalReset = now + DAY;
  }
  if (globalCount >= LIMIT_GLOBAL_PER_DAY) {
    return { ok: false, reason: "Le quota global du service est atteint pour aujourd'hui. Reviens demain." };
  }

  let b = buckets.get(ip);
  if (!b || now > b.reset) {
    b = { count: 0, reset: now + DAY };
    buckets.set(ip, b);
  }
  if (b.count >= LIMIT_PER_IP_PER_DAY) {
    return { ok: false, reason: "Tu as atteint la limite de recherches pour aujourd'hui. Reviens demain." };
  }

  b.count++;
  globalCount++;

  // nettoyage occasionnel pour ne pas faire grossir la Map indefiniment
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (now > v.reset) buckets.delete(k);
    }
  }

  return { ok: true, remaining: LIMIT_PER_IP_PER_DAY - b.count };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Methode non autorisee" });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Cle API non configuree sur le serveur" });
  }

  const ip = getIp(req);
  const limit = checkLimits(ip);
  if (!limit.ok) {
    return res.status(429).json({ error: limit.reason });
  }

  try {
    const body = req.body || {};
    const prompt = typeof body.prompt === "string" ? body.prompt : "";
    const useSearch = body.useSearch === true;

    if (!prompt || prompt.length > 8000) {
      return res.status(400).json({ error: "Requete invalide" });
    }

    const payload = {
      model: MODEL,
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    };
    if (useSearch) {
      payload.tools = [{ type: "web_search_20250305", name: "web_search" }];
    }

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
    });

    if (!r.ok) {
      const txt = await r.text();
      console.error("Erreur Anthropic:", r.status, txt.slice(0, 300));
      return res.status(502).json({ error: "Le service de recherche est momentanement indisponible." });
    }

    const data = await r.json();
    const text = Array.isArray(data.content)
      ? data.content.filter((b) => b.type === "text").map((b) => b.text).join("\n")
      : "";

    return res.status(200).json({ text: text, remaining: limit.remaining });
  } catch (e) {
    console.error("Erreur handler:", e);
    return res.status(500).json({ error: "Erreur interne" });
  }
}
