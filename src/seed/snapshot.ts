import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createPgliteDb, migrate } from "@/db/client";
import { SNAPSHOT_FILE } from "@/db/snapshotFile";
import { writeCardSeed, writeSeed } from "./write";

/**
 * Seeds both sample businesses once, at build time, and saves the finished database as one file.
 * Seeding takes about 10 seconds; opening the file takes about one, so nobody waits for a seed.
 */
export async function buildSnapshot(file = join(process.cwd(), SNAPSHOT_FILE)): Promise<{ bytes: number }> {
  const work = mkdtempSync(join(tmpdir(), "mise-snapshot-"));
  try {
    const { PGlite } = await import("@electric-sql/pglite");
    // Keep the write-ahead log small: it is most of the file otherwise, and a sandbox never needs it.
    const setup = new PGlite(work);
    await setup.waitReady;
    await setup.exec(`alter system set min_wal_size = '32MB'`);
    await setup.exec(`alter system set max_wal_size = '32MB'`);
    await setup.close();

    const db = await createPgliteDb(work);
    await migrate(db);
    await writeSeed(db);
    await writeCardSeed(db);
    await db.exec("analyze");
    await db.exec("checkpoint");
    await db.close();

    const done = new PGlite(work);
    await done.waitReady;
    const bytes = Buffer.from(await (await done.dumpDataDir("gzip")).arrayBuffer());
    await done.close();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    return { bytes: bytes.length };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
