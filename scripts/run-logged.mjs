#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const logFlag = args.indexOf("--log");
if (logFlag === -1 || !args[logFlag + 1]) {
  console.error("Usage: node scripts/run-logged.mjs --log <file> -- <command> [args...]");
  process.exit(2);
}

const logPath = path.resolve(args[logFlag + 1]);
const separator = args.indexOf("--");
const command = separator === -1 ? [] : args.slice(separator + 1);
if (!command.length) {
  console.error("Missing command after --");
  process.exit(2);
}

fs.mkdirSync(path.dirname(logPath), { recursive: true });
const log = fs.createWriteStream(logPath, { flags: "w" });

const child = spawn(command[0], command.slice(1), {
  stdio: ["inherit", "pipe", "pipe"],
  env: process.env,
  shell: false,
});

const write = (chunk, stream) => {
  stream.write(chunk);
  log.write(chunk);
};

child.stdout.on("data", (chunk) => write(chunk, process.stdout));
child.stderr.on("data", (chunk) => write(chunk, process.stderr));

child.on("error", (error) => {
  console.error(error);
  log.end();
  process.exit(1);
});

child.on("close", (code, signal) => {
  log.end(() => {
    if (signal) {
      process.exit(1);
    }
    process.exit(code ?? 1);
  });
});
