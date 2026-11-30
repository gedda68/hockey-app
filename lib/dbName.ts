// lib/dbName.ts
// The ONE place the application database name is decided. Everything that opens a database goes through
// dbName() (or getDatabase() in lib/mongodb.ts), so a different DB_NAME in .env really does move the
// whole app. Kept dependency-free so it is safe to import anywhere and unaffected by test mocks.
//
// Training site: APP_MODE=training. It must use its own database, so a training site can never read or change
// live records. The database name has to say so ("training" or "sandbox"), otherwise the app refuses to open one.

export const DEFAULT_DB_NAME = "hockey-app";

export const isTrainingMode = (): boolean => process.env.APP_MODE?.trim().toLowerCase() === "training";
export const isTrainingDbName = (name: string): boolean => /(training|sandbox)/i.test(name);

/** Why this database can't be used for a training site, or null when it is fine. */
export function trainingDbProblem(name: string): string | null {
  if (name === DEFAULT_DB_NAME) return `"${name}" is the live database name. A training site needs its own database.`;
  return isTrainingDbName(name) ? null : `"${name}" doesn't say training or sandbox. Name the training database something like "hockey-app-training".`;
}

export function dbName(): string {
  const name = process.env.DB_NAME?.trim() || DEFAULT_DB_NAME;
  if (isTrainingMode()) {
    const problem = trainingDbProblem(name);
    if (problem) throw new Error(`APP_MODE=training refused to start: ${problem}`);
  }
  return name;
}
