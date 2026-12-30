// Scans tracked and staged files, plus unpushed commits, for secrets, personal data and AI attribution.
// Extra private patterns (one regex per line) can live in the git-ignored .private-patterns file.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });

const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bpostgres(?:ql)?:\/\/[^:\s"'<]+:(?!password@|postgres@)[^@\s"'<]+@(?!localhost|127\.0\.0\.1)/,
];
const privatePatterns = existsSync(".private-patterns")
  ? readFileSync(".private-patterns", "utf8")
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => new RegExp(line, "i"))
  : [];
const forbiddenPaths =
  /(^|\/)(website-prompt\.md|references\/|uploads\/|\.data\/|\.env(?!\.example)|\.private-patterns)|\.(pem|dump|sqlite)$/;
const attribution = /co-authored-by|generated with|claude\.ai|noreply@anthropic/i;

const problems = [];
const check = (label, text) => {
  for (const pattern of [...secretPatterns, ...privatePatterns]) {
    if (pattern.test(text)) problems.push(`${label}: matches ${pattern}`);
  }
};

for (const file of git("ls-files", "-z").split("\0").filter(Boolean)) {
  if (forbiddenPaths.test(file)) problems.push(`${file}: must not be committed`);
  let content;
  try {
    content = git("show", `:${file}`);
  } catch {
    continue;
  }
  if (!content.includes("\0")) check(file, content);
}

let hasCommits = true;
try {
  execFileSync("git", ["rev-parse", "HEAD"], { stdio: "ignore" });
} catch {
  hasCommits = false;
}
if (hasCommits) {
  const unpushed = git("log", "HEAD", "--not", "--remotes", "--format=full", "-p", "--no-color");
  check("unpushed commits", unpushed);
  const messages = git("log", "HEAD", "--not", "--remotes", "--format=%an <%ae>%n%cn <%ce>%n%B");
  if (attribution.test(messages)) problems.push("unpushed commits: AI attribution in a message");
  for (const email of messages.match(/<[^>]+@[^>]+>/g) ?? []) {
    if (!email.endsWith("@users.noreply.github.com>")) problems.push("unpushed commits: author or committer is not a noreply address");
  }
}

if (problems.length) {
  console.error([...new Set(problems)].join("\n"));
  process.exit(1);
}
console.log("Scan clean: no secrets, personal data or attribution found.");
