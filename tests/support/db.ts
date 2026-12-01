import { createPgliteDb, migrate, type Db } from "../../src/db/client";

export async function freshDb(): Promise<Db> {
  const db = await createPgliteDb();
  await migrate(db);
  return db;
}

export async function makeBusiness(db: Db, name: string, userId: string, tz = "America/Chicago") {
  const [b] = await db.query<{ id: string }>(`insert into businesses(name, timezone) values ($1, $2) returning id`, [name, tz]);
  await db.query(`insert into auth.users(id) values ($1) on conflict do nothing`, [userId]);
  await db.query(`insert into memberships(business_id, user_id) values ($1, $2)`, [b!.id, userId]);
  return b!.id;
}
