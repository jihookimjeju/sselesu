// SSELESU 화면. 주소 뒤 #/... 로 화면을 바꾼다.
const DEAL_LABEL = { free: '0원 나눔', barter: '물물교환' };
const view = document.getElementById('view');
let pollTimer = null;

// ── 나(브라우저) 구분: 로그인 대신 임의 키 + 닉네임 ──
function me() {
  let m = JSON.parse(localStorage.getItem('useful.me') || 'null');
  if (!m) {
    const key = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/[^\w-]/g, '');
    m = { key, name: '' };
    localStorage.setItem('useful.me', JSON.stringify(m));
  }
  return m;
}
function setName(name) {
  const m = me();
  m.name = name.trim();
  localStorage.setItem('useful.me', JSON.stringify(m));
}

// ── 서버 부르기 ──
async function call(path, opts = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', 'X-User-Key': me().key },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error('서버에 닿지 않아요. 잠시 뒤 다시 해 주세요.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '문제가 생겼어요.');
  return data;
}

// ── 작은 도우미 ──
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tags = (deals) => deals.map((d) => `<span class="tag">${DEAL_LABEL[d]}</span>`).join('');
function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return new Date(t).toLocaleDateString('ko-KR');
}
const loading = () => { view.innerHTML = '<p class="empty">불러오는 중…</p>'; };
const failed = (e) => { view.innerHTML = `<p class="empty">${esc(e.message)} <a href="javascript:location.reload()">다시 시도</a></p>`; };

// 사진은 긴 변 1200px JPEG 로 줄여서 보낸다(휴대폰 원본은 너무 크다).
async function shrink(file) {
  const img = await createImageBitmap(file);
  const r = Math.min(1, 1200 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * r);
  c.height = Math.round(img.height * r);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

// ── 화면: 둘러보기 ──
let filter = 'all';
async function home() {
  loading();
  let items;
  try { items = await call('/items'); } catch (e) { return failed(e); }
  let slide = 0;
  const draw = () => {
    const shown = filter === 'all' ? items : items.filter((i) => i.deals.includes(filter));
    slide = Math.min(slide, Math.max(0, shown.length - 1));
    const s = shown[slide];
    view.innerHTML = `
      <section class="intro">
        <div>
          <h1><span class="dim">누구에게는 USELESS,</span><br>나에게는 USEFUL.</h1>
          <p>쓸데없지만 버리지 못한 물건을 0원으로, 혹은 물물교환으로 건네요.</p>
        </div>
        <div class="filters" role="group" aria-label="받는 방식으로 고르기">
          ${[['all', '전체'], ...Object.entries(DEAL_LABEL)].map(([k, v]) =>
            `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${v}</button>`).join('')}
        </div>
      </section>
      ${s ? `<section class="stage">
        <button class="stage-pic" aria-label="다음 물건 보기"><img src="${esc(s.photoUrl)}" alt="${esc(s.title)}"></button>
        <p class="stage-cap"><a href="#/item/${s.id}">“${esc(s.title)}”, ${s.deals.map((d) => DEAL_LABEL[d]).join(' / ')}, ${new Date(s.at).getFullYear()}.</a>
          <span>${slide + 1} / ${shown.length}</span></p>
      </section>` : ''}
      ${shown.length ? `<section class="grid">${shown.map((i) => `
        <a class="card" href="#/item/${i.id}">
          <div class="pic"><img src="${esc(i.photoUrl)}" alt="${esc(i.title)}" loading="lazy"></div>
          <p>“${esc(i.title)}”, ${i.deals.map((d) => DEAL_LABEL[d]).join(' / ')}, ${esc(i.seller)}, ${new Date(i.at).getFullYear()}.</p>
          ${i.example ? '<span class="tag ex">작성 예시</span>' : ''}
        </a>`).join('')}</section>`
        : `<p class="empty">아직 이런 물건이 없어요. <a href="#/new"><u>첫 번째로 올려 보세요.</u></a></p>`}`;
    view.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; slide = 0; draw(); }));
    // 큰 사진을 누르면 다음 물건으로 넘어간다(참고 사이트처럼 한 장씩 넘겨 보기).
    const pic = view.querySelector('.stage-pic');
    if (pic) pic.onclick = () => { slide = (slide + 1) % shown.length; draw(); };
  };
  draw();
}

// ── 화면: 올리기 ──
// old 가 있으면 그 글을 고치는 화면이 된다. 사진은 새로 고를 때만 바꾼다.
function newItem(old) {
  let photo = '';
  const v = old || { title: '', story: '', wants: '', deals: [], seller: me().name };
  view.innerHTML = `
    <form class="form" novalidate>
      <h1>${old ? '내 물건 고치기' : '쓸데없는 물건 올리기'}</h1>
      <p class="note">${old ? '사진을 바꾸려면 사진을 눌러 새로 골라 주세요.' : '사진 한 장과 이야기 하나면 돼요. 값은 매기지 않아요.'}</p>
      <label class="field"><span>사진</span>
        <div class="drop" tabindex="0">${old ? `<img src="${esc(old.photoUrl)}" alt="지금 사진">` : '사진을 찍거나 골라 주세요'}</div>
        <input type="file" accept="image/*" hidden>
      </label>
      <label class="field"><span>물건 이름</span><input type="text" name="title" maxlength="60" placeholder="예) 첫사랑에게 받은 손편지" value="${esc(v.title)}"></label>
      <label class="field"><span>이 물건의 이야기</span><textarea name="story" maxlength="2000" placeholder="언제, 어디서, 왜 갖고 있었는지 적어 주세요.">${esc(v.story)}</textarea></label>
      <div class="field"><span>이렇게 받을게요 (여러 개 골라도 돼요)</span>
        <div class="checks">${Object.entries(DEAL_LABEL).map(([k, label]) =>
          `<label><input type="checkbox" name="deals" value="${k}" ${v.deals.includes(k) ? 'checked' : ''}>${label}</label>`).join('')}</div>
      </div>
      <label class="field"><span>바꾸고 싶은 것 (물물교환일 때)</span><input type="text" name="wants" maxlength="200" placeholder="예) 오래된 스티커 한 장" value="${esc(v.wants)}"></label>
      <label class="field"><span>닉네임</span><input type="text" name="seller" maxlength="20" value="${esc(v.seller)}"></label>
      <p class="err" hidden></p>
      <button class="btn" type="submit">${old ? '고친 내용 저장' : '올리기'}</button>
      ${old ? `<a class="btn ghost" href="#/item/${old.id}">취소</a>` : ''}
    </form>`;
  const form = view.querySelector('form');
  const drop = form.querySelector('.drop');
  const file = form.querySelector('input[type=file]');
  const err = form.querySelector('.err');
  drop.onclick = () => file.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
  file.onchange = async () => {
    if (!file.files[0]) return;
    try {
      photo = await shrink(file.files[0]);
      drop.innerHTML = `<img src="${photo}" alt="고른 사진">`;
    } catch { drop.textContent = '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'; }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true;
    err.hidden = true;
    try {
      const item = await call(old ? `/items/${old.id}` : '/items', { method: old ? 'PUT' : 'POST', body: {
        photo, title: f.get('title'), story: f.get('story'), wants: f.get('wants'),
        seller: f.get('seller'), deals: f.getAll('deals'),
      } });
      setName(f.get('seller'));
      location.hash = `#/item/${item.id}`;
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
    }
  };
}

// ── 화면: 물건 하나 ──
async function item(id) {
  loading();
  let i;
  try { i = await call(`/items/${id}`); } catch (e) { return failed(e); }
  view.innerHTML = `
    <article class="detail">
      <div class="pic"><img src="${esc(i.photoUrl)}" alt="${esc(i.title)}"></div>
      <div>
        ${i.example ? '<span class="tag ex">작성 예시</span>' : ''}
        <h1>${esc(i.title)}</h1>
        <p class="meta">${esc(i.seller)} · ${ago(i.at)}</p>
        <p class="story">${esc(i.story)}</p>
        <p class="label">이렇게 받아요</p>
        <div>${tags(i.deals)}</div>
        ${i.wants ? `<p class="label">바꾸고 싶은 것</p><p>${esc(i.wants)}</p>` : ''}
        ${i.mine
          ? `<div class="box">내가 올린 물건이에요. 들어온 대화는 <a href="#/chats"><u>대화</u></a>에서 볼 수 있어요.
              <div class="actions"><a class="btn" href="#/edit/${i.id}">수정하기</a>
              <button class="btn ghost" data-del>삭제하기</button></div>
              <p class="err" hidden></p></div>`
          : `<form class="box" novalidate>
              <strong>이 물건 갖고 싶어요</strong>
              <label class="field"><span>제안 방식</span>
                <select name="deal">${i.deals.map((d) => `<option value="${d}">${DEAL_LABEL[d]}</option>`).join('')}</select></label>
              <label class="field"><span>첫 메시지</span>
                <input type="text" name="text" maxlength="500" placeholder="예) 제 첫사랑 이야기와 바꾸고 싶어요"></label>
              <label class="field"><span>내 닉네임</span>
                <input type="text" name="name" maxlength="20" value="${esc(me().name)}"></label>
              <p class="err" hidden></p>
              <button class="btn" type="submit">대화 시작하기</button>
              <p class="note">${i.example ? '예시 글이라 답장은 오지 않아요. ' : ''}현금·계좌 이야기는 보낼 수 없어요.</p>
            </form>`}
      </div>
    </article>`;
  const del = view.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!confirm('이 물건을 지울까요? 사진과 이 물건의 대화도 함께 지워지고 되돌릴 수 없어요.')) return;
    try {
      await call(`/items/${id}`, { method: 'DELETE' });
      location.hash = '#/';
    } catch (ex) { const err = view.querySelector('.box .err'); err.textContent = ex.message; err.hidden = false; }
  };
  const form = view.querySelector('form.box');
  if (!form) return;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const err = form.querySelector('.err');
    try {
      const t = await call(`/items/${id}/threads`, { method: 'POST', body: { deal: f.get('deal'), text: f.get('text'), name: f.get('name') } });
      setName(f.get('name'));
      location.hash = `#/chat/${t.id}`;
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

// ── 화면: 내 물건 고치기 ──
async function editItem(id) {
  loading();
  let i;
  try { i = await call(`/items/${id}`); } catch (e) { return failed(e); }
  if (!i.mine) { view.innerHTML = '<p class="empty">내가 올린 물건만 고칠 수 있어요.</p>'; return; }
  newItem(i);
}

// ── 화면: 대화 목록 ──
async function chats() {
  loading();
  let list;
  try { list = await call('/threads'); } catch (e) { return failed(e); }
  view.innerHTML = list.length
    ? `<ul class="list">${list.map((t) => `
        <li><a href="#/chat/${t.id}">
          <img src="${esc(t.itemPhoto)}" alt="">
          <div><div>${esc(t.itemTitle)}</div>
          <div class="who">${t.role === 'seller' ? '내 물건 · ' : ''}${esc(t.other)}${t.last ? ` — ${esc(t.last.text.slice(0, 40))}` : ''}</div></div>
        </a></li>`).join('')}</ul>`
    : '<p class="empty">아직 나눈 대화가 없어요. 마음에 드는 물건에서 대화를 시작해 보세요.</p>';
}

// ── 화면: 대화방 ──
async function chat(id) {
  loading();
  let t;
  try { t = await call(`/threads/${id}`); } catch (e) { return failed(e); }
  view.innerHTML = `
    <section class="chat">
      <a class="chat-head" href="#/item/${t.itemId}">
        <img src="${esc(t.itemPhoto)}" alt="">
        <div><div>${esc(t.itemTitle)}</div><div class="note">${esc(t.other)} 님과의 대화</div></div>
      </a>
      <div class="msgs" role="log"></div>
      <p class="note">연락처·이메일은 서로 원할 때만 나눠 주세요. 현금·계좌 이야기는 막혀 있어요.</p>
      <p class="err" hidden></p>
      <form class="send">
        <input type="text" name="text" maxlength="500" placeholder="메시지 보내기" autocomplete="off" aria-label="메시지">
        <button class="btn">보내기</button>
      </form>
    </section>`;
  const box = view.querySelector('.msgs');
  const err = view.querySelector('.err');
  let count = -1;
  const draw = (messages) => {
    if (messages.length === count) return;
    count = messages.length;
    box.innerHTML = messages.map((m) =>
      `<div class="msg ${m.mine ? 'mine' : ''}">${esc(m.text)}<time>${ago(m.at)}</time></div>`).join('');
    box.scrollTop = box.scrollHeight;
  };
  draw(t.messages);
  // 상대 메시지를 3초마다 확인한다(작은 서비스라 실시간 연결 대신 단순한 방법).
  pollTimer = setInterval(async () => {
    try { draw((await call(`/threads/${id}`)).messages); } catch { /* 잠깐 끊겨도 다음에 다시 */ }
  }, 3000);
  const form = view.querySelector('.send');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const input = form.text;
    if (!input.value.trim()) return;
    try {
      await call(`/threads/${id}/messages`, { method: 'POST', body: { text: input.value } });
      input.value = '';
      err.hidden = true;
      draw((await call(`/threads/${id}`)).messages);
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
}

// ── 길 안내 ──
function route() {
  clearInterval(pollTimer);
  const [, page, id] = location.hash.split('/');
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on',
    a.dataset.nav === (page === 'new' ? 'new' : page === 'chats' || page === 'chat' ? 'chats' : page ? '' : 'home')));
  window.scrollTo(0, 0);
  if (page === 'new') return newItem();
  if (page === 'item' && id) return item(id);
  if (page === 'edit' && id) return editItem(id);
  if (page === 'chats') return chats();
  if (page === 'chat' && id) return chat(id);
  return home();
}
window.addEventListener('hashchange', route);
me();
route();
