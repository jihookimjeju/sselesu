// 화면이 Firebase 를 부르는 곳(서버 대신). 화면 파일(app.js)은 여기 함수만 쓴다.
// 지킬 규칙(내 글만 고치기, 대화는 두 사람만, 현금 차단)은 firebase/firestore.rules 가 맡는다.
// 패키지를 설치하지 않으려고 Firebase 를 구글 주소(gstatic)에서 바로 불러온다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, query, orderBy, where, writeBatch, serverTimestamp, onSnapshot,
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const M = window.SSELESU_MODEL;
const cfg = (window.SSELESU_CONFIG || {}).firebase || {};
const ready = Boolean(cfg.apiKey && cfg.projectId);

let fs = null;
let userP = null;
if (ready) {
  const app = initializeApp(cfg);
  fs = getFirestore(app);
  const auth = getAuth(app);
  // 가입 없이 '익명 로그인'으로 이 브라우저를 한 사람으로 구분한다(브라우저에 기억됨).
  userP = new Promise((resolve, reject) => {
    const off = onAuthStateChanged(auth, (u) => {
      if (u) { off(); resolve(u); } else signInAnonymously(auth).catch((e) => { off(); reject(e); });
    });
  });
}

// Firebase 오류를 쉬운 말로 바꾼다.
function friendly(e) {
  const code = (e && e.code) || '';
  if (e && /[가-힣]/.test(e.message || '')) return e;
  // 보안 규칙이 막은 경우. 규칙을 콘솔에 게시하지 않았거나 옛 규칙이 남아 있어도 이 오류가 난다.
  if (code === 'permission-denied') return new Error('저장할 수 없는 내용이에요. 현금·계좌 이야기나 글자 수를 확인해 주세요. (permission-denied: Firebase 콘솔에 보안 규칙이 게시돼 있는지도 확인)');
  if (code === 'unavailable') return new Error('서버에 닿지 않아요. 잠시 뒤 다시 해 주세요.');
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') return new Error('Firebase 익명 로그인이 꺼져 있어요.');
  return new Error(`문제가 생겼어요. 잠시 뒤 다시 해 주세요. (${code || (e && e.message) || '알 수 없는 오류'})`);
}
async function uid() {
  if (!ready) throw new Error('아직 Firebase 설정이 안 됐어요. (public/config.js)');
  return (await userP).uid;
}
const guard = (fn) => async (...args) => {
  try { return await fn(...args); } catch (e) { console.error(e); throw friendly(e); }
};
const fail = (msg) => { throw new Error(msg); };

// 사진을 정해진 크기의 JPEG 로 다시 만든다(목록용 작은 사진 · 상세용 큰 사진).
function jpeg(dataUrl, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'));
    img.src = dataUrl;
  });
}

const itemRef = (id) => doc(fs, 'items', id);
const photoRef = (id) => doc(fs, 'photos', id);
const threadRef = (id) => doc(fs, 'threads', id);

async function fullPhoto(id) {
  if (id === M.EXAMPLE.id) return M.EXAMPLE.photoUrl;
  const p = await getDoc(photoRef(id));
  return p.exists() ? p.data().data : null;
}

async function itemTitles(ids) {
  const out = {};
  await Promise.all([...new Set(ids)].map(async (id) => {
    if (id === M.EXAMPLE.id) { out[id] = M.EXAMPLE; return; }
    const s = await getDoc(itemRef(id));
    out[id] = s.exists() ? { title: s.data().title, thumbUrl: s.data().thumb } : { title: '(지워진 물건)', thumbUrl: '' };
  }));
  return out;
}

window.SSELESU_DATA = {
  ready,

  listItems: guard(async () => {
    const me = await uid();
    const snap = await getDocs(query(collection(fs, 'items'), orderBy('at', 'desc')));
    return [...snap.docs.map((d) => M.toItem(d.id, d.data(), me)), M.EXAMPLE];
  }),

  fullPhoto: guard(fullPhoto),

  getItem: guard(async (id) => {
    if (id === M.EXAMPLE.id) return M.EXAMPLE;
    const me = await uid();
    const s = await getDoc(itemRef(id));
    if (!s.exists()) fail('없는 물건이에요.');
    const item = M.toItem(s.id, s.data(), me);
    item.photoUrl = (await fullPhoto(id)) || item.thumbUrl;
    return item;
  }),

  // old 가 있으면 고치기. 사진은 새로 고른 것(photoDataUrl)이 있을 때만 바꾼다.
  saveItem: guard(async (old, f, photoDataUrl) => {
    const me = await uid();
    const fields = {
      title: f.title.trim(), story: f.story.trim(), wants: (f.wants || '').trim(), seller: f.seller.trim(),
      deals: [...new Set(f.deals)],
    };
    const batch = writeBatch(fs);
    const ref = old ? itemRef(old.id) : doc(collection(fs, 'items'));
    if (photoDataUrl) {
      fields.thumb = await jpeg(photoDataUrl, 360, 0.7);
      batch.set(photoRef(ref.id), { data: await jpeg(photoDataUrl, 1000, 0.72) });
    }
    if (old) batch.update(ref, fields);
    else batch.set(ref, { ...fields, owner: me, at: serverTimestamp() });
    await batch.commit();
    return { id: ref.id };
  }),

  // 주인이 '바꾸기 완료'를 켜고 끈다. 완료된 물건에는 새 대화를 걸 수 없다(보안 규칙도 막는다).
  setDone: guard(async (id, done) => {
    await uid();
    const batch = writeBatch(fs);
    batch.update(itemRef(id), { done: Boolean(done) });
    await batch.commit();
  }),

  // 물건을 지우면 큰 사진과 그 물건의 대화방·메시지도 함께 지운다.
  deleteItem: guard(async (id) => {
    const me = await uid();
    const batch = writeBatch(fs);
    const threads = await getDocs(query(collection(fs, 'threads'), where('members', 'array-contains', me)));
    for (const t of threads.docs.filter((d) => d.data().itemId === id)) {
      const msgs = await getDocs(collection(t.ref, 'messages'));
      msgs.docs.forEach((m) => batch.delete(m.ref));
      batch.delete(t.ref);
    }
    batch.delete(photoRef(id));
    batch.delete(itemRef(id));
    await batch.commit();
  }),

  openThread: guard(async (itemId, f) => {
    if (itemId === M.EXAMPLE.id) fail('예시 글이라 대화를 걸 수 없어요. 다른 물건에서 해 보세요.');
    const me = await uid();
    const s = await getDoc(itemRef(itemId));
    if (!s.exists()) fail('없는 물건이에요.');
    const item = s.data();
    if (item.owner === me) fail('내가 올린 물건이에요.');
    if (item.done === true) fail('바꾸기가 끝난 물건이에요.');
    const tid = M.threadId(itemId, me);
    const tref = threadRef(tid);
    const text = M.dealPrefix(f.deal) + f.text.trim();
    const last = { text, at: serverTimestamp() };
    const batch = writeBatch(fs);
    if ((await getDoc(tref)).exists()) batch.update(tref, { last });
    else batch.set(tref, {
      itemId, buyer: f.name.trim(), buyerUid: me, seller: item.seller, sellerUid: item.owner,
      members: [me, item.owner], at: serverTimestamp(), last,
    });
    batch.set(doc(collection(tref, 'messages')), { from: me, text, at: serverTimestamp() });
    await batch.commit();
    return tid;
  }),

  myThreads: guard(async () => {
    const me = await uid();
    const snap = await getDocs(query(collection(fs, 'threads'), where('members', 'array-contains', me)));
    const list = snap.docs.map((d) => M.toThread(d.id, d.data(), me));
    const items = await itemTitles(list.map((t) => t.itemId));
    return M.sortThreads(list).map((t) => ({ ...t, itemTitle: items[t.itemId].title, itemPhoto: items[t.itemId].thumbUrl }));
  }),

  getThread: guard(async (id) => {
    const me = await uid();
    const s = await getDoc(threadRef(id));
    if (!s.exists() || !s.data().members.includes(me)) fail('없는 대화예요.');
    const t = M.toThread(s.id, s.data(), me);
    const items = await itemTitles([t.itemId]);
    return { ...t, itemTitle: items[t.itemId].title, itemPhoto: items[t.itemId].thumbUrl };
  }),

  // 새 메시지가 오면 바로 알려 준다(멈출 때는 돌려준 함수를 부른다).
  watchMessages(id, onChange, onError) {
    let off = () => {};
    let stopped = false;
    uid().then((me) => {
      if (stopped) return;
      off = onSnapshot(query(collection(threadRef(id), 'messages'), orderBy('at')), (snap) => {
        onChange(snap.docs.map((d) => ({ id: d.id, text: d.data().text, at: M.toMillis(d.data().at), mine: d.data().from === me })));
      }, (e) => onError(friendly(e)));
    }, (e) => onError(friendly(e)));
    return () => { stopped = true; off(); };
  },

  sendMessage: guard(async (id, text) => {
    const me = await uid();
    const t = text.trim();
    const batch = writeBatch(fs);
    batch.set(doc(collection(threadRef(id), 'messages')), { from: me, text: t, at: serverTimestamp() });
    batch.update(threadRef(id), { last: { text: t, at: serverTimestamp() } });
    await batch.commit();
  }),
};
