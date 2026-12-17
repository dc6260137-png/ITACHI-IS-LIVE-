// Itachi is Live — backend server + web admin panel.
// Node.js built-in modules only. No npm install needed.
// Run:  node server.js        (PORT and ADMIN_PASSWORD via env vars)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'boss123';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

function seed() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  return {
    content: {
      bannerText: '🔥 Itachi is Live — Tournament Arena',
      announcement: 'Welcome Boss! Naye tournaments jald aa rahe hain. Join karo aur jeeto! 🏆',
    },
    tournaments: [
      { id: 't1', title: 'BGMI Solo Showdown', category: 'Gaming', game: 'BGMI', map: 'Erangel', mode: 'Solo', perKill: '₹10/kill', roomId: '', roomPassword: '', dateTime: new Date(now + day).toISOString(), prize: '₹5,000', entryFee: 'Free', slots: 100, emoji: '🎮', color: '#E53935', description: 'Solo battle royale, Erangel map. Room ID + password match se 15 min pehle sirf joined players ko app me dikhega.', status: 'upcoming', createdAt: now },
      { id: 't2', title: 'Free Fire Clash Squad Live', category: 'Gaming', game: 'Free Fire', map: 'Bermuda', mode: 'Squad', perKill: '₹5/kill', roomId: 'FF-8842', roomPassword: 'boss123', dateTime: new Date(now - 60 * 60 * 1000).toISOString(), prize: '₹2,000', entryFee: '₹20', slots: 48, emoji: '🔥', color: '#FB8C00', description: 'Clash Squad 4v4 knockout, Bermuda. Squad ke saath aao, jeet ke jao!', status: 'live', createdAt: now },
      { id: 't3', title: 'BGMI Squad Championship', category: 'Gaming', game: 'BGMI', map: 'Livik', mode: 'Squad', perKill: '₹15/kill', roomId: '', roomPassword: '', dateTime: new Date(now + 3 * day).toISOString(), prize: '₹10,000', entryFee: '₹100/squad', slots: 25, emoji: '🏆', color: '#43A047', description: 'Squad TPP, Livik map, 3 matches points table. Top squad ko prize pool ka sabse bada hissa.', status: 'upcoming', createdAt: now },
      { id: 't4', title: 'Free Fire Solo Bermuda Battle', category: 'Gaming', game: 'Free Fire', map: 'Purgatory', mode: 'Solo', perKill: '₹8/kill', roomId: '', roomPassword: '', dateTime: new Date(now + 2 * day).toISOString(), prize: '₹1,500', entryFee: 'Free', slots: 48, emoji: '💥', color: '#1E88E5', description: 'Solo battle, Purgatory map. Booyah karne wale ko prize + per-kill bonus.', status: 'upcoming', createdAt: now },
      { id: 't5', title: 'BGMI Duo Miramar Cup', category: 'Gaming', game: 'BGMI', map: 'Miramar', mode: 'Duo', perKill: '₹12/kill', roomId: '', roomPassword: '', dateTime: new Date(now - 2 * day).toISOString(), prize: '₹3,000', entryFee: '₹50/duo', slots: 50, emoji: '🎯', color: '#8E24AA', description: 'Duo TPP, Miramar map. Winner duo ko prize + trophy.', status: 'completed', createdAt: now },
    ],
    participants: [],
  };
}

let db;
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (!db.tournaments || !db.content) throw new Error('bad data');
  if (!db.participants) db.participants = [];
} catch (e) {
  db = seed();
  save();
}
function save() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

// ---- SSE live updates ----
const clients = new Set();
function broadcast(type) {
  const payload = 'event: update\ndata: ' + JSON.stringify({ type, at: Date.now() }) + '\n\n';
  for (const res of clients) { try { res.write(payload); } catch (e) { clients.delete(res); } }
}

// ---- helpers ----
const tokens = new Set();
function isAdmin(req) {
  const t = req.headers['x-admin-token'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return t && tokens.has(t);
}
function joinedCount(id) { return db.participants.filter(p => p.tournamentId === id).length; }
function publicTournament(t) { const c = Object.assign({}, t, { joined: joinedCount(t.id), roomSet: !!(t.roomId) }); delete c.roomId; delete c.roomPassword; return c; }
function adminTournament(t) { return Object.assign({}, t, { joined: joinedCount(t.id) }); }
function publicState() {
  return { content: db.content, tournaments: db.tournaments.map(publicTournament), serverTime: Date.now() };
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS' });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
  });
}
function cleanTournament(b, existing) {
  const t = existing || { id: 't' + crypto.randomBytes(4).toString('hex'), createdAt: Date.now() };
  const fields = ['title', 'category', 'game', 'map', 'mode', 'perKill', 'roomId', 'roomPassword', 'dateTime', 'prize', 'entryFee', 'emoji', 'color', 'description', 'status'];
  for (const f of fields) if (b[f] !== undefined) t[f] = String(b[f]).slice(0, 1000);
  if (b.slots !== undefined) t.slots = Math.max(1, parseInt(b.slots, 10) || 1);
  if (!['upcoming', 'live', 'completed'].includes(t.status)) t.status = 'upcoming';
  if (!t.title) t.title = 'Untitled Tournament';
  if (!t.category) t.category = 'General';
  if (!t.emoji) t.emoji = '🏆';
  if (!t.color) t.color = '#E53935';
  if (!t.slots) t.slots = 50;
  return t;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  try {
    if (p === '/' || p === '/admin') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'admin.html'), 'utf8'));
    }
    if (p === '/api/health') return sendJson(res, 200, { ok: true, app: 'Itachi is Live', tournaments: db.tournaments.length });
    if (p === '/api/state') return sendJson(res, 200, publicState());
    if (p === '/api/tournaments' && req.method === 'GET') return sendJson(res, 200, { tournaments: db.tournaments.map(publicTournament) });

    if (p === '/api/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*' });
      res.write('event: hello\ndata: {"ok":true}\n\n');
      clients.add(res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
      req.on('close', () => { clients.delete(res); clearInterval(ping); });
      return;
    }


    const roomMatch = p.match(/^\/api\/tournaments\/([^/]+)\/room$/);
    if (roomMatch && req.method === 'GET') {
      const t = db.tournaments.find(x => x.id === roomMatch[1]);
      if (!t) return sendJson(res, 404, { error: 'Tournament nahi mila' });
      const contact = url.searchParams.get('contact') || '';
      const joined = db.participants.some(x => x.tournamentId === t.id && x.contact === contact);
      if (!joined) return sendJson(res, 403, { error: 'Room ID sirf joined players ko dikhta hai' });
      return sendJson(res, 200, { roomId: t.roomId || '', roomPassword: t.roomPassword || '', roomSet: !!t.roomId });
    }

    const joinMatch = p.match(/^\/api\/tournaments\/([^/]+)\/join$/);
    if (joinMatch && req.method === 'POST') {
      const t = db.tournaments.find(x => x.id === joinMatch[1]);
      if (!t) return sendJson(res, 404, { error: 'Tournament nahi mila' });
      if (t.status === 'completed') return sendJson(res, 400, { error: 'Ye tournament khatam ho gaya hai' });
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      const contact = String(b.contact || '').trim();
      if (!name || !contact) return sendJson(res, 400, { error: 'Naam aur phone/ID dono zaroori hain' });
      if (db.participants.some(x => x.tournamentId === t.id && x.contact === contact))
        return sendJson(res, 409, { error: 'Is phone/ID se pehle hi join kar chuke ho' });
      if (joinedCount(t.id) >= t.slots) return sendJson(res, 400, { error: 'Slots full ho gaye hain' });
      const participant = { id: 'p' + crypto.randomBytes(4).toString('hex'), tournamentId: t.id, name, contact, joinedAt: Date.now() };
      db.participants.push(participant);
      save(); broadcast('join');
      return sendJson(res, 201, { ok: true, participant, tournament: publicTournament(t) });
    }

    if (p === '/api/admin/login' && req.method === 'POST') {
      const b = await readBody(req);
      if (String(b.password || '') !== ADMIN_PASSWORD) return sendJson(res, 401, { error: 'Galat password' });
      const token = crypto.randomBytes(24).toString('hex');
      tokens.add(token);
      return sendJson(res, 200, { ok: true, token });
    }

    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return sendJson(res, 401, { error: 'Login zaroori hai' });

      if (p === '/api/admin/state') return sendJson(res, 200, { content: db.content, tournaments: db.tournaments.map(adminTournament), participants: db.participants });
      if (p === '/api/admin/participants') {
        const tid = url.searchParams.get('tournamentId');
        return sendJson(res, 200, { participants: tid ? db.participants.filter(x => x.tournamentId === tid) : db.participants });
      }
      if (p === '/api/admin/tournaments' && req.method === 'POST') {
        const t = cleanTournament(await readBody(req));
        db.tournaments.unshift(t); save(); broadcast('tournament');
        return sendJson(res, 201, { ok: true, tournament: adminTournament(t) });
      }
      const tm = p.match(/^\/api\/admin\/tournaments\/([^/]+)$/);
      if (tm && req.method === 'PUT') {
        const t = db.tournaments.find(x => x.id === tm[1]);
        if (!t) return sendJson(res, 404, { error: 'Tournament nahi mila' });
        cleanTournament(await readBody(req), t); save(); broadcast('tournament');
        return sendJson(res, 200, { ok: true, tournament: adminTournament(t) });
      }
      if (tm && req.method === 'DELETE') {
        db.tournaments = db.tournaments.filter(x => x.id !== tm[1]);
        db.participants = db.participants.filter(x => x.tournamentId !== tm[1]);
        save(); broadcast('tournament');
        return sendJson(res, 200, { ok: true });
      }
      const pm = p.match(/^\/api\/admin\/participants\/([^/]+)$/);
      if (pm && req.method === 'DELETE') {
        db.participants = db.participants.filter(x => x.id !== pm[1]);
        save(); broadcast('join');
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/admin/content' && req.method === 'PUT') {
        const b = await readBody(req);
        if (b.bannerText !== undefined) db.content.bannerText = String(b.bannerText).slice(0, 300);
        if (b.announcement !== undefined) db.content.announcement = String(b.announcement).slice(0, 1000);
        save(); broadcast('content');
        return sendJson(res, 200, { ok: true, content: db.content });
      }
      return sendJson(res, 404, { error: 'Not found' });
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (e) {
    return sendJson(res, 500, { error: 'Server error: ' + e.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log('🔥 Itachi is Live server chal raha hai: http://localhost:' + PORT);
    console.log('👑 Admin panel: http://localhost:' + PORT + '/admin');
  });
}
module.exports = server;
