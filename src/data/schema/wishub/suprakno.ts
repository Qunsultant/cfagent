/** suprakno schema — wishub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via doors. */
import {
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const masMemory = sqliteTable("mas_memory", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});
