type Args = {
  port: number;
  appiumPort: number;
  startAppium: boolean;
};

const DEFAULT_PORT = 3000;
const DEFAULT_APPIUM_PORT = 4723;

function readArgValue(argv: string[], flag: string): string | null {
  const index = argv.indexOf(flag);
  if (index === -1 || index + 1 >= argv.length) {
    return null;
  }
  return argv[index + 1];
}

function readBooleanArg(argv: string[], flag: string): boolean | null {
  const raw = readArgValue(argv, flag);
  if (raw === null) {
    return null;
  }
  if (raw.toLowerCase() === "true") {
    return true;
  }
  if (raw.toLowerCase() === "false") {
    return false;
  }
  throw new Error(`Invalid ${flag} (expected true|false)`);
}

export function parseArgs(argv: string[]): Args {
  const portRaw = readArgValue(argv, "--port");
  const appiumPortRaw = readArgValue(argv, "--appium-port");
  const hasNoStart = argv.includes("--no-start-appium");
  const startAppiumRaw = readBooleanArg(argv, "--start-appium");

  const port = portRaw ? Number(portRaw) : DEFAULT_PORT;
  const appiumPort = appiumPortRaw ? Number(appiumPortRaw) : DEFAULT_APPIUM_PORT;
  const startAppium = hasNoStart ? false : startAppiumRaw ?? true;

  if (!Number.isFinite(port) || port <= 0) {
    throw new Error("Invalid --port");
  }
  if (!Number.isFinite(appiumPort) || appiumPort <= 0) {
    throw new Error("Invalid --appium-port");
  }

  return { port, appiumPort, startAppium };
}
