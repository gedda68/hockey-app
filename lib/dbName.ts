// lib/dbName.ts
// The ONE place the application database name is decided. Everything that opens a database goes through
// dbName() (or getDatabase() in lib/mongodb.ts), so a different DB_NAME in .env really does move the
// whole app. Kept dependency-free so it is safe to import anywhere and unaffected by test mocks.

export const DEFAULT_DB_NAME = "hockey-app";

export function dbName(): string {
  return process.env.DB_NAME?.trim() || DEFAULT_DB_NAME;
}
