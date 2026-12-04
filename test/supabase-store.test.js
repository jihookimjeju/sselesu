// 진짜 Supabase 없이, 가짜 fetch 로 어떤 주소를 어떤 모양으로 부르는지 확인한다.
const test = require('node:test');
const assert = require('node:assert');
const { createSupabaseStore } = require('../lib/supabase-store');

function fakeFetch(reply) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, ...opts });
    const body = reply(url, opts);
    return { ok: true, status: 200, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
  };
  fn.calls = calls;
  return fn;
}

const URL_ = 'https://abc.supabase.co';
const row = { id: 'i1', title: 't', story: 's', wants: '', deals: ['free'], seller: 'n', seller_key: 'k', photo_url: 'p', at: '5' };

test('물건 올리기: 사진을 통에 올리고 표에 한 줄 넣는다', async () => {
  const f = fakeFetch((url) => (url.includes('/rest/v1/items') ? [row] : undefined));
  const s = createSupabaseStore({ url: URL_ + '/', key: 'secret', fetchImpl: f });
  const item = await s.addItem({ title: 't', story: 's', wants: '', deals: ['free'], seller: 'n', photo: 'data:image/jpeg;base64,AAAA' }, 'k');

  assert.match(f.calls[0].url, /\/storage\/v1\/object\/photos\/\w+\.jpg$/);
  assert.equal(f.calls[0].headers.Authorization, 'Bearer secret');
  const body = JSON.parse(f.calls[1].body);
  assert.equal(body.seller_key, 'k');
  assert.match(body.photo_url, /^https:\/\/abc\.supabase\.co\/storage\/v1\/object\/public\/photos\//);
  assert.deepEqual(item, { id: 'i1', title: 't', story: 's', wants: '', deals: ['free'], seller: 'n', sellerKey: 'k', photoUrl: 'p', at: 5 });
});

test('대화 목록은 내가 산 사람이든 판 사람이든 함께 찾는다', async () => {
  const f = fakeFetch(() => []);
  const s = createSupabaseStore({ url: URL_, key: 'x', fetchImpl: f });
  await s.threadsOf('my-key-0000000000');
  assert.ok(f.calls[0].url.includes('or=(buyer_key.eq.my-key-0000000000,seller_key.eq.my-key-0000000000)'));
});

test('지우기: 표에서 지우고, 올린 사진만 통에서 지운다', async () => {
  const f = fakeFetch(() => undefined);
  const s = createSupabaseStore({ url: URL_, key: 'x', fetchImpl: f });
  await s.deleteItem({ id: 'i1', photoUrl: `${URL_}/storage/v1/object/public/photos/i1.jpg` });
  assert.equal(f.calls[0].method, 'DELETE');
  assert.equal(f.calls[1].url, `${URL_}/storage/v1/object/photos/i1.jpg`);

  await s.deleteItem({ id: 'example01', photoUrl: '/seed/letter.svg' });
  assert.equal(f.calls.length, 3, '예시 그림은 통에서 지우지 않는다');
});

test('Supabase 가 오류를 돌려주면 숨기지 않고 알린다', async () => {
  const f = async () => ({ ok: false, status: 401, text: async () => 'bad key' });
  const s = createSupabaseStore({ url: URL_, key: 'x', fetchImpl: f });
  await assert.rejects(s.listItems(), /401/);
});
