#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { proofSchema, renderSkill } from "./proof.js";

const proofPath = ".disciplines/proof.json";
const git = (...args) => execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

function stagedProof() {
  requireRegularFile(proofPath);
  return proofSchema.parse(JSON.parse(git("show", `:${proofPath}`).toString("utf8")));
}

function requireRegularFile(path) {
  const entry = git("ls-files", "--stage", "--", path).toString("utf8");
  if (!/^100(644|755) [a-f0-9]+ 0\t/.test(entry)) throw new Error(`${path} must be a staged regular file.`);
}

function skillPath(name) {
  return `.disciplines/skills/${name}/SKILL.md`;
}

function digest(name) {
  const diff = git("diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-ext-diff", "--no-renames", "--no-relative", "--ignore-submodules=none", "-O", "/dev/null", "--", ".", `:(exclude)${proofPath}`, `:(exclude)${skillPath(name)}`);
  if (!diff.length) throw new Error("No staged changes to review.");
  const hash = createHash("sha256").update(diff);
  const entries = diff.toString("latin1").split("\0");
  for (let i = 0; i < entries.length - 1; i += 2) {
    const match = /^:\d{6} (\d{6}) [a-f0-9]+ ([a-f0-9]+) [A-Z]$/.exec(entries[i]);
    if (!match) throw new Error("Unexpected staged diff format.");
    if (match[1] !== "000000" && match[1] !== "160000") {
      const content = git("cat-file", "blob", match[2]);
      hash.update(`${content.length}\0`).update(content);
    }
  }
  return hash.digest("hex");
}

try {
  process.chdir(git("rev-parse", "--show-toplevel").toString("utf8").trim());
  const [command, name] = process.argv.slice(2);
  if (command === "digest") {
    if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) throw new Error("Provide a valid skill name.");
    console.log(digest(name));
  } else if (command === "render") {
    process.stdout.write(renderSkill(stagedProof()));
  } else if (command === "check") {
    const proof = stagedProof();
    const path = skillPath(proof.skillName);
    if (proof.changeDigest !== digest(proof.skillName)) throw new Error("Proof does not match the staged changes.");
    const added = git("diff", "--cached", "--name-only", "--diff-filter=A", "--no-renames", "--", path).toString("utf8").trim();
    if (added !== path) throw new Error("The generated skill must be a newly added staged file.");
    requireRegularFile(path);
    if (git("show", `:${path}`).toString("utf8") !== renderSkill(proof)) throw new Error("Staged skill does not match the proof.");
    console.log("Proof-of-quality gate passed. Claims still require independent review.");
  } else {
    throw new Error("Usage: node src/gate.js digest <skill-name> | render | check");
  }
} catch (error) {
  console.error(`Proof-of-quality gate rejected: ${error.message}`);
  process.exitCode = 1;
}
