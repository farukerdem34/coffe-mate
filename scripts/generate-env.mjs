#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const GENERATED_KEYS = ["TOKEN_A", "TOKEN_B"];
const ENV_PATH = resolve(process.cwd(), ".env");
const force = process.argv.includes("--force");

function generateToken() {
  return randomBytes(32).toString("hex");
}

function parseEnvLines(content) {
  return content.split(/\r?\n/);
}

function upsertEnv(existingContent) {
  const lines = existingContent ? parseEnvLines(existingContent) : [];
  const updated = [];
  const seen = new Set();
  const changedKeys = [];
  const keptKeys = [];

  for (const line of lines) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!match || !GENERATED_KEYS.includes(match[1])) {
      updated.push(line);
      continue;
    }

    const key = match[1];
    const currentValue = match[2].trim();
    seen.add(key);

    if (force || currentValue === "") {
      updated.push(`${key}=${generateToken()}`);
      changedKeys.push(key);
    } else {
      updated.push(line);
      keptKeys.push(key);
    }
  }

  // Remove trailing empty lines before appending missing keys
  while (updated.length > 0 && updated[updated.length - 1] === "") {
    updated.pop();
  }

  for (const key of GENERATED_KEYS) {
    if (!seen.has(key)) {
      updated.push(`${key}=${generateToken()}`);
      changedKeys.push(key);
    }
  }

  return {
    content: `${updated.join("\n")}\n`,
    changedKeys,
    keptKeys,
  };
}

const existingContent = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, "utf8") : "";
const { content, changedKeys, keptKeys } = upsertEnv(existingContent);

writeFileSync(ENV_PATH, content, { encoding: "utf8", mode: 0o600 });

if (changedKeys.length > 0) {
  console.log(`Oluşturuldu (${ENV_PATH}): ${changedKeys.join(", ")}`);
}
if (keptKeys.length > 0) {
  console.log(
    `Mevcut değerler korundu: ${keptKeys.join(", ")} (yeniden üretmek için --force kullanın)`
  );
}
