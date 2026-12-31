import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { LocalError } from "./http.js";

// On Windows use the current user's DPAPI store. Only the operation is in
// the process command line. Both the secret and endpoint go over stdin.
function protect(input: string, operation: "Protect" | "Unprotect") {
  const command = `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$result=[Security.Cryptography.ProtectedData]::${operation}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Write([Convert]::ToBase64String($result))`;
  try {
    const exe = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    return execFileSync(exe, ["-NoProfile", "-NonInteractive", "-Command", command], {
      input,
      windowsHide: true,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 10000,
    }).trim();
  } catch {
    throw new LocalError("系统无法访问本机保存的密钥，请重新填写或使用环境配置。", 400);
  }
}

export function sealKey(baseUrl: string, key: string) {
  const raw = JSON.stringify({ baseUrl, key });
  // Outside Windows the settings file uses atomicWrite's owner-only mode.
  return process.platform === "win32" ? "dpapi:" + protect(Buffer.from(raw).toString("base64"), "Protect") : raw;
}

export function openKey(baseUrl: string, stored: string): string {
  const raw = stored.startsWith("dpapi:")
    ? Buffer.from(protect(stored.slice(6), "Unprotect"), "base64").toString("utf8")
    : stored;
  const saved = JSON.parse(raw);
  if (saved.baseUrl !== baseUrl || typeof saved.key !== "string" || !saved.key)
    throw new LocalError("请为此地址重新填写密钥");
  return saved.key;
}
