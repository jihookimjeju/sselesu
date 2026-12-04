// 처음 켤 때 들어가는 작성 예시. 사람들이 '이런 걸 올리면 되는구나' 알 수 있게 한다.
const crypto = require('crypto');

function items() {
  return [{
    id: 'example01',
    example: true,
    title: '초등학교 5학년, 첫사랑에게 받은 손편지',
    story:
      '2009년 겨울, 짝꿍이던 아이가 졸업식 날 몰래 필통에 넣어 준 편지예요.\n' +
      '하늘색 편지지에 연필로 "중학교 가서도 나 까먹지 마"라고 적혀 있어요. 맞춤법은 세 군데 틀렸습니다.\n\n' +
      '15년 동안 서랍 맨 아래 칸에 있었는데, 이제는 누군가의 서랍에서 다시 설렘이 되었으면 해서 내놓아요.\n' +
      '편지 속 이름은 지웠어요. 접힌 자국과 지우개 자국은 그대로입니다.',
    wants: '당신의 첫사랑 이야기 한 편, 아니면 오래된 스티커 한 장',
    deals: ['free', 'barter', 'gifticon'],
    seller: '서랍정리중',
    // 주인이 없는 예시 글이라 아무도 모르는 키를 둔다.
    sellerKey: crypto.randomBytes(16).toString('hex'),
    photoUrl: '/seed/letter.svg',
    at: Date.UTC(2026, 11, 1),
  }];
}

module.exports = { items };
