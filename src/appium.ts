import { AppError } from "./errors.js";
import { Direction, ElementInfo, PlatformName, ScrollAmount, Selector, SwipeDistance } from "./types.js";

const ELEMENT_KEY = "element-6066-11e4-a52e-4f735466cecf";

export type AppiumClient = {
  createSession: (
    udid: string,
    platformName: PlatformName,
    automationName?: string,
    newCommandTimeout?: number
  ) => Promise<string>;
  deleteSession: (sessionId: string) => Promise<void>;
  activateApp: (sessionId: string, platformName: PlatformName, appId: string) => Promise<void>;
  getPageSource: (sessionId: string) => Promise<string>;
  findElements: (sessionId: string, selector: Selector) => Promise<ElementInfo[]>;
  tapElement: (sessionId: string, elementId: string) => Promise<void>;
  inputText: (sessionId: string, elementId: string, text: string) => Promise<void>;
  swipeElement: (sessionId: string, elementId: string, direction: Direction, distance: SwipeDistance) => Promise<void>;
  scrollElement: (sessionId: string, elementId: string, direction: Direction, amount: ScrollAmount) => Promise<void>;
};

type Rect = { x: number; y: number; width: number; height: number };

export function createAppiumClient(appiumPort: number): AppiumClient {
  const baseUrl = `http://localhost:${appiumPort}`;

  async function request(method: string, path: string, body?: unknown) {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (err) {
      throw new AppError("ERR_APPIUM_CONNECTION", "Failed to reach Appium", String(err));
    }

    const text = await response.text();
    const json = text ? JSON.parse(text) : null;

    if (!response.ok) {
      const message = json?.value?.message ?? json?.message ?? response.statusText;
      throw new AppError("ERR_APPIUM_COMMAND", message, text);
    }

    return json;
  }

  function extractSessionId(payload: any): string | null {
    return payload?.value?.sessionId ?? payload?.sessionId ?? null;
  }

  function normalizeElementId(element: any): string | null {
    return element?.[ELEMENT_KEY] ?? element?.ELEMENT ?? null;
  }

  function mapTextSelector(selector: Selector): Selector {
    if (selector.using !== "text") {
      return selector;
    }
    const value = selector.value.replace(/"/g, "\\\"");
    const xpath = `//*[contains(@text, \"${value}\") or contains(@label, \"${value}\") or contains(@name, \"${value}\") or contains(@value, \"${value}\")]`;
    return { using: "xpath", value: xpath };
  }

  async function getAttribute(sessionId: string, elementId: string, name: string): Promise<string | null> {
    try {
      const payload = await request(
        "GET",
        `/session/${sessionId}/element/${elementId}/attribute/${encodeURIComponent(name)}`
      );
      return payload?.value ?? null;
    } catch {
      return null;
    }
  }

  async function getRect(sessionId: string, elementId: string): Promise<Rect | null> {
    try {
      const payload = await request("GET", `/session/${sessionId}/element/${elementId}/rect`);
      const rect = payload?.value;
      if (!rect) {
        return null;
      }
      return rect as Rect;
    } catch {
      return null;
    }
  }

  function boundsFromRect(rect: Rect): string {
    const x1 = Math.round(rect.x);
    const y1 = Math.round(rect.y);
    const x2 = Math.round(rect.x + rect.width);
    const y2 = Math.round(rect.y + rect.height);
    return `[${x1},${y1}][${x2},${y2}]`;
  }

  async function buildElementInfo(sessionId: string, elementId: string): Promise<ElementInfo> {
    const [text, resourceId, accessibilityId, className, rect] = await Promise.all([
      getAttribute(sessionId, elementId, "text"),
      getAttribute(sessionId, elementId, "resourceId"),
      getAttribute(sessionId, elementId, "content-desc"),
      getAttribute(sessionId, elementId, "class"),
      getRect(sessionId, elementId)
    ]);

    return {
      elementId,
      text: text ?? null,
      resourceId: resourceId ?? null,
      accessibilityId: accessibilityId ?? null,
      className: className ?? null,
      bounds: rect ? boundsFromRect(rect) : null
    };
  }

  function resolveSwipeFraction(distance: SwipeDistance): number {
    switch (distance) {
      case "short":
        return 0.3;
      case "medium":
        return 0.6;
      case "long":
        return 0.9;
      default:
        return 0.6;
    }
  }

  function resolveScrollFraction(amount: ScrollAmount): number {
    switch (amount) {
      case "small":
        return 0.2;
      case "medium":
        return 0.4;
      case "large":
        return 0.6;
      default:
        return 0.4;
    }
  }

  function computeSwipePoints(rect: Rect, direction: Direction, fraction: number) {
    const offset = (1 - fraction) / 2;
    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;

    if (direction === "up") {
      return {
        startX: centerX,
        startY: rect.y + rect.height * (1 - offset),
        endX: centerX,
        endY: rect.y + rect.height * offset
      };
    }

    if (direction === "down") {
      return {
        startX: centerX,
        startY: rect.y + rect.height * offset,
        endX: centerX,
        endY: rect.y + rect.height * (1 - offset)
      };
    }

    if (direction === "left") {
      return {
        startX: rect.x + rect.width * (1 - offset),
        startY: centerY,
        endX: rect.x + rect.width * offset,
        endY: centerY
      };
    }

    return {
      startX: rect.x + rect.width * offset,
      startY: centerY,
      endX: rect.x + rect.width * (1 - offset),
      endY: centerY
    };
  }

  async function performSwipe(sessionId: string, elementId: string, direction: Direction, fraction: number) {
    const rect = await getRect(sessionId, elementId);
    if (!rect) {
      throw new AppError("ERR_APPIUM_COMMAND", "Unable to get element bounds");
    }

    const { startX, startY, endX, endY } = computeSwipePoints(rect, direction, fraction);
    const payload = {
      actions: [
        {
          type: "pointer",
          id: "finger1",
          parameters: { pointerType: "touch" },
          actions: [
            { type: "pointerMove", duration: 0, x: Math.round(startX), y: Math.round(startY) },
            { type: "pointerDown", button: 0 },
            { type: "pointerMove", duration: 300, x: Math.round(endX), y: Math.round(endY) },
            { type: "pointerUp", button: 0 }
          ]
        }
      ]
    };

    await request("POST", `/session/${sessionId}/actions`, payload);
    await request("DELETE", `/session/${sessionId}/actions`);
  }

  return {
    async createSession(udid, platformName, automationName, newCommandTimeout) {
      const resolvedAutomation =
        automationName ?? (platformName === "android" ? "UIAutomator2" : "XCUITest");
      const timeoutValue = newCommandTimeout ?? 300;
      const payload = await request("POST", "/session", {
        capabilities: {
          alwaysMatch: {
            platformName: platformName === "android" ? "Android" : "iOS",
            "appium:udid": udid,
            "appium:automationName": resolvedAutomation,
            "appium:newCommandTimeout": timeoutValue
          }
        }
      });
      const sessionId = extractSessionId(payload);
      if (!sessionId) {
        throw new AppError("ERR_APPIUM_COMMAND", "Session ID missing", JSON.stringify(payload));
      }
      return sessionId;
    },

    async deleteSession(sessionId) {
      await request("DELETE", `/session/${sessionId}`);
    },

    async activateApp(sessionId, platformName, appId) {
      const args =
        platformName === "ios" ? [{ bundleId: appId }] : [{ appId }];
      await request("POST", `/session/${sessionId}/execute/sync`, {
        script: "mobile: activateApp",
        args
      });
    },

    async getPageSource(sessionId) {
      const payload = await request("GET", `/session/${sessionId}/source`);
      return payload?.value ?? "";
    },

    async findElements(sessionId, selector) {
      const resolved = mapTextSelector(selector);
      const payload = await request("POST", `/session/${sessionId}/elements`, {
        using: resolved.using,
        value: resolved.value
      });
      const elements = payload?.value ?? [];
      const elementIds = elements
        .map((element: any) => normalizeElementId(element))
        .filter((id: string | null) => Boolean(id));

      const infos: ElementInfo[] = [];
      for (const elementId of elementIds) {
        infos.push(await buildElementInfo(sessionId, elementId as string));
      }
      return infos;
    },

    async tapElement(sessionId, elementId) {
      await request("POST", `/session/${sessionId}/element/${elementId}/click`);
    },

    async inputText(sessionId, elementId, text) {
      await request("POST", `/session/${sessionId}/element/${elementId}/value`, {
        text,
        value: Array.from(text)
      });
    },

    async swipeElement(sessionId, elementId, direction, distance) {
      const fraction = resolveSwipeFraction(distance);
      await performSwipe(sessionId, elementId, direction, fraction);
    },

    async scrollElement(sessionId, elementId, direction, amount) {
      const fraction = resolveScrollFraction(amount);
      await performSwipe(sessionId, elementId, direction, fraction);
    }
  };
}
