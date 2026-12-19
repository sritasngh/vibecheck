import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/**
 * Thin client for the Hirist MCP (read-only, stateless HTTP).
 * One connection is reused per server process; it reconnects on failure.
 */

let clientPromise: Promise<Client> | null = null;

function config() {
  const url = process.env.HIRIST_MCP_URL ?? "https://www.hirist.com/hiristTechground/mcp";
  const key = process.env.HIRIST_MCP_KEY;
  if (!key) throw new Error("HIRIST_MCP_KEY is not set (see web/.env.example)");
  return { url, key };
}

async function connect(): Promise<Client> {
  const { url, key } = config();
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  const client = new Client({ name: "hirist-shortlister", version: "0.1.0" });
  await client.connect(transport);
  return client;
}

function getClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

export class HiristError extends Error {
  constructor(
    public tool: string,
    message: string,
  ) {
    super(`hirist.${tool}: ${message}`);
  }
}

/** Call a Hirist tool and parse its JSON text payload. */
export async function callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt++;
    try {
      const client = await getClient();
      const res = await client.callTool({ name, arguments: args });
      const content = (res.content ?? []) as Array<{ type: string; text?: string }>;
      const text = content.find((c) => c.type === "text")?.text ?? "";
      if (res.isError) throw new HiristError(name, text || "tool returned an error");
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new HiristError(name, `non-JSON response: ${text.slice(0, 200)}`);
      }
    } catch (err) {
      if (err instanceof HiristError || attempt >= 2) throw err;
      // Transport-level failure: drop the connection and retry once.
      clientPromise = null;
    }
  }
}
