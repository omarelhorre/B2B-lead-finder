import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";

/** Read a CSV into header-keyed rows. Missing/empty file -> []. */
export function readCsvRows(filePath: string): Record<string, string>[] {
  if (!existsSync(filePath)) return [];
  const content = readFileSync(filePath, "utf8");
  if (!content.trim()) return [];
  return parse(content, { columns: true, trim: true, skip_empty_lines: true, bom: true }) as Record<string, string>[];
}

/**
 * Write rows to `filePath` with a header, atomically (temp file + rename) so a
 * crash mid-write can't corrupt the source-of-truth CSV. Creates parent dirs.
 */
export function writeCsvAtomic(
  filePath: string,
  columns: readonly string[],
  rows: readonly Record<string, unknown>[],
): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const output = stringify(rows as Record<string, unknown>[], { header: true, columns: [...columns] });
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, output, "utf8");
  renameSync(tmp, filePath);
}
