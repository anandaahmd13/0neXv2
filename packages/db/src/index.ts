import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export type Database = ReturnType<typeof createDatabase>["db"];

export function createDatabase(databaseUrl: string) {
  const client = postgres(databaseUrl, { max: 20, prepare: false });
  const db = drizzle(client, { schema });
  return { db, client };
}

export * from "./schema/index.js";
