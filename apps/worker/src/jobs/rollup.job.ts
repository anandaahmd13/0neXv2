import { sql } from "drizzle-orm";
import { dailyUsageRollups, usageRequests, type Database } from "@gateway/db";

export async function rollupUsage(db: Database) {
  await db.execute(sql`
    insert into ${dailyUsageRollups} (user_id, day, requests, tokens)
    select k.user_id, date_trunc('day', u.created_at), count(*), sum(u.input_tokens + u.output_tokens)
    from ${usageRequests} u join api_keys k on k.id = u.key_id
    where u.created_at >= date_trunc('day', now())
    group by k.user_id, date_trunc('day', u.created_at)
    on conflict (user_id, day) do update set requests = excluded.requests, tokens = excluded.tokens
  `);
}
