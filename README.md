# disciplines

A vendor-neutral proof-of-quality workflow for coding agents. The MCP server
offers `review_proof`, which checks a structured lesson and returns a portable
`SKILL.md`. The Git gate rejects staged changes unless the proof is complete,
bound to those changes, and accompanied by the generated skill.

## What this does (and does not) enforce

The gate checks that the required fields are present and that the proof matches
the staged diff. It does **not** detect sloppy code, research sources, verify
claims, run the stated checks, or prove that a mistake is impossible to repeat.
An independent reviewer must assess the sources, remediation, prevention and
verification. Never submit secrets or sensitive code in a proof.

An MCP server cannot intercept changes made by arbitrary agents or force Git
hosts to reject them. A local Git hook is opt-in and can be bypassed. For an
enforced boundary, run the gate from a trusted installation in a required
server-side check, protect the check and its configuration from changes by the
agent, and require human review. This repository does not configure a hosted
check or authentication for you.

## Setup and MCP

Requires Node.js 22.12 or later and Git.

```sh
npm ci
npm test
npm run dev
```

The local Cloudflare Worker exposes Streamable HTTP at
`http://localhost:8787/mcp`. Configure any compatible MCP client with that URL.
The server supports the 2026-07-28 protocol and stateless 2025-era clients.
Browser-origin requests are rejected. Deploy with `npm run deploy` after
configuring Wrangler and a Cloudflare account. The endpoint has **no built-in
authentication**: restrict access using a trusted gateway or Cloudflare Access
before exposing it, and ensure the client supports your chosen authentication.
Do not use the public endpoint for confidential proofs.

The `review_proof` tool accepts the JSON object below and returns the skill text.
Use it as an agent instruction: before accepting a change, identify the mistake,
explain why it was wrong, research relevant standards, document the lesson and
specific remediation, prevention and verification steps, and produce the skill.
Use one or more HTTPS references with concrete takeaways. Each narrative field
and each step must contain at least 20 characters.

```json
{
  "changeDigest": "<64-character staged diff digest>",
  "skillName": "validate-input",
  "mistake": "The input was accepted without checking its shape.",
  "whyWrong": "Malformed input could bypass the intended validation.",
  "learned": "Validate input at the boundary before processing it.",
  "sources": [
    {
      "title": "Input validation guidance",
      "url": "https://example.com/validation",
      "takeaway": "Validate inputs at trusted boundaries."
    }
  ],
  "remediation": ["Added a schema for every input field."],
  "prevention": ["Require schema validation in the review checklist."],
  "verification": ["Added a test that rejects malformed input."]
}
```

Replace the example source and statements with actual research and evidence.
`skillName` must contain lowercase letters, digits and single hyphens, and must
be unique for each lesson. The tool does not store proofs or skills.

## Gate a change

In the repository being changed, use an absolute path to a trusted installation
of this project for `GATE`. Stage all changes to be reviewed first:

```sh
GATE=/absolute/path/to/disciplines/src/gate.js
git add <changed-files>
node "$GATE" digest validate-input
```

Copy the printed digest into `.disciplines/proof.json` using the schema above,
then stage it. The digest covers the complete staged diff, excluding only that
proof file and the generated skill for the chosen name. Generate and stage the
new skill (or save the identical text returned by `review_proof`):

```sh
git add .disciplines/proof.json
mkdir -p .disciplines/skills/validate-input
node "$GATE" render > .disciplines/skills/validate-input/SKILL.md
git add .disciplines/skills/validate-input/SKILL.md
node "$GATE" check
```

If staged changes change afterward, recompute the digest, update and stage the
proof, and regenerate and stage the skill. The gate reads the Git index, not
unstaged files. The skill must be a newly added file, and its content must match
the proof exactly. Each change needs a new lesson; earlier lessons remain
shareable in `.disciplines/skills/`.

To install an optional local pre-commit hook in the target repository, put the
following in `.git/hooks/pre-commit` with the actual absolute gate path, then
make the hook executable:

```sh
#!/bin/sh
exec node /absolute/path/to/disciplines/src/gate.js check
```

For CI, check out the proposed commit with its base commit available, and in an
isolated checkout prepare the index against the intended base (for example,
`git reset --soft "$BASE_COMMIT"`), then run `node "$GATE" check` using a
trusted installation outside the proposed changes. Require that check on the
protected branch. A check against a different base will produce a different
digest; merge queues or rebases must regenerate the proof for the actual diff.
