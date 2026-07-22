import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// The stall's complete configuration and live event state are kept in one
// versioned record. This makes each checkout an atomic compare-and-swap: order
// numbering, inventory, analytics, and customer displays always move together.
export const llposState = sqliteTable("llpos_state", {
  id: text("id").primaryKey(),
  value: text("value").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: integer("updated_at").notNull(),
});
