// 글·대화를 data/db.json 한 파일에 담는다. 작은 모임용이라 DB 없이 파일로 충분하다.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const seed = require('./seed');
const { DEALS } = require('./rules');

function createStore(dir) {
  const dbFile = path.join(dir, 'db.json');
  const uploads = path.join(dir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });

  let db;
  if (fs.existsSync(dbFile)) db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  else db = { items: seed.items(), threads: [], messages: [] };
  // 받는 방식이 줄어든 뒤(기프티콘 뺌)에도 예전 글이 깨지지 않게 남은 방식만 둔다.
  for (const item of db.items) {
    item.deals = item.deals.filter((d) => DEALS.includes(d));
    if (item.deals.length === 0) item.deals = ['free'];
  }

  // 쓰는 도중 꺼져도 파일이 깨지지 않게 임시 파일에 쓰고 바꿔 끼운다.
  function save() {
    fs.writeFileSync(dbFile + '.tmp', JSON.stringify(db, null, 1));
    fs.renameSync(dbFile + '.tmp', dbFile);
  }
  save();

  const newId = () => crypto.randomBytes(5).toString('hex');

  function savePhoto(id, dataUrl) {
    const [, type, b64] = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.*)$/s);
    const ext = type === 'jpeg' ? 'jpg' : type;
    fs.writeFileSync(path.join(uploads, `${id}.${ext}`), Buffer.from(b64, 'base64'));
    return `/uploads/${id}.${ext}`;
  }

  // 올린 사진만 지운다(예시 글의 /seed/ 그림은 건드리지 않는다).
  function removePhoto(url) {
    if (!url || !url.startsWith('/uploads/')) return;
    fs.rmSync(path.join(uploads, path.basename(url)), { force: true });
  }

  return {
    uploads,
    listItems: () => [...db.items].sort((a, b) => b.at - a.at),
    getItem: (id) => db.items.find((i) => i.id === id),
    addItem(value, sellerKey) {
      const id = newId();
      const item = {
        id, title: value.title, story: value.story, wants: value.wants, deals: value.deals,
        seller: value.seller, sellerKey, photoUrl: savePhoto(id, value.photo), at: Date.now(),
      };
      db.items.push(item);
      save();
      return item;
    },
    updateItem(item, value) {
      Object.assign(item, {
        title: value.title, story: value.story, wants: value.wants, deals: value.deals, seller: value.seller,
      });
      // 사진을 바꾸면 이름을 새로 지어 브라우저가 예전 사진을 기억해 보여 주지 않게 한다.
      if (value.photo) {
        removePhoto(item.photoUrl);
        item.photoUrl = savePhoto(`${item.id}-${Date.now().toString(36)}`, value.photo);
      }
      save();
      return item;
    },
    deleteItem(item) {
      const threadIds = new Set(db.threads.filter((t) => t.itemId === item.id).map((t) => t.id));
      db.items = db.items.filter((i) => i.id !== item.id);
      db.threads = db.threads.filter((t) => !threadIds.has(t.id));
      db.messages = db.messages.filter((m) => !threadIds.has(m.threadId));
      removePhoto(item.photoUrl);
      save();
    },
    openThread(item, buyerKey, buyer) {
      let t = db.threads.find((x) => x.itemId === item.id && x.buyerKey === buyerKey);
      if (!t) {
        t = { id: newId(), itemId: item.id, buyer, buyerKey, seller: item.seller, sellerKey: item.sellerKey, at: Date.now() };
        db.threads.push(t);
        save();
      }
      return t;
    },
    getThread: (id) => db.threads.find((t) => t.id === id),
    threadsOf: (key) => db.threads.filter((t) => t.buyerKey === key || t.sellerKey === key),
    messagesOf: (threadId) => db.messages.filter((m) => m.threadId === threadId),
    addMessage(threadId, from, text) {
      const m = { id: newId(), threadId, from, text, at: Date.now() };
      db.messages.push(m);
      save();
      return m;
    },
  };
}

module.exports = { createStore };
