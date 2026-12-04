// 배포용 저장소: 글·대화는 Supabase 표에, 사진은 Supabase 사진 통(Storage)에 둔다.
// 추가 패키지 없이 Supabase 의 REST 주소를 fetch 로 부른다. 키는 서버에만 있다(화면에 보내지 않음).
const crypto = require('crypto');

const BUCKET = 'photos';

function createSupabaseStore({ url, key, fetchImpl = fetch }) {
  const base = url.replace(/\/$/, '');
  const auth = { apikey: key, Authorization: `Bearer ${key}` };
  const q = encodeURIComponent;
  const newId = () => crypto.randomBytes(5).toString('hex');

  async function rest(path, { method = 'GET', body, prefer } = {}) {
    const res = await fetchImpl(`${base}/rest/v1/${path}`, {
      method,
      headers: { ...auth, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} ${res.status}: ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  // 표의 칸 이름(snake_case)을 화면·서버가 쓰는 이름(camelCase)으로 바꾼다.
  const toItem = (r) => r && {
    id: r.id, title: r.title, story: r.story, wants: r.wants, deals: r.deals, seller: r.seller,
    sellerKey: r.seller_key, photoUrl: r.photo_url, at: Number(r.at), ...(r.example ? { example: true } : {}),
  };
  const toThread = (r) => r && {
    id: r.id, itemId: r.item_id, buyer: r.buyer, buyerKey: r.buyer_key, seller: r.seller, sellerKey: r.seller_key, at: Number(r.at),
  };
  const toMessage = (r) => ({ id: r.id, threadId: r.thread_id, from: r.from_role, text: r.text, at: Number(r.at) });

  const publicPrefix = `${base}/storage/v1/object/public/${BUCKET}/`;

  async function savePhoto(name, dataUrl) {
    const [, type, b64] = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.*)$/s);
    const file = `${name}.${type === 'jpeg' ? 'jpg' : type}`;
    const res = await fetchImpl(`${base}/storage/v1/object/${BUCKET}/${file}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': `image/${type}`, 'x-upsert': 'true' },
      body: Buffer.from(b64, 'base64'),
    });
    if (!res.ok) throw new Error(`Supabase 사진 올리기 ${res.status}: ${await res.text()}`);
    return publicPrefix + file;
  }

  // 올린 사진만 지운다(예시 글의 /seed/ 그림은 건드리지 않는다).
  async function removePhoto(photoUrl) {
    if (!photoUrl || !photoUrl.startsWith(publicPrefix)) return;
    await fetchImpl(`${base}/storage/v1/object/${BUCKET}/${photoUrl.slice(publicPrefix.length)}`, { method: 'DELETE', headers: auth });
  }

  const itemFields = (v) => ({ title: v.title, story: v.story, wants: v.wants, deals: v.deals, seller: v.seller });

  return {
    uploads: null,
    async listItems() {
      return (await rest('items?select=*&order=at.desc')).map(toItem);
    },
    async getItem(id) {
      return toItem((await rest(`items?select=*&id=eq.${q(id)}`))[0]);
    },
    async addItem(value, sellerKey) {
      const id = newId();
      const photo_url = await savePhoto(id, value.photo);
      const [row] = await rest('items', {
        method: 'POST', prefer: 'return=representation',
        body: { id, ...itemFields(value), seller_key: sellerKey, photo_url, at: Date.now() },
      });
      return toItem(row);
    },
    async updateItem(item, value) {
      const patch = itemFields(value);
      if (value.photo) {
        await removePhoto(item.photoUrl);
        patch.photo_url = await savePhoto(`${item.id}-${Date.now().toString(36)}`, value.photo);
      }
      const [row] = await rest(`items?id=eq.${q(item.id)}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return toItem(row);
    },
    // 대화방·메시지는 표에서 on delete cascade 로 함께 지워진다.
    async deleteItem(item) {
      await rest(`items?id=eq.${q(item.id)}`, { method: 'DELETE' });
      await removePhoto(item.photoUrl);
    },
    async openThread(item, buyerKey, buyer) {
      const found = await rest(`threads?select=*&item_id=eq.${q(item.id)}&buyer_key=eq.${q(buyerKey)}`);
      if (found[0]) return toThread(found[0]);
      const [row] = await rest('threads', {
        method: 'POST', prefer: 'return=representation',
        body: { id: newId(), item_id: item.id, buyer, buyer_key: buyerKey, seller: item.seller, seller_key: item.sellerKey, at: Date.now() },
      });
      return toThread(row);
    },
    async getThread(id) {
      return toThread((await rest(`threads?select=*&id=eq.${q(id)}`))[0]);
    },
    // 키는 isKey 로 영문·숫자·-·_ 만 허용되므로 or 필터에 그대로 넣어도 안전하다.
    async threadsOf(key) {
      return (await rest(`threads?select=*&or=(buyer_key.eq.${q(key)},seller_key.eq.${q(key)})`)).map(toThread);
    },
    async messagesOf(threadId) {
      return (await rest(`messages?select=*&thread_id=eq.${q(threadId)}&order=at.asc`)).map(toMessage);
    },
    async addMessage(threadId, from, text) {
      const [row] = await rest('messages', {
        method: 'POST', prefer: 'return=representation',
        body: { id: newId(), thread_id: threadId, from_role: from, text, at: Date.now() },
      });
      return toMessage(row);
    },
  };
}

module.exports = { createSupabaseStore, BUCKET };
