import { closeSync, existsSync, fsyncSync, openSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

/** Windows readers can briefly deny replacement; retry only the same atomic filesystem operation. */
export function replaceSnapshot(source: string, destination: string, replace = renameSync): void {
  for (let attempt = 0; ; attempt++) {
    try {
      replace(source, destination);
      return;
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      if (attempt >= 3 || !["EPERM", "EBUSY", "EACCES"].includes(String(code))) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * 2 ** attempt);
    }
  }
}

export function atomicWrite(file: string, value: unknown): void {
  const temporary = file + "." + randomUUID() + ".tmp";
  let fd: number | undefined;
  try {
    fd = openSync(temporary, "wx", 0o600);
    writeFileSync(fd, JSON.stringify(value, null, 2), "utf8");
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    replaceSnapshot(temporary, file);
  } finally {
    if (fd !== undefined) closeSync(fd);
    try {
      if (existsSync(temporary)) unlinkSync(temporary);
    } catch {
      /* Preserve the original write error; an occupied temp file can be cleaned later. */
    }
  }
}
