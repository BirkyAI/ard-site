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

  // ---- SPAM BLOCKLIST (return 200 WITHOUT alerting or writing) ----
  // Website lead-form spam: same throwaway address / scam "claim" link across
  // fake submissions. Drop silently so the spammer gets no signal.
  const SPAM_EMAIL_DOMAINS = [
    'example.com', 'exampletest.com', 'test.com', 'testsite.com', 'testing.com',
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.co.uk',
    'tempmail.com', 'temp-mail.org', '10minutemail.com', 'yopmail.com',
    'throwawaymail.com', 'dispostable.com', 'mytemp.email', 'fakemail.net',
    '24mail.top', 'getnada.com', 'inboxbear.com', 'spam4.me', 'trashmail.com',
  ];
  const SPAM_EMAILS = ['elmercornett15@gmail.com', 'laura@tourism-times.com'];
  const SPAM_URL_DOMAINS = [
    'example.com', 'exampletest.com', 'tourism-times.com', 'tourist.com',
    'claim', 'claimit', 'joinnow', 'opendrop', 'freelisting', 'free-publication',
  ];
  const SPAM_PHONES = ['16536158050', '17590044760'];
  // Link-in-message: real buyers do not paste URLs into a lead form. If the
  // message carries any link or web address (http, www., or a bare dot-domain
  // with a known TLD), treat it as spam. A short allowlist lets through only
  // domains Luna has explicitly approved if ever needed.
  const LINK_ALLOW = [];
  function hasLink(s) {
    const t = String(s || '');
    // Actual URL shapes only: an http(s) scheme, a www. prefix, or a hostname
    // immediately followed by a path (/...). A bare dot-TLD alone (e.g. the
    // end of an email address like "maria@hermail.com") has no scheme, no
    // www., and no path, so it is NOT treated as a link and the lead passes.
    if (/https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|io|info|biz|mx|es)(?:\.gt)?\//i.test(t)) {
      return !LINK_ALLOW.some((d) => t.includes(d));
    }
    return false;
  }
  // Directory / catalogue / free-publication solicitation pitch: "add your
  // business to our catalogue, it is free, no commission". A real buyer never
  // cold-pitches a listing.
  function isDirectoryPitch(s) {
    const m = String(s || '').toLowerCase();
    return /(add|list|feature).{0,25}(catalogue|directory|publication|platform).{0,40}(free|no commission)/i.test(m)
      || /free.{0,20}(listing|publication|catalogue|directory)/i.test(m);
  }
  function isSpam(b) {
    try {
      const email = String(b.email || '').toLowerCase().trim();
      const msg = String(b.message || '').toLowerCase();
      const phone = String(b.phone || '').replace(/\D/g, '');
      const domain = email.split('@')[1] || '';
      // combine all free-text fields for link / pitch detection (a spammer can
      // drop the link in name or interest, not just the message box)
      const allText = [b.name, b.message, b.interest, b.connection, b.area].join(' ').toLowerCase();
      if (SPAM_EMAILS.includes(email)) return true;
      if (SPAM_PHONES.includes(phone)) return true;
      if (SPAM_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d))) return true;
      if (SPAM_URL_DOMAINS.some((d) => allText.includes(d))) return true;
      if (hasLink(allText)) return true;
      if (isDirectoryPitch(msg)) return true;
    } catch (e) { /* never let a check crash the intake */ }
    return false;
  }
  if (isSpam(body)) {
    console.log('[lead] spam blocked:', body.name, body.email);
    res.status(200).json({ ok: true, spam: true });
    return;
  }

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
