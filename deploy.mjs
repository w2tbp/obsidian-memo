import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

// 默认目标目录（vault 的插件目录），也可用命令行参数覆盖：npm run deploy -- <dir>
const TARGET_DIR = "";

const FILES = ["main.js", "manifest.json", "styles.css"];

const target = process.argv[2] || TARGET_DIR;
if (!target) {
  console.error(
    "请传入插件目录：npm run deploy -- <vault>/.obsidian/plugins/obsidian-memo"
  );
  process.exit(1);
}

execSync("npm run build", { stdio: "inherit" });

mkdirSync(target, { recursive: true });
for (const file of FILES) {
  if (!existsSync(file)) {
    console.error(`缺少构建产物：${file}`);
    process.exit(1);
  }
  cpSync(file, path.join(target, file));
}
console.log(`已部署 ${FILES.join("、")} → ${target}`);
