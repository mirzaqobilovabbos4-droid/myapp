// Node.js 18+ kerak. Hech qanday npm paket kerak emas.
// Ishga tushirish:  BOT_TOKEN=... APP_URL=https://sizning-domen.uz ANTHROPIC_API_KEY=... node server.js
// config.env faylidan sozlamalarni o'qiydi (BOT_TOKEN, APP_URL, ANTHROPIC_API_KEY)
try { for (const l of fs0().readFileSync(require('path').join(__dirname, 'config.env'), 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m && m[2] && !l.trim().startsWith('#') && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch {}
function fs0() { return require('fs'); }
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const BOT = process.env.BOT_TOKEN, AI_KEY = process.env.ANTHROPIC_API_KEY;
let APP_URL = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN : '');
const ADMIN = { u: (process.env.ADMIN_USER || 'mirzaqobilov').toLowerCase(), p: process.env.ADMIN_PASS || 'abbos2011' };
const DB = path.join(process.env.DATA_DIR || __dirname, 'data.json');
let db = { users: {}, log: [], tx: 0 };
try { db = JSON.parse(fs.readFileSync(DB)); } catch {}
const save = () => fs.writeFile(DB, JSON.stringify(db), () => {});
const tokens = new Set(), start = Date.now();

const body = req => new Promise(r => { let s = ''; req.on('data', c => s += c); req.on('end', () => { try { r(JSON.parse(s)); } catch { r({}); } }); });
const send = (res, o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
  }
  if (url === '/api/session') {           // kirdi / chiqdi
    const b = await body(req), id = String(b.id || 0), now = Date.now();
    if (b.a === 'in') {
      const u = db.users[id] || (db.users[id] = { id, name: b.name || 'Guest', visits: 0, since: now });
      u.name = b.name || u.name; u.visits++; if (b.plat) u.plat = b.plat;
      db.log.unshift({ id, name: u.name, in: now, out: null });
      db.log = db.log.slice(0, 500);
    } else {
      const l = db.log.find(x => x.id === id && !x.out); if (l) l.out = now;
    }
    save(); return send(res, { ok: 1, maint: !!db.maint, banned: !!(db.users[id] && db.users[id].banned) });
  }
  if (url === '/api/tx') { db.tx++; save(); return send(res, { ok: 1 }); }
  if (url === '/api/login') {
    const b = await body(req);
    if (String(b.u || '').trim().toLowerCase() === ADMIN.u && String(b.p || '').trim() === ADMIN.p) { const t = crypto.randomBytes(24).toString('hex'); tokens.add(t); return send(res, { token: t }); }
    return send(res, { error: 1 }, 401);
  }
  if (url === '/api/admin') {
    if (!tokens.has(req.headers.authorization)) return send(res, { err: 1 }, 401);
    const day = new Date().toDateString();
    const today = new Set(db.log.filter(l => new Date(l.in).toDateString() === day).map(l => l.id)).size;
    const daily = Array(7).fill(0), hours = Array(24).fill(0), newDaily = Array(7).fill(0), plat = {};
    Object.values(db.users).forEach(u => { plat[u.plat || 'web'] = (plat[u.plat || 'web'] || 0) + 1; const d = Math.floor((Date.now() - (u.since || 0)) / 864e5); if (u.since && d < 7) newDaily[6 - d]++; });
    db.log.forEach(l => { const d = Math.floor((Date.now() - l.in) / 864e5); if (d < 7) daily[6 - d]++; hours[new Date(l.in).getHours()]++; });
    return send(res, {
      daily, hours, newDaily, plat, maint: !!db.maint, bc: (db.bc || []).slice(0, 20), today, txCount: db.tx, users: Object.values(db.users), log: db.log,
      online: db.log.filter(l => !l.out && Date.now() - l.in < 3600e3).length,
      health: { ok: true, up: Math.round((Date.now() - start) / 60000), mem: Math.round(process.memoryUsage().rss / 1048576), node: process.version, bot: !!BOT, ai: !!(AI_KEY || process.env.GEMINI_API_KEY) }
    });
  }
  if (url === '/api/chat') {
    const b = await body(req);
    const GEM = process.env.GEMINI_API_KEY;
    if (GEM) {                              // Google Gemini
      try {
        const sys = "Sen Moliya Nazorat ilovasining yordamchisisan. Foydalanuvchi tilida (o'zbek/rus/ingliz) javob ber. Har qanday savolga yordam ber. Foydalanuvchi so'rasa, uning operatsiyalarini tahlil qil: " + JSON.stringify(b.tx || []);
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + (process.env.GEMINI_MODEL || 'gemini-2.5-flash') + ':generateContent', {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': GEM },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] },
            contents: (b.messages || []).filter(m => m.content).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })) })
        });
        const d = await r.json();
        return send(res, { text: (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('') || JSON.stringify(d.error || d) });
      } catch (e) { return send(res, { text: 'Xatolik: ' + e.message }); }
    }
    if (!AI_KEY) return send(res, { text: 'AI kaliti sozlanmagan (GEMINI_API_KEY yoki ANTHROPIC_API_KEY).' });
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': AI_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6', max_tokens: 1000,
          system: "Sen Moliya Nazorat ilovasining yordamchisisan. Foydalanuvchi tilida (o'zbek/rus/ingliz) javob ber. Har qanday savolga yordam ber. Foydalanuvchi so'rasa, uning operatsiyalarini tahlil qil: " + JSON.stringify(b.tx || []),
          messages: (b.messages || []).filter(m => m.content)
        })
      });
      const d = await r.json();
      return send(res, { text: (d.content || []).map(c => c.text || '').join('') || JSON.stringify(d.error || d) });
    } catch (e) { return send(res, { text: 'Xatolik: ' + e.message }); }
  }
  if (url === '/api/rates') {            // CBU kurslari
    const q = new URL(req.url, 'http://x').searchParams, code = q.get('code');
    const C = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/';
    try {
      if (!code) return send(res, await (await fetch(C)).json());
      const n = Math.min(+q.get('days') || 14, 60), ds = [];
      for (let i = n - 1; i >= 0; i--) ds.push(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
      const vals = await Promise.all(ds.map(async d => { try { const a = await (await fetch(C + code.replace(/\W/g, '') + '/' + d + '/')).json(); return +a[0].Rate / (+a[0].Nominal || 1); } catch { return null; } }));
      return send(res, { vals: vals.filter(Boolean) });
    } catch { return send(res, { error: 1 }, 502); }
  }
  if (url === '/api/weather' || url === '/api/prayer') {   // butun dunyo shaharlari
    const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
    try {
      const g = (await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(q))).json()).results?.[0];
      if (!g) return send(res, { error: 1 });
      if (url === '/api/weather') {
        const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto`)).json();
        return send(res, { name: g.name, country: g.country, t: w.current.temperature_2m, h: w.current.relative_humidity_2m, w: w.current.wind_speed_10m, code: w.current.weather_code,
          days: w.daily.time.map((d, i) => ({ d, max: w.daily.temperature_2m_max[i], min: w.daily.temperature_2m_min[i], code: w.daily.weather_code[i] })) });
      }
      const p = await (await fetch(`https://api.aladhan.com/v1/timings?latitude=${g.latitude}&longitude=${g.longitude}&method=3&school=1`)).json();
      const t = {}; ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach(k => t[k] = p.data.timings[k].slice(0, 5));
      return send(res, { name: g.name + (g.country ? ', ' + g.country : ''), tz: p.data.meta.timezone, t });
    } catch { return send(res, { error: 1 }, 502); }
  }
  if (url === '/api/act') {                // admin amallari
    if (!tokens.has(req.headers.authorization)) return send(res, { err: 1 }, 401);
    const b = await body(req), u = db.users[String(b.id)];
    if (b.act === 'ban' && u) u.banned = true;
    else if (b.act === 'unban' && u) u.banned = false;
    else if (b.act === 'del') delete db.users[String(b.id)];
    else if (b.act === 'maint') db.maint = !db.maint;
    else if (b.act === 'clearlog') db.log = [];
    else if (b.act === 'msg' && u && BOT) await tg('sendMessage', { chat_id: u.id, text: String(b.text || '').slice(0, 4000) });
    save(); return send(res, { ok: 1, maint: !!db.maint });
  }
  if (url === '/api/broadcast') {         // admin: hammaga xabar
    if (!tokens.has(req.headers.authorization)) return send(res, { err: 1 }, 401);
    const b = await body(req); let sent = 0;
    for (const u of Object.values(db.users)) {
      if (!+u.id || !BOT) continue;
      const r = await tg('sendMessage', { chat_id: u.id, text: String(b.text || '').slice(0, 4000) });
      if (r.ok) sent++;
    }
    (db.bc = db.bc || []).unshift({ t: Date.now(), text: String(b.text || '').slice(0, 200), sent }); save();
    return send(res, { sent });
  }
  res.writeHead(404); res.end('Not found');
}).listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Server ishga tushdi'));

// ---- Telegram bot (long polling): /start -> "Ochish" tugmasi ----
async function tg(method, data) {
  const r = await fetch(`https://api.telegram.org/bot${BOT}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  return r.json();
}
// APP_URL yozilmagan bo'lsa, cloudflared orqali avtomatik HTTPS manzil oladi
function autoTunnel() {
  return new Promise(resolve => {
    let p;
    try { p = require('child_process').spawn('cloudflared', ['tunnel', '--url', 'http://localhost:' + (process.env.PORT || 3000)]); } catch { return resolve(null); }
    p.on('error', () => resolve(null));
    process.on('exit', () => { try { p.kill(); } catch {} });
    const look = d => { const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (m) { console.log('Avto HTTPS manzil:', m[0]); resolve(m[0]); } };
    p.stdout.on('data', look); p.stderr.on('data', look);
    setTimeout(() => resolve(null), 30000);
  });
}
async function poll() {
  if (!BOT) return console.log('BOT_TOKEN kerak (config.env)');
  if (!APP_URL) APP_URL = await autoTunnel();
  if (!APP_URL) return console.log("APP_URL topilmadi: cloudflared o'rnating yoki config.env ga APP_URL yozing");
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: APP_URL } } });
  let offset = 0;
  for (;;) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 30 });
      for (const u of r.result || []) {
        offset = u.update_id + 1;
        if (u.message) await tg('sendMessage', {
          chat_id: u.message.chat.id, text: '💰 Moliya Nazorat — pulingiz nazoratda!',
          reply_markup: { inline_keyboard: [[{ text: '🚀 Ochish', web_app: { url: APP_URL } }]] }
        });
      }
    } catch { await new Promise(r => setTimeout(r, 3000)); }
  }
}
poll();
