const test = require('node:test');
const assert = require('node:assert');
const { findCashTalk, validateItem, validateMessage, publicItem, isKey } = require('../public/rules');

const PHOTO = 'data:image/png;base64,iVBORw0KGgo=';
const good = { title: '손편지', story: '첫사랑이 준 편지', seller: '나', photo: PHOTO, deals: ['free'] };

test('현금 거래 말은 잡고, 물건 설명 속 금액이나 0원 나눔은 통과시킨다', () => {
  assert.ok(findCashTalk('계좌로 보내 주세요'));
  assert.ok(findCashTalk('송금할게요'));
  assert.ok(findCashTalk('5000원에 팔아요'));
  assert.ok(findCashTalk('3만원에 살게요'));
  assert.ok(findCashTalk('110-123-456789'));
  assert.equal(findCashTalk('0원 나눔이에요'), null);
  assert.equal(findCashTalk('원래 천 원짜리 스티커였어요'), null);
  assert.equal(findCashTalk('제 이메일은 a@b.com 이에요'), null);
});

test('올바른 글은 통과한다', () => {
  const r = validateItem(good);
  assert.ok(r.ok, r.errors.join());
  assert.deepEqual(r.value.deals, ['free']);
});

test('사진·이름·받는 방식이 없으면 막는다', () => {
  const r = validateItem({ ...good, photo: 'http://x/a.png', title: ' ', deals: ['cash'] });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
  assert.equal(validateItem({ ...good, deals: ['gifticon'] }).ok, false, '기프티콘은 받는 방식에서 빠졌다');
});

test('물물교환이면 바꾸고 싶은 것을 적어야 한다', () => {
  assert.equal(validateItem({ ...good, deals: ['barter'] }).ok, false);
  assert.ok(validateItem({ ...good, deals: ['barter'], wants: '스티커' }).ok);
});

test('글에 값을 매기면 막는다', () => {
  const r = validateItem({ ...good, story: '1만원에 팔아요' });
  assert.equal(r.ok, false);
});

test('메시지 검사: 빈 글·계좌 이야기는 막고, 연락처는 허용', () => {
  assert.equal(validateMessage('  ').ok, false);
  assert.equal(validateMessage('입금 확인되면 보내드릴게요').ok, false);
  assert.ok(validateMessage('제 번호 010-1234-5678 로 연락 주세요').ok);
  assert.ok(validateMessage('카톡 아이디 useful123 이에요').ok);
});

test('밖으로 내보낼 때 판매자 키를 뺀다', () => {
  assert.equal('sellerKey' in publicItem({ id: 'a', sellerKey: 'secret' }), false);
});

test('사용자 키 모양 검사', () => {
  assert.ok(isKey('0123456789abcdef'));
  assert.equal(isKey('짧음'), false);
  assert.equal(isKey(undefined), false);
});

test('고칠 때는 사진 없이도 통과, 새로 올릴 때는 사진이 꼭 있어야 한다', () => {
  const noPhoto = { ...good, photo: '' };
  assert.equal(validateItem(noPhoto).ok, false);
  assert.ok(validateItem(noPhoto, { photoOptional: true }).ok);
});
