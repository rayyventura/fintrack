import "server-only";
import { TOOLS, ToolError, toolContext, toolsFor } from "./tools";

/**
 * Minimal MCP server over Streamable HTTP (JSON responses, no SSE, stateless).
 * Implements initialize, ping, tools/list and tools/call.
 */

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "fintrack", title: "fintrack", version: "1.0.0" };
const INSTRUCTIONS =
  "fintrack is the user's personal finance tracker (EUR, Portugal). Call get_overview first to learn today's date and account names. " +
  "When the user mentions spending or receiving money, record it with add_transaction and always set the category yourself: " +
  "infer it from the merchant and the context of the message (what was bought, where, why), choosing the closest of the user's own categories. " +
  "If add_transaction comes back with needs_category, pick from category_options and call set_category straight away. " +
  "For salaries, rent and subscriptions that repeat, use add_recurring. For monthly spending limits use set_budget; if no category fits, create one with create_category first. Confirm what you recorded, including the category, in the user's language, so they can correct it.";

type Id = string | number | null;
interface RpcRequest {
  jsonrpc: "2.0";
  id?: Id;
  method: string;
  params?: Record<string, unknown>;
}

const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0" as const, id, result });
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0" as const, id, error: { code, message } });

export async function handleRpc(msg: unknown, userId: string): Promise<object | null> {
  if (!msg || typeof msg !== "object" || (msg as RpcRequest).jsonrpc !== "2.0" || typeof (msg as RpcRequest).method !== "string") {
    return fail(null, -32600, "Invalid Request");
  }
  const req = msg as RpcRequest;
  const isNotification = req.id === undefined;
  if (isNotification) return null; // notifications/initialized, notifications/cancelled, ...
  const id = req.id ?? null;

  switch (req.method) {
    case "initialize": {
      const asked = typeof req.params?.protocolVersion === "string" ? req.params.protocolVersion : SUPPORTED[0];
      return ok(id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: (await toolsFor(userId)).map(({ name, title, description, inputSchema, annotations }) => ({
          name,
          title,
          description,
          inputSchema,
          annotations: { title, openWorldHint: false, ...annotations },
        })),
      });
    case "tools/call": {
      const name = req.params?.name;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${String(name)}`);
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      if (typeof args !== "object" || Array.isArray(args)) return fail(id, -32602, "arguments must be an object");
      try {
        const result = await tool.run(await toolContext(userId), args);
        return ok(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false });
      } catch (err) {
        // Input problems go back to the model as tool errors it can read and fix.
        const text = err instanceof ToolError ? err.message : "Something went wrong on the fintrack server.";
        if (!(err instanceof ToolError)) console.error(`[mcp] ${tool.name} failed`, err);
        return ok(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${req.method}`);
  }
}
