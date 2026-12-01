import { z } from "zod";

const text = z.string().trim().min(20).max(4000);
const items = z.array(text).min(1).max(20);

export const proofSchema = z.object({
  changeDigest: z.string().regex(/^[a-f0-9]{64}$/),
  skillName: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64),
  mistake: text,
  whyWrong: text,
  learned: text,
  sources: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    url: z.string().max(2048).url().refine(value => URL.canParse(value) && new URL(value).protocol === "https:", "Must be an HTTPS URL"),
    takeaway: text
  }).strict()).min(1).max(20),
  remediation: items,
  prevention: items,
  verification: items
}).strict();

export function renderSkill(proof) {
  const list = values => values.map(value => `- ${value.replace(/\n/g, "\n  ")}`).join("\n");
  return `---
name: ${proof.skillName}
description: Reusable lesson from a proof-of-quality review.
---

# ${proof.skillName}

## Mistake
${proof.mistake}

## Why it was wrong
${proof.whyWrong}

## What was learned
${proof.learned}

## References
${proof.sources.map(source => `- ${source.title}: ${source.url}\n  ${source.takeaway.replace(/\n/g, "\n  ")}`).join("\n")}

## Remediation
${list(proof.remediation)}

## Prevention
${list(proof.prevention)}

## Verification
${list(proof.verification)}
`;
}
