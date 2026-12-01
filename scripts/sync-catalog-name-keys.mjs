import { FieldPath } from "firebase-admin/firestore";
import { searchKey } from "../src/lib/catalog-query.mjs";
import { catalogDb } from "../src/lib/server/firebase-admin.js";

// Imports made before prefix search may lack nameKey or have an older spelling.
// Read each batch inside its update transaction so a concurrent rename wins.
export async function syncCatalogNameKeys(db) {
  const base = db.collection("products").orderBy(FieldPath.documentId()).select("name", "nameKey").limit(100);
  let cursor;
  let updated = 0;
  while (true) {
    const query = cursor ? base.startAfter(cursor) : base;
    const page = await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(query);
      let changed = 0;
      for (const doc of snap.docs) {
        const name = doc.get("name");
        if (typeof name !== "string") continue;
        const key = searchKey(name);
        if (key === doc.get("nameKey")) continue;
        transaction.update(doc.ref, { nameKey: key });
        changed++;
      }
      return { size: snap.size, last: snap.docs.at(-1)?.id, changed };
    });
    updated += page.changed;
    if (page.size < 100) return updated;
    cursor = page.last;
  }
}

if (import.meta.main) {
  const db = catalogDb();
  try {
    const updated = await syncCatalogNameKeys(db);
    console.log(`Đã cập nhật khóa tìm kiếm của ${updated} sản phẩm trong ${db.projectId}.`);
  } finally {
    await db.terminate();
  }
}
