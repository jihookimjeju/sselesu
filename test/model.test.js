// Firebase 없이 확인할 수 있는 모양 바꾸기 · 정렬 규칙.
const test = require('node:test');
const assert = require('node:assert');
const M = require('../public/model');

test('대화방 이름은 물건id_산사람id (보안 규칙과 같은 모양)', () => {
  assert.equal(M.threadId('abc', 'u1'), 'abc_u1');
});

test('시간: Firestore Timestamp · 숫자 · 저장 직전(null) 모두 밀리초로', () => {
  assert.equal(M.toMillis({ toMillis: () => 42 }), 42);
  assert.equal(M.toMillis(7), 7);
  assert.equal(M.toMillis(null, 99), 99);
});

test('제안 방식 머리말', () => {
  assert.equal(M.dealPrefix('free'), '[0원 나눔 제안] ');
  assert.equal(M.dealPrefix('barter'), '[물물교환 제안] ');
  assert.equal(M.dealPrefix('cash'), '');
});

test('물건: 내 글인지(mine)는 로그인한 사람과 주인이 같을 때만', () => {
  const d = { title: 't', story: 's', deals: ['free'], seller: 'n', owner: 'u1', thumb: 'data:x', at: 5 };
  assert.equal(M.toItem('i', d, 'u1').mine, true);
  assert.equal(M.toItem('i', d, 'u2').mine, false);
  assert.equal(M.toItem('i', d, null).mine, false);
  assert.equal('owner' in M.toItem('i', d, 'u1'), false, '주인 id 는 화면에 넘기지 않는다');
});

test("물건: '바꾸기 완료'는 done 이 true 일 때만", () => {
  const d = { title: 't', story: 's', deals: ['free'], seller: 'n', owner: 'u1', thumb: 'data:x', at: 5 };
  assert.equal(M.toItem('i', d, 'u1').done, false, '옛 글(done 없음)은 아직 바꿀 수 있는 물건');
  assert.equal(M.toItem('i', { ...d, done: true }, 'u1').done, true);
  assert.equal(M.toItem('i', { ...d, done: 'yes' }, 'u1').done, false);
  assert.equal(M.EXAMPLE.done, false);
});

test('대화방: 내가 판 사람이면 상대는 산 사람', () => {
  const d = { itemId: 'i', buyer: '산사람', buyerUid: 'b', seller: '판사람', sellerUid: 's', at: 1, last: { text: 'hi', at: 2 } };
  assert.deepEqual([M.toThread('t', d, 's').role, M.toThread('t', d, 's').other], ['seller', '산사람']);
  assert.deepEqual([M.toThread('t', d, 'b').role, M.toThread('t', d, 'b').other], ['buyer', '판사람']);
});

test('대화 목록은 마지막 메시지가 최근인 순서', () => {
  const list = M.sortThreads([
    { id: 'a', at: 1, last: { at: 10 } },
    { id: 'b', at: 50, last: null },
    { id: 'c', at: 1, last: { at: 30 } },
  ]);
  assert.deepEqual(list.map((t) => t.id), ['b', 'c', 'a']);
});

test('작성 예시 글은 0원 나눔 · 물물교환만, 주인 없음', () => {
  assert.deepEqual(M.EXAMPLE.deals, ['free', 'barter']);
  assert.equal(M.EXAMPLE.mine, false);
});
