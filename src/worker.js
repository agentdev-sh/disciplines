import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { proofSchema, renderSkill } from "./proof.js";

function createServer() {
  const server = new McpServer({ name: "disciplines", version: "1.0.0" });
  server.registerTool("review_proof", {
    description: "Validate a proof-of-quality and generate a shareable SKILL.md. This checks completeness, not the truth of claims.",
    inputSchema: proofSchema
  }, async input => {
    const proof = proofSchema.parse(input);
    return {
      content: [{ type: "text", text: renderSkill(proof) }]
    };
  });
  return server;
}

const handler = createMcpHandler(createServer);

export default {
  fetch(request) {
    if (new URL(request.url).pathname !== "/mcp") return new Response("Not found", { status: 404 });
    if (request.headers.has("Origin")) return new Response("Browser origins are not supported", { status: 403 });
    return handler.fetch(request);
  }
};
