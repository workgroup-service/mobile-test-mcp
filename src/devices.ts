import { execFileSync, spawnSync } from "node:child_process";
import { AppError } from "./errors.js";
import { DeviceInfo } from "./types.js";

function commandExists(cmd: string): boolean {
  const result = spawnSync("sh", ["-c", `command -v ${cmd}`], { stdio: "ignore" });
  return result.status === 0;
}

function parseAdbDevices(output: string): DeviceInfo[] {
  const devices: DeviceInfo[] = [];
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("List of devices")) {
      continue;
    }
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2 || parts[1] !== "device") {
      continue;
    }
    const udid = parts[0];
    const modelMatch = trimmed.match(/model:([^\s]+)/);
    const deviceMatch = trimmed.match(/device:([^\s]+)/);
    const deviceName = modelMatch?.[1] ?? deviceMatch?.[1] ?? udid;
    devices.push({ udid, deviceName });
  }
  return devices;
}

function parseXcrunDevices(output: string): DeviceInfo[] {
  const devices: DeviceInfo[] = [];
  const lines = output.split(/\r?\n/);
  let inDevicesSection = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("== Devices ==")) {
      inDevicesSection = true;
      continue;
    }
    if (trimmed.startsWith("==") && !trimmed.startsWith("== Devices ==")) {
      inDevicesSection = false;
    }
    if (!inDevicesSection) {
      continue;
    }
    if (!trimmed) {
      continue;
    }
    const match = trimmed.match(/^(.+?) \(([^)]+)\) \(([^)]+)\)/);
    if (!match) {
      continue;
    }
    const deviceName = match[1].trim();
    const udid = match[3].trim();
    if (trimmed.includes("Simulator")) {
      continue;
    }
    devices.push({ udid, deviceName });
  }
  return devices;
}

export function listDevices(): DeviceInfo[] {
  const hasAdb = commandExists("adb");
  const hasXcrun = commandExists("xcrun");

  if (!hasAdb || !hasXcrun) {
    const missing = [!hasAdb ? "adb" : null, !hasXcrun ? "xcrun" : null]
      .filter(Boolean)
      .join(", ");
    throw new AppError("ERR_DEPENDENCY_MISSING", `Missing dependency: ${missing}`);
  }

  let devices: DeviceInfo[] = [];
  try {
    const adbOutput = execFileSync("adb", ["devices", "-l"], { encoding: "utf8" });
    devices = devices.concat(parseAdbDevices(adbOutput));
  } catch (err) {
    throw new AppError("ERR_DEPENDENCY_MISSING", "Failed to run adb", String(err));
  }

  try {
    const xcrunOutput = execFileSync("xcrun", ["xctrace", "list", "devices"], {
      encoding: "utf8"
    });
    devices = devices.concat(parseXcrunDevices(xcrunOutput));
  } catch (err) {
    throw new AppError("ERR_DEPENDENCY_MISSING", "Failed to run xcrun", String(err));
  }

  return devices;
}
