import { NextResponse } from 'next/server';
import cheerio from 'cheerio';

const GOOGLE_KEY = process.env.GOOGLE_API_KEY;
const GOOGLE_CSE = process.env.GOOGLE_CSE_ID;
const OPENAI_KEY = process.env.OPENAI_API_KEY;

// Simple in-memory caches and rate limiter (suitable for single-instance dev / small deploys)
const CACHE = new Map(); // key -> { expires: timestamp, data }
const CACHE_TTL = 1000 * 60 * 60; // 1 hour
const RATE_MAP = new Map(); // ip -> { count, windowStart }
const RATE_LIMIT_WINDOW = 60 * 1000; // 60s
const RATE_LIMIT_MAX = 12; // max requests per window

function now() { return Date.now(); }

function tryParseJson(text) {
  // Try to parse raw JSON or JSON fenced in markdown
  try {
    return JSON.parse(text);
  } catch (e) {
    const m = text.match(/```json\s*([\s\S]*?)```/i);
    if (m) {
      try { return JSON.parse(m[1]); } catch (e2) { /* fallthrough */ }
    }
    // Attempt to find a JSON object/array in text
    const m2 = text.match(/(\[\s*\{[\s\S]*\}\s*\])/m);
    if (m2) {
      try { return JSON.parse(m2[1]); } catch (e3) { /* fallthrough */ }
    }
  }
  return null;
}

function getClientIp(req) {
  const xfwd = req.headers.get('x-forwarded-for');
  if (xfwd) return xfwd.split(',')[0].trim();
  const xr = req.headers.get('x-real-ip');
  if (xr) return xr;
  return '127.0.0.1';
}

function checkRateLimit(ip) {
  const rec = RATE_MAP.get(ip) || { count: 0, windowStart: now() };
  if (now() - rec.windowStart > RATE_LIMIT_WINDOW) {
    rec.count = 0;
    rec.windowStart = now();
  }
  rec.count += 1;
  RATE_MAP.set(ip, rec);
  return rec.count <= RATE_LIMIT_MAX;
}

async function fetchPageText(url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'SkillHub-QuizBot/1.0 (+https://example.com)' } });
    clearTimeout(timeout);
    if (!res.ok) return '';
    const html = await res.text();
    const $ = cheerio.load(html);
    // Remove scripts/styles
    $('script, style, noscript').remove();

    // Try common content selectors
    const selectors = ['article', 'main', '#main', '.article', '.post', '.content', '#content', 'body'];
    for (const sel of selectors) {
      const el = $(sel).first();
      if (el && el.text()) {
        const txt = el.text().replace(/\s+/g, ' ').trim();
        if (txt.length > 200) return txt.slice(0, 2000);
      }
    }
    // Fallback to body text
    const fallback = $('body').text().replace(/\s+/g, ' ').trim();
    return fallback.slice(0, 2000);
  } catch (e) {
    return '';
  }
}

export async function POST(req) {
  if (!GOOGLE_KEY || !GOOGLE_CSE || !OPENAI_KEY) {
    return NextResponse.json({
      error: 'Missing required server env vars. Set GOOGLE_API_KEY, GOOGLE_CSE_ID and OPENAI_API_KEY on the server.'
    }, { status: 500 });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const topic = (body.topic || '').trim();
  const numQuestions = Math.min(Math.max(parseInt(body.numQuestions || 5, 10) || 5, 1), 10);

  if (!topic || topic.length < 3 || topic.length > 200) {
    return NextResponse.json({ error: 'Invalid topic' }, { status: 400 });
  }

  const cacheKey = `quiz:${topic.toLowerCase()}:${numQuestions}`;
  const cached = CACHE.get(cacheKey);
  if (cached && cached.expires > now()) {
    return NextResponse.json({ topic, fromCache: true, ...cached.data });
  }

  // Query Google Custom Search for short context snippets
  const q = encodeURIComponent(topic);
  const gsUrl = `https://www.googleapis.com/customsearch/v1?key=${GOOGLE_KEY}&cx=${GOOGLE_CSE}&q=${q}&num=4`;

  const gsRes = await fetch(gsUrl);
  if (!gsRes.ok) {
    const txt = await gsRes.text().catch(() => '')
    return NextResponse.json({ error: 'Google search failed', details: txt }, { status: 502 });
  }
  const gsJson = await gsRes.json();
  const items = gsJson.items || [];
  const snippets = items.map(i => ({ title: i.title, snippet: i.snippet, link: i.link }));

  // Enrich context by fetching top pages (limit to 2) and extracting text
  const pageTexts = [];
  for (let i = 0; i < Math.min(items.length, 2); i++) {
    const link = items[i].link;
    const txt = await fetchPageText(link);
    if (txt && txt.length > 200) pageTexts.push({ link, text: txt });
  }

  const contextParts = [
    snippets.map(s => `${s.title}\n${s.snippet}\n${s.link}`).join('\n\n')
  ];
  if (pageTexts.length) {
    contextParts.push(pageTexts.map(p => `Source: ${p.link}\n${p.text.slice(0, 1500)}`).join('\n\n'));
  }
  const context = contextParts.join('\n\n');

  const systemPrompt = `You are an assistant that creates high-quality multiple-choice quizzes (4 options each). Use the provided context and cite sources where possible. Reply with strict JSON only: an array of objects with fields: question (string), options (array of 4 strings), correctIndex (0-3), explanation (string, short), sources (array of URLs).`;
  const userPrompt = `Topic: ${topic}\nContext:\n${context}\n\nPlease generate ${numQuestions} multiple-choice questions. Ensure there is exactly one correct answer per question. Keep explanations concise (1-2 sentences).`;

  const openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENAI_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 1200,
      temperature: 0.12,
    }),
  });

  if (!openaiRes.ok) {
    const txt = await openaiRes.text().catch(() => '');
    return NextResponse.json({ error: 'OpenAI API error', details: txt }, { status: 502 });
  }

  const openaiJson = await openaiRes.json();
  const reply = openaiJson.choices?.[0]?.message?.content || '';

  // Try to parse JSON from the assistant's reply
  let questions = tryParseJson(reply);
  if (!questions) {
    // As a fallback, ask OpenAI again to send strict JSON only
    const retryRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt + '\n\nIMPORTANT: Respond with JSON only, no explanatory text.' },
        ],
        max_tokens: 1200,
        temperature: 0.0,
      }),
    });
    if (retryRes.ok) {
      const rjson = await retryRes.json();
      const rreply = rjson.choices?.[0]?.message?.content || '';
      questions = tryParseJson(rreply);
    }
  }

  if (!questions || !Array.isArray(questions)) {
    return NextResponse.json({ error: 'Failed to parse quiz from model', raw: reply }, { status: 500 });
  }

  // Lightweight validation of the returned structure
  const validated = questions.slice(0, numQuestions).map((q, idx) => {
    return {
      question: String(q.question || `Question ${idx+1}`),
      options: Array.isArray(q.options) ? q.options.slice(0,4).map(String) : [],
      correctIndex: typeof q.correctIndex === 'number' ? Math.max(0, Math.min(3, q.correctIndex)) : 0,
      explanation: String(q.explanation || ''),
      sources: Array.isArray(q.sources) ? q.sources.map(String) : (q.source ? [String(q.source)] : []),
    };
  });

  const resp = { topic, sourceSnippets: snippets, pageTexts, questions: validated };
  CACHE.set(cacheKey, { expires: now() + CACHE_TTL, data: resp });

  return NextResponse.json(resp);
}
