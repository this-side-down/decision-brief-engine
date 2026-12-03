import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canSelectBrowserInference,
  getGenerationModePreference,
  getWorkflowSetupCopy,
  resolveEffectiveMode,
  setGenerationModePreference,
} from "./generationMode";
import { GENERATION_MODE_PREFERENCE_KEY } from "./generationModePreference";

describe("generation mode availability and preference", () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
      },
    });
    vi.stubEnv("VITE_GENERATION_MODE", "mock");
    vi.stubEnv("VITE_ENABLE_WEBGPU_INFERENCE", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps a fresh visitor on Mock while allowing explicit browser inference", () => {
    expect(canSelectBrowserInference()).toBe(true);
    expect(getGenerationModePreference()).toBe("mock");
    expect(resolveEffectiveMode()).toBe("mock");
    stored.set(GENERATION_MODE_PREFERENCE_KEY, "invalid");
    expect(resolveEffectiveMode()).toBe("mock");
  });

  it("honors and persists the user's opt-in without making it the default", () => {
    setGenerationModePreference("webgpu");
    expect(stored.get(GENERATION_MODE_PREFERENCE_KEY)).toBe("webgpu");
    expect(resolveEffectiveMode()).toBe("webgpu");
    setGenerationModePreference("mock");
    expect(resolveEffectiveMode()).toBe("mock");
  });

  it.each([undefined, "false", "TRUE", "1"])("fails closed when the feature flag is %s, retaining the stored preference", (flag) => {
    setGenerationModePreference("webgpu");
    vi.stubEnv("VITE_ENABLE_WEBGPU_INFERENCE", flag);
    expect(canSelectBrowserInference()).toBe(false);
    expect(resolveEffectiveMode()).toBe("mock");
    expect(getGenerationModePreference()).toBe("webgpu");
  });

  it("lets the local Ollama lock override either browser preference", () => {
    vi.stubEnv("VITE_GENERATION_MODE", "ollama");
    expect(canSelectBrowserInference()).toBe(false);
    expect(resolveEffectiveMode("mock")).toBe("ollama");
    expect(resolveEffectiveMode("webgpu")).toBe("ollama");
  });
});

describe("getWorkflowSetupCopy", () => {
  it("returns mode-specific setup copy", () => {
    expect(getWorkflowSetupCopy("mock")).toContain("mocked generation");
    expect(getWorkflowSetupCopy("webgpu")).toContain("gated browser model path");
    expect(getWorkflowSetupCopy("ollama")).toContain("Running with Local Ollama");
  });
});
