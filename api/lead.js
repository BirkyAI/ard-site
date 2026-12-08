// Vercel serverless function: ARD lead form -> Telegram (@ard_realtor_bot)
// Reads LEAD_BOT_TOKEN + LEAD_CHAT_ID from Vercel env (set via `vercel env add`).
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch {
    res.status(400).json({ ok: false, error: 'Bad JSON' });
    return;
  }

  const token = process.env.LEAD_BOT_TOKEN;
  const chatId = process.env.LEAD_CHAT_ID;
  if (!token || !chatId) {
    res.status(500).json({ ok: false, error: 'Not configured' });
    return;
  }

  const f = (v) => (v === undefined || v === null || v === '' ? '-' : String(v));
  const text = [
    'NEW ARD LEAD',
    `Name: ${f(body.name)}`,
    `Email: ${f(body.email)}`,
    `Phone: ${f(body.phone)}`,
    `Interest: ${f(body.interest)}`,
    `Timeline: ${f(body.timeline)}`,
    `Connection: ${f(body.connection)}`,
    `Budget: ${f(body.budget)}`,
    `Property type: ${f(body.propType)}`,
    `Area: ${f(body.area)}`,
    '',
    `Message: ${f(body.message)}`,
  ].join('\n');

  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const j = await r.json();
    if (!j.ok) {
      res.status(502).json({ ok: false, error: 'Telegram error' });
      return;
    }
    res.status(200).json({ ok: true });
  } catch {
    res.status(502).json({ ok: false, error: 'Telegram unreachable' });
  }
}
