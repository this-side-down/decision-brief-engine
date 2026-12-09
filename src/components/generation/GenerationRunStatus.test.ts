import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RunDetailsPanel } from "./GenerationRunStatus";

function render(lines: readonly string[]) {
  return renderToStaticMarkup(createElement(RunDetailsPanel, { lines }));
}

describe("Run Details panel", () => {
  it("retains the complete long diagnostic record in a bounded, keyboard-scrollable region", () => {
    const lines = Array.from(
      { length: 100 },
      (_, index) => `Finding ${index + 1}: preserve the captured constraints.`,
    );
    lines.push("Final finding: complete diagnostic record.");
    const markup = render(lines);

    expect(markup.match(/<li>/g)).toHaveLength(lines.length);
    for (const line of lines) {
      expect(markup).toContain(line);
    }
    expect(markup).toContain('aria-label="Run details"');
    expect(markup).toContain('id="generation-run-details-panel"');
    expect(markup).toContain('role="region"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain("max-h-[min(30dvh,16rem)]");
    expect(markup).toContain("overflow-y-auto");
    expect(markup).not.toMatch(/line-clamp|truncate/);
  });

  it("keeps long unbroken findings intact and enables wrapping on narrow screens", () => {
    const longLine = "diagnostic_token_".repeat(100);
    const markup = render([longLine]);

    expect(markup).toContain(longLine);
    expect(markup).toContain("min-w-0");
    expect(markup).toContain("[overflow-wrap:anywhere]");
    expect(markup).not.toContain("whitespace-nowrap");
  });

  it("keeps short output content-sized and escapes diagnostic text", () => {
    const markup = render(['Finding: <script>alert("example")</script>']);

    expect(markup.match(/<li>/g)).toHaveLength(1);
    expect(markup).toContain("&lt;script&gt;");
    expect(markup).not.toContain("<script>");
    expect(markup).not.toMatch(/(?:^|\s)(?:min-h-\[|h-\[|h-full)/);
  });
});
