import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";

// stdout carries JSON-RPC – log to stderr only. The server exits once the client closes stdin.
serveStdio(createServer, {
  onerror: (error) => console.error("KRS Poland MCP Server error:", error),
});
console.error("KRS Poland MCP Server running on stdio");
