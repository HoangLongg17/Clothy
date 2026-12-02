import { spawn, execFileSync } from "node:child_process";

const env = { ...process.env, FIREBASE_PROJECT_ID: "demo-clothy", NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-clothy" };
execFileSync(process.execPath, ["scripts/demo-accounts.mjs"], { env, stdio:"inherit" });
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1"], { env, stdio:"inherit" });
child.on("error", (err) => { console.error(err.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 0; });
