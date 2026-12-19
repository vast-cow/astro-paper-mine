import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { fromHtml } from "hast-util-from-html";
import { createMermaid, MermaidError } from "mermaid";
import type { Code, Root } from "mdast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";
import { mermaidTheme } from "./mermaidTheme";

const mermaid = createMermaid();
mermaid.initialize({
  deterministic: true,
  securityLevel: "strict",
  theme: "default",
  fontFamily:
    'Arimo, Arial, "Liberation Sans", "Hiragino Sans", Meiryo, "Noto Sans CJK JP", sans-serif',
});

export const remarkMermaid: Plugin<[], Root> = () => async (tree, file) => {
  const diagrams: {
    node: Code;
    replace: (
      svg: string,
      width: number,
      height: number,
      canvas: string
    ) => void;
  }[] = [];
  visit(tree, "code", (node, index, parent) => {
    if (node.lang !== "mermaid" || index === undefined || !parent) return;

    diagrams.push({
      node,
      replace(renderedSvg, width, height, canvas) {
        const svg = fromHtml(renderedSvg, { fragment: true }).children.find(
          child => child.type === "element" && child.tagName === "svg"
        );
        if (!svg || svg.type !== "element")
          throw new Error("Missing SVG output");

        if (!svg.properties.ariaLabelledBy && !svg.properties.ariaLabel) {
          svg.properties.ariaLabel = "Mermaid diagram";
        }

        // Keep wide diagrams at their native scale inside the scroll container.
        svg.properties.width = width;
        svg.properties.height = height;

        // The Markdown code handler always creates a <pre>. Use a regular
        // element with HAST children so Unified can render this in MD and MDX.
        parent.children[index] = {
          type: "paragraph",
          children: [],
          position: node.position,
          data: {
            hName: "figure",
            hProperties: { className: ["mermaid-diagram"] },
            hChildren: [
              {
                type: "element",
                tagName: "div",
                properties: {
                  className: ["mermaid-scroll"],
                  style: `background-color: ${canvas}`,
                  tabIndex: 0,
                  role: "region",
                  ariaLabel: "Scrollable diagram",
                },
                children: [svg],
              },
              {
                type: "element",
                tagName: "details",
                properties: { className: ["mermaid-source"] },
                children: [
                  {
                    type: "element",
                    tagName: "summary",
                    properties: {},
                    children: [{ type: "text", value: "Mermaid source" }],
                  },
                  {
                    type: "element",
                    tagName: "pre",
                    properties: {},
                    children: [
                      {
                        type: "element",
                        tagName: "code",
                        properties: { className: ["language-mermaid"] },
                        children: [{ type: "text", value: node.value }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        };
      },
    });
  });
  if (!diagrams.length) return;

  const source = String(file);
  const documentId = createHash("sha256")
    .update(file.path ? relative(process.cwd(), file.path) : source)
    .digest("hex")
    .slice(0, 16);

  for (const [index, { node, replace }] of diagrams.entries()) {
    try {
      const { config } = await mermaid.prepare(node.value);
      const { canvasColor, themeVariables } = mermaidTheme(config);
      const { svg, width, height } = await mermaid.render(
        `mermaid-${documentId}-${index + 1}`,
        node.value,
        themeVariables && { config: { themeVariables } }
      );
      replace(svg, width, height, canvasColor);
    } catch (error) {
      const start = node.position?.start;
      let place = start;
      if (start) {
        const sourceLines = source.split(/\r\n|\r|\n/);
        const errorLine =
          error instanceof MermaidError ? error.line : undefined;
        const line = start.line + (errorLine ?? 0);
        const diagramLine = node.value.split("\n")[(errorLine ?? 0) - 1];
        const indent = diagramLine
          ? sourceLines[line - 1]?.indexOf(diagramLine)
          : undefined;
        const column =
          error instanceof MermaidError &&
          error.column &&
          indent !== undefined &&
          indent >= 0
            ? indent + error.column
            : start.column;

        // Astro strips frontmatter before rendering Markdown collections.
        // Recover those lines so diagnostics still point to the original file.
        const original = file.path
          ? await readFile(file.path, "utf8").catch(() => source)
          : source;
        const bodyOffset = original.lastIndexOf(source.trim());
        const trimmedOffset = source.length - source.trimStart().length;
        const removedLines =
          bodyOffset < 0
            ? 0
            : original.slice(0, bodyOffset).split(/\r\n|\r|\n/).length -
              source.slice(0, trimmedOffset).split(/\r\n|\r|\n/).length;
        place = { line: line + removedLines, column };
      }

      const message =
        error instanceof MermaidError
          ? error.shortMessage
          : error instanceof Error
            ? error.message
            : String(error);
      const location =
        file.path && place
          ? `\n${file.path}:${place.line}:${place.column}`
          : "";
      file.fail(`Mermaid: ${message}${location}`, {
        place,
        cause: error instanceof Error ? error : undefined,
      });
    }
  }
};
