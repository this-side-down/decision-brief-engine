import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSelectBrowserInference, resolveEffectiveMode } from "../../services/generation/generationMode";
import { GenerationModeControl } from "./GenerationModeControl";

describe("GenerationModeControl", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_GENERATION_MODE", "mock");
    vi.stubEnv("VITE_ENABLE_WEBGPU_INFERENCE", "true");
  });

  afterEach(() => vi.unstubAllEnvs());

  function render(preflightSupported = true) {
    const onSelectMockDemo = vi.fn();
    const onSelectLiveInBrowser = vi.fn();
    const markup = renderToStaticMarkup(GenerationModeControl({
      canSelectBrowserInference: canSelectBrowserInference(),
      modePreference: "mock",
      preflightSupported,
      preflightReason: "No compatible GPU available",
      inferenceUiState: "mock_default",
      onSelectMockDemo,
      onSelectLiveInBrowser,
    }));
    return { markup, onSelectMockDemo, onSelectLiveInBrowser };
  }

  it("shows the enabled opt-in beside selected Mock without invoking selection callbacks", () => {
    const { markup, onSelectMockDemo, onSelectLiveInBrowser } = render();
    expect(resolveEffectiveMode("mock")).toBe("mock");
    expect(markup).toMatch(/<input[^>]*checked=""[^>]*\/>\s*<span[^>]*>Mock demo<\/span>/);
    expect(markup.match(/checked=""/g)).toHaveLength(1);
    expect(markup).toContain("Live in browser");
    expect(markup).not.toContain('disabled=""');
    expect(onSelectMockDemo).not.toHaveBeenCalled();
    expect(onSelectLiveInBrowser).not.toHaveBeenCalled();
  });

  it("hides the selector when the feature is disabled or Ollama is locked", () => {
    vi.stubEnv("VITE_ENABLE_WEBGPU_INFERENCE", "false");
    expect(render().markup).toBe("");
    vi.stubEnv("VITE_ENABLE_WEBGPU_INFERENCE", "true");
    vi.stubEnv("VITE_GENERATION_MODE", "ollama");
    expect(render().markup).toBe("");
  });

  it("keeps the choices visible but disables unsupported browser inference with its reason", () => {
    const { markup } = render(false);
    expect(markup).toContain("Mock demo");
    expect(markup).toContain("Live in browser");
    expect(markup).toMatch(/<input(?=[^>]*disabled="")[^>]*\/>\s*<span[^>]*>Live in browser<\/span>/);
    expect(markup).toMatch(/<input(?![^>]*disabled=)[^>]*\/>\s*<span[^>]*>Mock demo<\/span>/);
    expect(markup).toContain("No compatible GPU available");
  });
});
