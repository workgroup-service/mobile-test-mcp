export type PlatformName = "android" | "ios";

export type Selector = {
  using: "id" | "accessibility id" | "xpath" | "class name" | "text";
  value: string;
};

export type ElementInfo = {
  elementId: string;
  text: string | null;
  resourceId: string | null;
  accessibilityId: string | null;
  className: string | null;
  bounds: string | null;
};

export type DeviceInfo = {
  udid: string;
  deviceName: string;
};

export type Direction = "up" | "down" | "left" | "right";
export type SwipeDistance = "short" | "medium" | "long";
export type ScrollAmount = "small" | "medium" | "large";
