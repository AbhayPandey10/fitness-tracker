// Runs a private PostgreSQL just for this project, in .data/ on port 5433, separate from any other install.
// Usage: node scripts/db.mjs setup | start | stop
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PORT = "5433";
const root = resolve(".data");
const data = join(root, "pg");
const exe = process.platform === "win32" ? ".exe" : "";

function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = "C:/Program Files/PostgreSQL";
  if (process.platform === "win32" && existsSync(base)) {
    const version = readdirSync(base).map(Number).filter(Boolean).sort((a, b) => b - a)[0];
    if (version) return `${base}/${version}/bin`;
  }
  return "";
}
const tool = (name) => (findBin() ? join(findBin(), name + exe) : name);
const running = () => spawnSync(tool("pg_ctl"), ["status", "-D", data], { stdio: "ignore" }).status === 0;

function start() {
  if (!existsSync(join(data, "PG_VERSION"))) {
    console.error("No local database yet. Run: npm run db:setup");
    process.exit(1);
  }
  if (running()) return;
  const result = spawnSync(tool("pg_ctl"), ["start", "-w", "-D", data, "-l", join(root, "postgres.log"), "-o", `-p ${PORT} -c listen_addresses=127.0.0.1`], { stdio: "ignore" });
  if (result.status !== 0) {
    console.error("PostgreSQL did not start. See .data/postgres.log");
    process.exit(1);
  }
  console.log(`Local database running on port ${PORT}`);
}

function setup() {
  if (existsSync(".env") || existsSync(join(data, "PG_VERSION"))) {
    console.log("Local database or .env already exists, keeping both.");
    return start();
  }
  const password = randomBytes(18).toString("hex");
  const passwordFile = join(root, "password.tmp");
  mkdirSync(root, { recursive: true });
  writeFileSync(passwordFile, password);
  try {
    execFileSync(tool("initdb"), ["-D", data, "-U", "fitness", "-A", "scram-sha-256", `--pwfile=${passwordFile}`, "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
  } finally {
    rmSync(passwordFile, { force: true });
  }
  start();
  const env = { ...process.env, PGPASSWORD: password };
  for (const name of ["fitness", "fitness_test"]) {
    execFileSync(tool("createdb"), ["-h", "127.0.0.1", "-p", PORT, "-U", "fitness", name], { env });
  }
  const url = (name) => `postgresql://fitness:${password}@127.0.0.1:${PORT}/${name}`;
  writeFileSync(
    ".env",
    [`DATABASE_URL="${url("fitness")}"`, `TEST_DATABASE_URL="${url("fitness_test")}"`, `BETTER_AUTH_SECRET="${randomBytes(32).toString("base64")}"`, 'APP_HOSTS="localhost:3000,127.0.0.1:3000,192.168.*:3000"', 'APP_PROTOCOL="http"', ""].join("\n"),
  );
  console.log("Created the local database and .env");
}

const command = process.argv[2];
if (command === "setup") setup();
else if (command === "start") start();
else if (command === "stop") spawnSync(tool("pg_ctl"), ["stop", "-m", "fast", "-D", data], { stdio: "inherit" });
else {
  console.error("Usage: node scripts/db.mjs setup | start | stop");
  process.exit(1);
}
