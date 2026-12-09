import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const parseEnvFile = (filePath: string) => {
  if (!existsSync(filePath)) return;

  for (const rawLine of readFileSync(filePath, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const exportPrefix = line.startsWith("export ") ? "export ".length : 0;
    const assignment = line.slice(exportPrefix);
    const separatorIndex = assignment.indexOf("=");
    if (separatorIndex <= 0) continue;

    const key = assignment.slice(0, separatorIndex).trim();
    let value = assignment.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
};

export const loadEnvLocal = () => {
  parseEnvFile(resolve(process.cwd(), ".env"));
  parseEnvFile(resolve(process.cwd(), ".env.local"));
};
