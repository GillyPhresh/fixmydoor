import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import test from "node:test";

test("incremental backup accepts a booking in DELETE mode and legacy SQL preserves newer bookings after migration", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "fmd-journal-"));
  const file = path.join(dir, "source.db");
  const db = new DatabaseSync(file);
  const reader = new DatabaseSync(file, { readOnly: true });
  const root = new URL("../prisma/migrations/", import.meta.url);
  const migrations = (await readdir(root, { withFileTypes: true }))
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  async function migrate(names) {
    for (const name of names) db.exec(await readFile(new URL(name + "/migration.sql", root), "utf8"));
  }
  const oldInsert = "INSERT INTO Booking(id,name,phone,email,address,repairType,updatedAt) VALUES(?, 'Test','','','','door',CURRENT_TIMESTAMP)";
  try {
    assert.equal(db.prepare("PRAGMA journal_mode=DELETE").get().journal_mode, "delete");
    await migrate(migrations.filter(name => name < "202611"));
    db.prepare(oldInsert).run("before");
    let wrote = false;
    const snapshot = path.join(dir, "snapshot.db");
    await backup(reader, snapshot, { rate: 1, progress() {
      if (!wrote) {
        db.prepare(oldInsert).run("during");
        wrote = true;
      }
    } });
    assert.ok(wrote);
    const restored = new DatabaseSync(snapshot, { readOnly: true });
    try {
      assert.deepEqual(restored.prepare("SELECT id FROM Booking ORDER BY id").all().map(row => row.id), ["before", "during"]);
      assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    } finally { restored.close(); }
    await migrate(migrations.filter(name => name >= "202611"));
    db.prepare(oldInsert).run("after-upgrade");
    db.prepare("UPDATE Booking SET serviceProvince='QC' WHERE id='after-upgrade'").run();
    db.prepare(oldInsert).run("after-code-rollback");
    assert.equal(db.prepare("SELECT count(*) AS n FROM Booking").get().n, 4);
    assert.equal(db.prepare("SELECT serviceProvince FROM Booking WHERE id='after-upgrade'").get().serviceProvince, "QC");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    reader.close();
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
