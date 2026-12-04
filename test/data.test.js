// 진짜 Supabase 없이 가짜 fetch 로, 화면이 어떤 주소를 어떤 모양으로 부르는지 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const { createData } = require('../public/data');

const URL_ = 'https://abc.supabase.co';

function fake(reply = () => null) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, ...init });
    if (String(url).startsWith('data:')) return { blob: async () => 'BLOB' };
    const r = reply(url, init);
    const status = r && r.status ? r.status : 200;
    const body = r && r.status ? r.body : r;
    return { ok: status < 400, status, text: async () => (body == null ? '' : JSON.stringify(body)) };
  };
  f.calls = calls;
  return f;
}

const make = (f, key = 'sb_publishable_abc') =>
  createData({ url: URL_ + '/', key, userKey: () => 'my-key-0000000000', fetchImpl: f });

test('설정이 비어 있으면 부르지 않고 알기 쉬운 안내를 준다', async () => {
  const d = createData({ url: '', key: '', userKey: () => 'x', fetchImpl: fake() });
  assert.equal(d.ready, false);
  await assert.rejects(d.listItems(), /Supabase 설정/);
});

test('목록: rpc 를 부르고 사진 주소를 만든다(예시 그림은 상대 경로 그대로)', async () => {
  const f = fake(() => [{ id: 'a', photo: 'abc123def.jpg' }, { id: 'b', photo: 'seed/letter.svg' }]);
  const items = await make(f).listItems();
  assert.equal(f.calls[0].url, `${URL_}/rest/v1/rpc/list_items`);
  assert.equal(f.calls[0].method, 'POST');
  assert.equal(items[0].photoUrl, `${URL_}/storage/v1/object/public/photos/abc123def.jpg`);
  assert.equal(items[1].photoUrl, 'seed/letter.svg');
});

test('키 머리말: 새 키는 apikey 만, 예전 anon 키는 Authorization 도', async () => {
  const f1 = fake(() => []);
  await make(f1).listItems();
  assert.equal(f1.calls[0].headers.apikey, 'sb_publishable_abc');
  assert.equal(f1.calls[0].headers.Authorization, undefined);

  const f2 = fake(() => []);
  await make(f2, 'eyJhbGci.x.y').listItems();
  assert.equal(f2.calls[0].headers.Authorization, 'Bearer eyJhbGci.x.y');
});

test('새 물건: 사진을 통에 올린 뒤 그 이름과 내 키로 save_item 을 부른다', async () => {
  const f = fake((url) => (url.includes('save_item') ? { id: 'n1', photo: 'x.jpg' } : { Key: 'ok' }));
  const d = createData({ url: URL_, key: 'k', userKey: () => 'my-key-0000000000', fetchImpl: f });
  await d.saveItem(null, { title: 't', story: 's', wants: '', seller: 'n', deals: ['free'] }, 'data:image/jpeg;base64,AA');

  const upload = f.calls.find((c) => c.url.includes('/storage/v1/object/photos/'));
  assert.match(upload.url, /photos\/[0-9a-f]{24}\.jpg$/);
  const body = JSON.parse(f.calls.find((c) => c.url.endsWith('/rpc/save_item')).body);
  assert.equal(body.p_key, 'my-key-0000000000');
  assert.match(body.p_photo, /^[0-9a-f]{24}\.jpg$/);
  assert.equal(body.p_id, null);
});

test('고치기에서 사진을 안 바꾸면 사진을 올리지 않는다', async () => {
  const f = fake(() => ({ id: 'n1', photo: 'x.jpg' }));
  await make(f).saveItem({ id: 'n1' }, { title: 't', story: 's', wants: '', seller: 'n', deals: ['free'] }, '');
  assert.equal(f.calls.length, 1);
  const body = JSON.parse(f.calls[0].body);
  assert.equal(body.p_photo, null);
  assert.equal(body.p_id, 'n1');
});

test('지우기: 돌려받은 사진 이름만 통에서 지운다', async () => {
  const f = fake((url) => (url.includes('delete_item') ? { photo: 'old.jpg' } : null));
  await make(f).deleteItem('n1');
  assert.equal(f.calls[1].method, 'DELETE');
  assert.equal(f.calls[1].url, `${URL_}/storage/v1/object/photos/old.jpg`);

  const g = fake(() => ({ photo: null }));
  await make(g).deleteItem('example01');
  assert.equal(g.calls.length, 1, '예시 글은 지울 사진이 없다');
});

test('Supabase 함수가 낸 한국어 안내는 그대로, 영어 오류는 쉬운 말로', async () => {
  const f1 = fake(() => ({ status: 400, body: { message: "현금 거래는 할 수 없어요. ('계좌')" } }));
  await assert.rejects(make(f1).sendMessage('t', '계좌'), /현금 거래는 할 수 없어요/);
  const f2 = fake(() => ({ status: 401, body: { message: 'Invalid API key' } }));
  await assert.rejects(make(f2).listItems(), /문제가 생겼어요/);
});
