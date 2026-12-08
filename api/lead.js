// Vercel serverless function: ARD lead form -> Telegram (@ard_realtor_bot) + Notion JERNEY CRM
// Env: LEAD_BOT_TOKEN, LEAD_CHAT_ID, NOTION_TOKEN, NOTION_LEAD_DB (set via `vercel env add`).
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

  const f = (v) => (v === undefined || v === null || v === '' ? '-' : String(v));
  const name = f(body.name);
  const email = f(body.email);
  const phone = f(body.phone);
  const interest = f(body.interest);
  const timeline = f(body.timeline);
  const connection = f(body.connection);
  const budget = f(body.budget);
  const propType = f(body.propType);
  const area = f(body.area);
  const message = f(body.message);

  // ---- 1. Telegram alert (primary) ----
  const token = process.env.LEAD_BOT_TOKEN;
  const chatId = process.env.LEAD_CHAT_ID;
  let telegramOk = false;
  if (token && chatId) {
    const text = [
      'NEW ARD LEAD',
      `Name: ${name}`,
      `Email: ${email}`,
      `Phone: ${phone}`,
      `Interest: ${interest}`,
      `Timeline: ${timeline}`,
      `Connection: ${connection}`,
      `Budget: ${budget}`,
      `Property type: ${propType}`,
      `Area: ${area}`,
      '',
      `Message: ${message}`,
    ].join('\n');
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      const j = await r.json();
      telegramOk = !!j.ok;
    } catch {
      telegramOk = false;
    }
  }

  // ---- 2. Notion JERNEY CRM record (secondary, best-effort) ----
  let notionOk = false;
  const notionToken = process.env.NOTION_TOKEN;
  const notionDb = process.env.NOTION_LEAD_DB;
  if (notionToken && notionDb) {
    const leadType = /rent/i.test(interest) ? 'Renter'
      : /invest/i.test(interest) ? 'Investor'
      : /buy|relocat/i.test(interest) ? 'Buyer'
      : 'Other';
    const priority = /within 3 months/i.test(timeline) ? 'Hot'
      : /3 to 6 months|6 to 12 months/i.test(timeline) ? 'Warm'
      : 'Cold';
    const today = new Date().toISOString().slice(0, 10);
    const statusLine = `${today}: New website lead. Timeline: ${timeline} | Connection: ${connection} | Budget: ${budget} | Property type: ${propType} | Area: ${area}`;

    const properties = {
      'Lead Name': { title: [{ text: { content: name } }] },
      'Lead Source': { select: { name: 'Website' } },
      'Lead Type': { select: { name: leadType } },
      'Lead Stage': { multi_select: [{ name: 'New Lead' }] },
      'Status': { multi_select: [{ name: 'New Lead' }] },
      'Priority?': { select: { name: priority } },
      'Status Updates': { rich_text: [{ text: { content: statusLine } }] },
    };
    if (email !== '-') properties['Email'] = { email };
    if (phone !== '-') properties['Contact Info (Phone)'] = { phone_number: phone };
    if (message !== '-') properties['Notes'] = { rich_text: [{ text: { content: message } }] };

    try {
      const r = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${notionToken}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ parent: { database_id: notionDb }, properties }),
      });
      notionOk = r.status === 200;
    } catch {
      notionOk = false;
    }
  }

  if (!telegramOk) {
    res.status(502).json({ ok: false, error: 'Telegram unreachable' });
    return;
  }
  res.status(200).json({ ok: true, notion: notionOk });
}
