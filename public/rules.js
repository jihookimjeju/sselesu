// 글·채팅을 받을 때 지키는 규칙. 화면 없이 테스트할 수 있게 순수 함수로만 둔다.
// 브라우저에서는 window.SSELESU_RULES 로, 테스트(Node)에서는 require 로 쓴다.
// 같은 규칙이 supabase/schema.sql 의 cash_word 에도 있다(화면을 우회해도 막히게). 고치면 둘 다 고친다.
(function (root) {

const DEALS = ['free', 'barter'];
const DEAL_LABEL = { free: '0원 나눔', barter: '물물교환' };

// 현금 거래는 안 된다. '천 원짜리 스티커' 같은 설명은 막지 않으려고
// 돈을 보내고 받는 말, 그리고 '○원에 팔아요' 같은 값 매기기만 잡는다.
const CASH_PATTERNS = [
  /계좌/, /송금/, /입금/, /이체/, /현금/, /무통장/,
  /[1-9][\d,]*\s*(만|천)?\s*원\s*(에|으로|이면)\s*(팔|판매|사|살|구매|드려|드릴|넘겨)/,
  /\d{2,6}-\d{2,6}-\d{2,8}/, // 계좌번호처럼 생긴 숫자
];

function findCashTalk(text) {
  // 휴대폰 번호는 연락처 교환이라 허용한다. 계좌번호 검사에 걸리지 않게 먼저 지운다.
  const s = String(text || '').replace(/01[016789]-?\d{3,4}-?\d{4}/g, '');
  for (const re of CASH_PATTERNS) {
    const m = s.match(re);
    if (m) return m[0];
  }
  return null;
}

function cleanText(v, max) {
  return String(v ?? '').trim().slice(0, max);
}

// 고칠 때는 사진을 다시 안 올려도 된다(photoOptional). 그때 photo 는 빈 값으로 돌려준다.
function validateItem(input, { photoOptional = false } = {}) {
  const errors = [];
  const title = cleanText(input.title, 60);
  const story = cleanText(input.story, 2000);
  const wants = cleanText(input.wants, 200);
  const seller = cleanText(input.seller, 20);
  const photo = String(input.photo || '');
  const deals = Array.isArray(input.deals) ? [...new Set(input.deals)].filter((d) => DEALS.includes(d)) : [];

  if (!title) errors.push('물건 이름을 적어 주세요.');
  if (!story) errors.push('이 물건의 이야기를 적어 주세요.');
  if (!seller) errors.push('닉네임을 적어 주세요.');
  const skipPhoto = photoOptional && !photo;
  if (!skipPhoto && !/^data:image\/(png|jpeg|webp);base64,/.test(photo)) errors.push('사진을 한 장 올려 주세요.');
  if (deals.length === 0) errors.push('받는 방식을 하나 이상 골라 주세요.');
  if (deals.includes('barter') && !wants) errors.push('물물교환이면 무엇과 바꾸고 싶은지 적어 주세요.');

  for (const text of [title, story, wants]) {
    const hit = findCashTalk(text);
    if (hit) { errors.push(`현금 거래는 할 수 없어요. ('${hit}')`); break; }
  }
  return { ok: errors.length === 0, errors, value: { title, story, wants, seller, photo, deals } };
}

function validateMessage(text) {
  const t = cleanText(text, 500);
  if (!t) return { ok: false, error: '메시지를 적어 주세요.' };
  const hit = findCashTalk(t);
  if (hit) return { ok: false, error: `현금·계좌 이야기는 보낼 수 없어요. ('${hit}')` };
  return { ok: true, value: t };
}

// 밖으로 내보낼 때 비밀 키는 빼고 보낸다.
function publicItem(item) {
  const { sellerKey, ...rest } = item;
  return rest;
}

function isKey(v) {
  return typeof v === 'string' && /^[\w-]{16,64}$/.test(v);
}

const api = { DEALS, DEAL_LABEL, findCashTalk, validateItem, validateMessage, publicItem, isKey };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.SSELESU_RULES = api;
})(globalThis);
