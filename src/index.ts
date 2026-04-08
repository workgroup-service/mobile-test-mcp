import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { randomUUID } from "node:crypto";
import { mkdirSync, createWriteStream } from "node:fs";
import { join } from "node:path";
import { spawn, ChildProcessWithoutNullStreams } from "node:child_process";
import { parseArgs } from "./args.js";
import { listDevices } from "./devices.js";
import { createAppiumClient } from "./appium.js";
import { toToolError, toToolResult } from "./responses.js";
import { Direction, PlatformName, ScrollAmount, Selector, SwipeDistance } from "./types.js";

const args = parseArgs(process.argv.slice(2));
const appium = createAppiumClient(args.appiumPort);

const sessionRegistry = new Map<string, PlatformName>();

const server = new McpServer({
  name: "mobile-test-mcp",
  version: "0.1.0"
});

const selectorSchema = z.object({
  using: z.enum(["id", "accessibility id", "xpath", "class name", "text"]),
  value: z.string()
});

const directionSchema = z.enum(["up", "down", "left", "right"]) as z.ZodType<Direction>;
const swipeDistanceSchema = z.enum(["short", "medium", "long"]) as z.ZodType<SwipeDistance>;
const scrollAmountSchema = z.enum(["small", "medium", "large"]) as z.ZodType<ScrollAmount>;

function requireSession(sessionId: string): PlatformName {
  const platform = sessionRegistry.get(sessionId);
  if (!platform) {
    throw new AppError("ERR_SESSION_NOT_FOUND", "Unknown sessionId");
  }
  return platform;
}

server.tool("listDevices", async () => {
  try {
    const devices = listDevices();
    return toToolResult({ devices });
  } catch (err) {
    return toToolError(err);
  }
});

server.tool(
  "startSession",
  {
    udid: z.string(),
    platformName: z.enum(["android", "ios"]) as z.ZodType<PlatformName>,
    automationName: z.string().optional(),
    newCommandTimeout: z.number().int().min(0).optional()
  },
  async ({ udid, platformName, automationName, newCommandTimeout }) => {
    try {
      const sessionId = await appium.createSession(
        udid,
        platformName,
        automationName,
        newCommandTimeout
      );
      sessionRegistry.set(sessionId, platformName);
      return toToolResult({ sessionId });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "endSession",
  {
    sessionId: z.string()
  },
  async ({ sessionId }) => {
    try {
      requireSession(sessionId);
      await appium.deleteSession(sessionId);
      sessionRegistry.delete(sessionId);
      return toToolResult({ ended: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "launchApp",
  {
    sessionId: z.string(),
    appId: z.string()
  },
  async ({ sessionId, appId }) => {
    try {
      const platform = requireSession(sessionId);
      await appium.activateApp(sessionId, platform, appId);
      return toToolResult({ launched: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "getPageSource",
  {
    sessionId: z.string()
  },
  async ({ sessionId }) => {
    try {
      requireSession(sessionId);
      const xml = await appium.getPageSource(sessionId);
      return toToolResult({ xml });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "findElements",
  {
    sessionId: z.string(),
    selector: selectorSchema
  },
  async ({ sessionId, selector }) => {
    try {
      requireSession(sessionId);
      const elements = await appium.findElements(sessionId, selector as Selector);
      return toToolResult({ elements });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "tap",
  {
    sessionId: z.string(),
    target: z.object({ elementId: z.string() })
  },
  async ({ sessionId, target }) => {
    try {
      requireSession(sessionId);
      await appium.tapElement(sessionId, target.elementId);
      return toToolResult({ tapped: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "input",
  {
    sessionId: z.string(),
    target: z.object({ elementId: z.string() }),
    text: z.string()
  },
  async ({ sessionId, target, text }) => {
    try {
      requireSession(sessionId);
      await appium.inputText(sessionId, target.elementId, text);
      return toToolResult({ input: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "swipe",
  {
    sessionId: z.string(),
    target: z.object({ elementId: z.string() }),
    direction: directionSchema,
    distance: swipeDistanceSchema
  },
  async ({ sessionId, target, direction, distance }) => {
    try {
      requireSession(sessionId);
      await appium.swipeElement(sessionId, target.elementId, direction, distance);
      return toToolResult({ swiped: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

server.tool(
  "scroll",
  {
    sessionId: z.string(),
    target: z.object({ elementId: z.string() }),
    direction: directionSchema,
    amount: scrollAmountSchema
  },
  async ({ sessionId, target, direction, amount }) => {
    try {
      requireSession(sessionId);
      await appium.scrollElement(sessionId, target.elementId, direction, amount);
      return toToolResult({ scrolled: true });
    } catch (err) {
      return toToolError(err);
    }
  }
);

const app = express();
app.use(express.json({ limit: "2mb" }));

const logsDir = join(process.cwd(), "logs");
mkdirSync(logsDir, { recursive: true });
const mcpTimestamp = new Date().toISOString().replace(/[:.]/g, "-");
const mcpLogPath = join(logsDir, `mcp-${mcpTimestamp}.log`);
const mcpLogStream = createWriteStream(mcpLogPath, { flags: "a" });

function writeLog(line: string) {
  const stamp = new Date().toISOString();
  mcpLogStream.write(`[${stamp}] ${line}\n`);
}

const baseLog = console.log.bind(console);
const baseError = console.error.bind(console);
console.log = (...args: unknown[]) => {
  writeLog(args.map(String).join(" "));
  baseLog(...args);
};
console.error = (...args: unknown[]) => {
  writeLog(args.map(String).join(" "));
  baseError(...args);
};

let appiumProcess: ChildProcessWithoutNullStreams | null = null;

function startAppium(port: number) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const logPath = join(logsDir, `appium-${timestamp}.log`);
  const logStream = createWriteStream(logPath, { flags: "a" });
  const appiumCmd = join(process.cwd(), "node_modules", ".bin", "appium");

  appiumProcess = spawn(appiumCmd, ["--port", String(port)], {
    stdio: ["ignore", "pipe", "pipe"]
  });

  appiumProcess.stdout.pipe(logStream);
  appiumProcess.stderr.pipe(logStream);

  appiumProcess.on("exit", (code, signal) => {
    logStream.write(`\\n[appium] exited code=${code} signal=${signal}\\n`);
  });

  console.log(`Appium started on port ${port}`);
  console.log(`Appium logs: ${logPath}`);
}

function stopAppium() {
  if (!appiumProcess) {
    return;
  }
  appiumProcess.kill("SIGTERM");
  appiumProcess = null;
}

const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: () => randomUUID()
});

await server.connect(transport);

app.post("/mcp", async (req, res) => {
  await transport.handleRequest(req, res, req.body);
});

app.listen(args.port, () => {
  console.log(`MCP server listening on port ${args.port}`);
  console.log(`Appium host: http://localhost:${args.appiumPort}`);
  console.log(`MCP logs: ${mcpLogPath}`);
  if (args.startAppium) {
    startAppium(args.appiumPort);
  }
});

process.on("SIGINT", () => {
  stopAppium();
  process.exit(0);
});

process.on("SIGTERM", () => {
  stopAppium();
  process.exit(0);
});
