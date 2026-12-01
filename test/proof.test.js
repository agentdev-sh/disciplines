import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { proofSchema, renderSkill } from "../src/proof.js";
import worker from "../src/worker.js";

const gate = resolve("src/gate.js");
const proof = {
  changeDigest: "a".repeat(64),
  skillName: "validate-input",
  mistake: "The input was accepted without checking its shape.",
  whyWrong: "Malformed input could bypass the intended validation.",
  learned: "Validate input at the boundary before processing it.",
  sources: [{ title: "Validation guidance", url: "https://example.com/validation", takeaway: "Validate inputs at trusted boundaries." }],
  remediation: ["Added a schema for every input field."],
  prevention: ["Require schema validation in the review checklist."],
  verification: ["Added a test that rejects malformed input."]
};

test("proof requires every category and valid HTTPS sources", () => {
  assert.equal(proofSchema.safeParse(proof).success, true);
  for (const field of ["mistake", "whyWrong", "learned", "sources", "remediation", "prevention", "verification"]) {
    assert.equal(proofSchema.safeParse({ ...proof, [field]: undefined }).success, false, field);
  }
  assert.equal(proofSchema.safeParse({ ...proof, sources: [{ ...proof.sources[0], url: "not a url" }] }).success, false);
  assert.equal(proofSchema.safeParse({ ...proof, sources: [{ ...proof.sources[0], url: "http://example.com" }] }).success, false);
  assert.equal(proofSchema.safeParse({ ...proof, skillName: "../escape" }).success, false);
  assert.match(renderSkill(proof), /## Prevention\n- Require schema/);
});

async function mcp(method, params = {}) {
  const response = await worker.fetch(new Request("https://example.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2026-07-28", "MCP-Method": method, ...(params.name ? { "MCP-Name": params.name } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {}
    } } })
  }));
  assert.equal(response.status, 200);
  return response.json();
}

test("current MCP protocol lists and calls the proof tool", async () => {
  const discovery = await mcp("server/discover");
  assert.ok(discovery.result);
  const tools = await mcp("tools/list");
  assert.equal(tools.result.tools[0].name, "review_proof");
  const valid = await mcp("tools/call", { name: "review_proof", arguments: proof });
  assert.equal(valid.result.content[0].text, renderSkill(proof));
  const invalid = await mcp("tools/call", { name: "review_proof", arguments: { ...proof, prevention: [] } });
  assert.ok(invalid.error || invalid.result.isError);
  assert.equal((await worker.fetch(new Request("https://example.com/mcp", { headers: { Origin: "https://evil.example" } }))).status, 403);
});

test("gate checks the staged change, new skill and complete proof", () => {
  const dir = mkdtempSync(join(tmpdir(), "disciplines-test-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  const run = (...args) => spawnSync(process.execPath, [gate, ...args], { cwd: dir, encoding: "utf8" });
  try {
    git("init", "-q");
    writeFileSync(join(dir, "change.txt"), "initial change\n");
    git("add", "change.txt");
    assert.notEqual(run("check").status, 0);
    const changeDigest = run("digest", proof.skillName).stdout.trim();
    assert.match(changeDigest, /^[a-f0-9]{64}$/);
    git("config", "diff.noprefix", "true");
    git("config", "diff.ignoreSubmodules", "all");
    assert.equal(run("digest", proof.skillName).stdout.trim(), changeDigest);
    const stagedProof = { ...proof, changeDigest };
    mkdirSync(join(dir, ".disciplines", "skills", proof.skillName), { recursive: true });
    writeFileSync(join(dir, ".disciplines", "proof.json"), JSON.stringify(stagedProof));
    git("add", ".disciplines/proof.json");
    const skill = run("render");
    assert.equal(skill.status, 0);
    writeFileSync(join(dir, ".disciplines", "skills", proof.skillName, "SKILL.md"), skill.stdout);
    git("add", ".disciplines/skills");
    assert.equal(run("check").status, 0);
    const proofBlob = git("hash-object", "-w", "--", ".disciplines/proof.json").toString().trim();
    git("update-index", "--cacheinfo", `120000,${proofBlob},.disciplines/proof.json`);
    assert.notEqual(run("check").status, 0);
    git("add", ".disciplines/proof.json");
    const skillBlob = git("hash-object", "-w", "--", ".disciplines/skills/validate-input/SKILL.md").toString().trim();
    git("update-index", "--cacheinfo", `120000,${skillBlob},.disciplines/skills/validate-input/SKILL.md`);
    assert.notEqual(run("check").status, 0);
    git("add", ".disciplines/skills");
    git("update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},submodule`);
    assert.notEqual(run("check").status, 0);
    git("update-index", "--force-remove", "submodule");
    assert.equal(run("check").status, 0);
    writeFileSync(join(dir, "change.txt"), "different change\n");
    git("add", "change.txt");
    assert.notEqual(run("check").status, 0);
    writeFileSync(join(dir, "change.txt"), "initial change\n");
    git("add", "change.txt");
    writeFileSync(join(dir, ".disciplines", "skills", proof.skillName, "SKILL.md"), "tampered\n");
    git("add", ".disciplines/skills");
    assert.notEqual(run("check").status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
