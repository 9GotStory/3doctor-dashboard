/** `migrations`: the SQL of every migration, in order. Returns one line per broken rule. */
export function findSchemaFailures(migrations: readonly string[]): string[];
