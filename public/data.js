// 화면이 Supabase 를 부르는 곳(서버 대신). 화면 파일(app.js)은 여기 함수만 쓴다.
// 표는 직접 못 건드리고, supabase/schema.sql 에 만든 함수(rpc)만 부른다. 지킬 규칙은 그 함수들이 맡는다.
(function (root) {
  const BUCKET = 'photos';

  function createData({ url, key, userKey, fetchImpl }) {
    const base = String(url || '').replace(/\/$/, '');
    const doFetch = fetchImpl || ((...a) => root.fetch(...a));
    const ready = Boolean(base && key);

    // 새 키(sb_publishable_…)는 apikey 머리말만, 예전 anon 키(eyJ…)는 Authorization 도 함께 보낸다.
    const auth = () => ({ apikey: key, ...(String(key).startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) });

    async function send(path, init) {
      if (!ready) throw new Error('아직 Supabase 설정이 안 됐어요. (public/config.js)');
      let res;
      try {
        res = await doFetch(base + path, { ...init, headers: { ...auth(), ...(init.headers || {}) } });
      } catch {
        throw new Error('서버에 닿지 않아요. 잠시 뒤 다시 해 주세요.');
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* 글자가 아닌 답 */ }
      if (!res.ok) {
        // 우리 함수가 낸 한국어 안내는 그대로, 그 밖의 오류는 쉬운 말로 바꾼다.
        const msg = data && (data.message || data.error);
        throw new Error(msg && /[가-힣]/.test(msg) ? msg : '문제가 생겼어요. 잠시 뒤 다시 해 주세요.');
      }
      return data;
    }

    const rpc = (name, args) => send(`/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}),
    });

    function photoSrc(p) {
      if (!p) return '';
      return p.startsWith('seed/') ? p : `${base}/storage/v1/object/public/${BUCKET}/${p}`;
    }
    const withPhoto = (i) => ({ ...i, photoUrl: photoSrc(i.photo) });
    const withItemPhoto = (t) => ({ ...t, itemPhoto: photoSrc(t.itemPhoto) });

    function randomName() {
      const b = new Uint8Array(12);
      root.crypto.getRandomValues(b);
      return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('') + '.jpg';
    }

    // 사진(data:image/jpeg;base64,…)을 사진 통에 올리고 파일 이름을 돌려준다.
    async function uploadPhoto(dataUrl) {
      const blob = await (await doFetch(dataUrl)).blob();
      const name = randomName();
      await send(`/storage/v1/object/${BUCKET}/${name}`, {
        method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob,
      });
      return name;
    }

    // 지운 글의 사진. 실패해도 글은 이미 지워졌으니 조용히 넘어간다.
    async function removePhoto(name) {
      if (!name) return;
      try { await send(`/storage/v1/object/${BUCKET}/${name}`, { method: 'DELETE' }); } catch { /* 넘어감 */ }
    }

    const k = () => userKey();

    return {
      ready,
      photoSrc,
      listItems: async () => (await rpc('list_items')).map(withPhoto),
      getItem: async (id) => withPhoto(await rpc('get_item', { p_id: id, p_key: k() })),
      // old 가 있으면 고치기. 사진은 새로 고른 것(photoDataUrl)이 있을 때만 올린다.
      async saveItem(old, f, photoDataUrl) {
        const photo = photoDataUrl ? await uploadPhoto(photoDataUrl) : null;
        return withPhoto(await rpc('save_item', {
          p_key: k(), p_title: f.title, p_story: f.story, p_wants: f.wants, p_deals: f.deals, p_seller: f.seller,
          p_photo: photo, p_id: old ? old.id : null,
        }));
      },
      async deleteItem(id) {
        const r = await rpc('delete_item', { p_id: id, p_key: k() });
        await removePhoto(r && r.photo);
      },
      openThread: (itemId, f) => rpc('open_thread', { p_item_id: itemId, p_key: k(), p_name: f.name, p_deal: f.deal, p_text: f.text }),
      myThreads: async () => (await rpc('my_threads', { p_key: k() })).map(withItemPhoto),
      getThread: async (id) => withItemPhoto(await rpc('get_thread', { p_id: id, p_key: k() })),
      sendMessage: (id, text) => rpc('send_message', { p_id: id, p_key: k(), p_text: text }),
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createData };
  else root.SSELESU_DATA = { createData };
})(globalThis);
