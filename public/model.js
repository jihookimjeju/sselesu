// Firebase 없이도 테스트할 수 있는 순수 함수 모음. 브라우저에서는 window.SSELESU_MODEL, 테스트에서는 require.
(function (root) {
  // 작성 예시 글. 데이터베이스에 넣지 않고 화면에 늘 함께 보여 준다(주인이 없어 대화는 못 건다).
  const EXAMPLE = {
    id: 'example01',
    example: true,
    title: '초등학교 6학년, 첫사랑에게 받은 손편지',
    story:
      '2009년 2월 13일, 졸업을 앞두고 짝꿍이던 아이가 건네준 편지예요.\n' +
      '곰돌이와 별이 그려진 하늘색 테두리 편지지에 "하이루^^ 나 짝꿍 중학교 가서 너 지우개 안돌려줄거임ㅋㅋ"라고 적혀 있어요.\n' +
      '"너 지우개"는 쓰다가 빠뜨렸는지 화살표로 끼워 넣었고, "돌려"는 한 번 고쳐 쓴 자국이 있어요.\n\n' +
      '17년 동안 서랍 맨 아래 칸에 있었는데, 이제는 누군가의 서랍에서 다시 설렘이 되었으면 해서 내놓아요.\n' +
      '받는 사람 이름은 동그라미로 가렸어요. 접힌 자국은 그대로입니다. (지우개는 끝내 못 돌려받았어요.)',
    wants: '당신의 첫사랑 이야기 한 편, 아니면 오래된 스티커 한 장',
    deals: ['free', 'barter'],
    seller: '서랍정리중',
    photoUrl: 'seed/letter.webp',
    thumbUrl: 'seed/letter.webp',
    at: Date.UTC(2026, 11, 1),
    mine: false,
    done: false,
  };

  // 한 사람이 한 물건에 대화방을 하나만 갖도록 이름을 정해 둔다(보안 규칙도 같은 모양을 요구).
  const threadId = (itemId, buyerUid) => `${itemId}_${buyerUid}`;

  // Firestore 시간(Timestamp)·저장 직전(null)·숫자를 모두 밀리초로.
  function toMillis(t, fallback = Date.now()) {
    if (t == null) return fallback;
    if (typeof t === 'number') return t;
    if (typeof t.toMillis === 'function') return t.toMillis();
    return fallback;
  }

  function dealPrefix(deal) {
    return deal === 'free' ? '[0원 나눔 제안] ' : deal === 'barter' ? '[물물교환 제안] ' : '';
  }

  // 데이터베이스의 물건 한 줄 → 화면이 쓰는 모양.
  function toItem(id, d, uid) {
    return {
      id, title: d.title, story: d.story, wants: d.wants || '', deals: d.deals || [], seller: d.seller,
      thumbUrl: d.thumb, photoUrl: d.thumb, at: toMillis(d.at), mine: Boolean(uid) && d.owner === uid,
      done: d.done === true, // 주인이 '바꾸기 완료'로 바꾼 물건
    };
  }

  // 대화방 → 화면 모양. 내가 판 사람이면 상대는 산 사람.
  function toThread(id, d, uid) {
    const seller = d.sellerUid === uid;
    return {
      id, itemId: d.itemId, role: seller ? 'seller' : 'buyer', other: seller ? d.buyer : d.seller,
      at: toMillis(d.at), last: d.last ? { text: d.last.text, at: toMillis(d.last.at) } : null,
    };
  }

  const sortThreads = (list) =>
    [...list].sort((a, b) => (b.last ? b.last.at : b.at) - (a.last ? a.last.at : a.at));

  const api = { EXAMPLE, threadId, toMillis, dealPrefix, toItem, toThread, sortThreads };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SSELESU_MODEL = api;
})(globalThis);
