// Server API tests — chalao: node test.js
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_FILE = path.join(os.tmpdir(), 'itachi-test-' + Date.now() + '.json');
process.env.ADMIN_PASSWORD = 'testpass';
const server = require('./server.js');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) { pass++; console.log('✅', name); } else { fail++; console.log('❌', name); } }
async function main() {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const j = async (p, m = 'GET', b, h = {}) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, d: await r.json().catch(() => ({})) }; };

  let r = await j('/api/health'); check('health', r.s === 200 && r.d.ok);
  r = await j('/api/state'); check('seed tournaments 5', r.d.tournaments.length === 5);
  check('seed BGMI + Free Fire', r.d.tournaments.some(t => t.game === 'BGMI') && r.d.tournaments.some(t => t.game === 'Free Fire'));
  check('room password public state me nahi', !JSON.stringify(r.d).includes('boss123') && r.d.tournaments.every(t => !('roomPassword' in t)));

  // SSE
  const sse = await fetch(base + '/api/stream');
  const reader = sse.body.getReader(); const dec = new TextDecoder();
  let sseText = '';
  const ssePromise = (async () => { while (!sseText.includes('event: update')) { const { value, done } = await reader.read(); if (done) break; sseText += dec.decode(value); } })();

  r = await j('/api/admin/login', 'POST', { password: 'galat' }); check('galat password reject', r.s === 401);
  r = await j('/api/admin/login', 'POST', { password: 'testpass' }); check('admin login', r.s === 200 && !!r.d.token);
  const auth = { 'X-Admin-Token': r.d.token };

  r = await j('/api/admin/tournaments', 'POST', { title: 'Test BGMI', game: 'BGMI', map: 'Sanhok', mode: 'Duo', perKill: '₹20/kill', prize: '₹999', entryFee: 'Free', slots: 2, status: 'upcoming', roomId: 'R1', roomPassword: 'pw1' }, auth);
  check('tournament create', r.s === 201); const tid = r.d.tournament.id;
  await Promise.race([ssePromise, new Promise(res => setTimeout(res, 3000))]);
  check('SSE update event aaya', sseText.includes('event: update'));
  reader.cancel().catch(() => {});

  r = await j(`/api/tournaments/${tid}/room?contact=999`); check('room bina join ke nahi dikha', r.s === 403);
  r = await j(`/api/tournaments/${tid}/join`, 'POST', { name: 'PlayerOne', contact: '999' }); check('join ho gaya', r.s === 201 && r.d.tournament.joined === 1);
  r = await j(`/api/tournaments/${tid}/join`, 'POST', { name: 'PlayerOne', contact: '999' }); check('duplicate join reject', r.s === 409);
  r = await j(`/api/tournaments/${tid}/room?contact=999`); check('joined ko room ID dikha', r.s === 200 && r.d.roomId === 'R1' && r.d.roomPassword === 'pw1');

  r = await j(`/api/tournaments/${tid}/join`, 'POST', { name: 'P2', contact: '888' }); check('dusra join (slot full)', r.s === 201);
  r = await j(`/api/tournaments/${tid}/join`, 'POST', { name: 'P3', contact: '777' }); check('slot full par reject', r.s === 400);

  r = await j('/api/admin/tournaments/' + tid, 'PUT', { roomId: 'R2', status: 'live' }, auth);
  check('admin edit room/status', r.s === 200 && r.d.tournament.roomId === 'R2' && r.d.tournament.status === 'live');
  r = await j('/api/admin/content', 'PUT', { announcement: 'Test announcement' }, auth); check('content edit', r.s === 200);
  r = await j('/api/state'); check('announcement public state me', r.d.content.announcement === 'Test announcement');
  r = await j('/api/admin/participants?tournamentId=' + tid, 'GET', null, auth); check('participants list', r.d.participants.length === 2);
  r = await j('/api/admin/tournaments/' + tid, 'DELETE', null, auth); check('tournament delete', r.s === 200);
  r = await j('/admin'); check('admin panel page', r.s === 200);

  console.log(`\n${pass} pass, ${fail} fail`);
  server.close(); try { fs.unlinkSync(process.env.DATA_FILE); } catch (e) {}
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
