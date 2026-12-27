import type { QueryResult, QueryResultRow } from 'pg';

export function sql<T extends QueryResultRow = QueryResultRow>(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<QueryResult<T>>;
export function closeDb(): Promise<void>;
export function normalizeConnectionString(value: string): string;
