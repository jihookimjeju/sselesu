// SSELESU — 쓸데없는 물건을 나누고 바꾸는 곳. 추가 패키지 없이 Node 만으로 돈다.
const http = require('http');
const fs = require('fs');
const path = require('path');
const rules = require('./lib/rules');
const { createStore } = require('./lib/store');
const { createSupabaseStore } = require('./lib/supabase-store');

const PORT = Number(process.env.PORT) || 3600;
const PUBLIC = path.join(__dirname, 'public');
// 내 컴퓨터에서는 .env 를 읽는다(배포 서버에서는 Render 화면에 넣은 값을 쓴다).
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
// Supabase 키가 있으면 Supabase 에, 없으면 data/ 폴더 파일에 저장한다.
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
const store = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createSupabaseStore({ url: SUPABASE_URL, key: SUPABASE_SERVICE_ROLE_KEY })
  : createStore(path.join(__dirname, 'data'));
const STORE_NAME = store.uploads ? 'data/ 파일' : 'Supabase';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
};

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// 사진이 담기므로 넉넉히 받되, 너무 크면 끊는다.
function readJson(req, limit = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(httpError(413, '사진이 너무 커요.')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(httpError(400, '잘못된 요청이에요.')); }
    });
    req.on('error', reject);
  });
}

// 로그인 대신 브라우저마다 만든 임의 키로 '나'를 구분한다.
function userKey(req) {
  const k = req.headers['x-user-key'];
  if (!rules.isKey(k)) throw httpError(401, '사용자 키가 없어요. 새로고침해 주세요.');
  return k;
}

async function threadView(t, key) {
  const item = await store.getItem(t.itemId);
  const msgs = await store.messagesOf(t.id);
  const role = t.sellerKey === key ? 'seller' : 'buyer';
  return {
    id: t.id, role, itemId: t.itemId, itemTitle: item?.title, itemPhoto: item?.photoUrl,
    other: role === 'seller' ? t.buyer : t.seller, last: msgs.at(-1) || null, at: t.at,
  };
}

async function api(req, res, parts) {
  const [, , a, id, b] = parts; // /api/a/id/b
  const m = req.method;

  if (a === 'items' && !id && m === 'GET') return json(res, 200, (await store.listItems()).map(rules.publicItem));

  if (a === 'items' && !id && m === 'POST') {
    const key = userKey(req);
    const check = rules.validateItem(await readJson(req));
    if (!check.ok) return json(res, 400, { error: check.errors.join(' ') });
    return json(res, 201, rules.publicItem(await store.addItem(check.value, key)));
  }

  if (a === 'items' && id && !b && m === 'GET') {
    const item = await store.getItem(id);
    if (!item) throw httpError(404, '없는 물건이에요.');
    const key = req.headers['x-user-key'];
    return json(res, 200, { ...rules.publicItem(item), mine: item.sellerKey === key });
  }

  // 고치기·지우기는 글을 올린 브라우저(같은 키)만 할 수 있다.
  if (a === 'items' && id && !b && (m === 'PUT' || m === 'DELETE')) {
    const key = userKey(req);
    const item = await store.getItem(id);
    if (!item) throw httpError(404, '없는 물건이에요.');
    if (item.sellerKey !== key) throw httpError(403, '내가 올린 물건만 고치거나 지울 수 있어요.');
    if (m === 'DELETE') { await store.deleteItem(item); return json(res, 200, { ok: true }); }
    const check = rules.validateItem(await readJson(req), { photoOptional: true });
    if (!check.ok) return json(res, 400, { error: check.errors.join(' ') });
    return json(res, 200, rules.publicItem(await store.updateItem(item, check.value)));
  }

  if (a === 'items' && id && b === 'threads' && m === 'POST') {
    const key = userKey(req);
    const item = await store.getItem(id);
    if (!item) throw httpError(404, '없는 물건이에요.');
    if (item.sellerKey === key) throw httpError(400, '내가 올린 물건이에요.');
    const body = await readJson(req);
    const buyer = String(body.name || '').trim().slice(0, 20);
    if (!buyer) throw httpError(400, '닉네임을 적어 주세요.');
    const first = rules.validateMessage(body.text);
    if (!first.ok) throw httpError(400, first.error);
    const t = await store.openThread(item, key, buyer);
    const deal = rules.DEAL_LABEL[body.deal];
    await store.addMessage(t.id, 'buyer', deal ? `[${deal} 제안] ${first.value}` : first.value);
    return json(res, 201, { id: t.id });
  }

  if (a === 'threads' && !id && m === 'GET') {
    const key = userKey(req);
    const list = await Promise.all((await store.threadsOf(key)).map((t) => threadView(t, key)));
    list.sort((x, y) => (y.last?.at || y.at) - (x.last?.at || x.at));
    return json(res, 200, list);
  }

  if (a === 'threads' && id) {
    const key = userKey(req);
    const t = await store.getThread(id);
    if (!t || (t.buyerKey !== key && t.sellerKey !== key)) throw httpError(404, '없는 대화예요.');
    const me = t.sellerKey === key ? 'seller' : 'buyer';
    if (!b && m === 'GET') {
      const messages = (await store.messagesOf(t.id)).map((x) => ({ ...x, mine: x.from === me }));
      return json(res, 200, { ...(await threadView(t, key)), messages });
    }
    if (b === 'messages' && m === 'POST') {
      const check = rules.validateMessage((await readJson(req)).text);
      if (!check.ok) throw httpError(400, check.error);
      return json(res, 201, { ...(await store.addMessage(t.id, me, check.value)), mine: true });
    }
  }
  throw httpError(404, '없는 주소예요.');
}

function serveFile(res, root, rel) {
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) return json(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) {
      // 화면 주소(#/...)는 모두 index.html 이 맡는다.
      if (root === PUBLIC) return serveFile(res, PUBLIC, 'index.html');
      return json(res, 404, { error: '없는 파일이에요.' });
    }
    // 고친 화면이 바로 보이게, 브라우저가 매번 새 판인지 확인하도록 한다.
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const parts = url.pathname.split('/');
  try {
    if (parts[1] === 'api') return await api(req, res, parts);
    if (parts[1] === 'uploads' && store.uploads) return serveFile(res, store.uploads, parts.slice(2).join('/'));
    return serveFile(res, PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname);
  } catch (e) {
    if (!e.status) console.error(e);
    return json(res, e.status || 500, { error: e.status ? e.message : '서버에 문제가 생겼어요.' });
  }
});

server.listen(PORT, () => console.log(`SSELESU 가 http://localhost:${PORT} 에서 열렸어요. (저장: ${STORE_NAME})`));
