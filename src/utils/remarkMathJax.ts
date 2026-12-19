import { liteAdaptor } from "@mathjax/src/js/adaptors/liteAdaptor.js";
import type { LiteDocument } from "@mathjax/src/js/adaptors/lite/Document.js";
import type { LiteElement } from "@mathjax/src/js/adaptors/lite/Element.js";
import type { LiteText } from "@mathjax/src/js/adaptors/lite/Text.js";
import { RegisterHTMLHandler } from "@mathjax/src/js/handlers/html.js";
import { TeX } from "@mathjax/src/js/input/tex.js";
import { mathjax } from "@mathjax/src/js/mathjax.js";
import { CHTML } from "@mathjax/src/js/output/chtml.js";
import { DefaultFont } from "@mathjax/src/js/output/chtml/DefaultFont.js";
import "@mathjax/src/js/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js";
import "@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js";
import "@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js";
import "@mathjax/src/js/util/asyncLoad/esm.js";
import { fromHtml } from "hast-util-from-html";
import type { Root } from "mdast";
import type { InlineMath, Math as DisplayMath } from "mdast-util-math";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);

export const remarkMathJax: Plugin<[], Root> = () => async (tree, file) => {
  const formulas: (InlineMath | DisplayMath)[] = [];
  visit(tree, node => {
    if (node.type === "math" || node.type === "inlineMath") formulas.push(node);
  });
  if (formulas.length === 0) return;

  const font = new DefaultFont({
    fontURL:
      "https://cdn.jsdelivr.net/npm/@mathjax/mathjax-newcm-font@4.1.3/chtml/woff2",
  });
  const output = new CHTML<LiteElement, LiteText, LiteDocument>({
    fontData: font,
    adaptiveCSS: true,
    linebreaks: { inline: false },
  });

  // Load bundled glyph data before conversion so a font retry can't recompile
  // TeX that already registered a label or macro in this document.
  await font.loadDynamicFiles();

  const document = mathjax.document("", {
    InputJax: new TeX({
      packages: ["base", "ams", "newcommand", "boldsymbol"],
      formatError: (_jax: unknown, error: { message: string }) => {
        throw new Error(error.message);
      },
    }),
    OutputJax: output,
  });
  const source = String(file);
  const ids = new Set<string>();

  for (const node of formulas) {
    const start = node.position?.start.offset;
    // The parser emits inlineMath for same-line displays in phrasing content.
    const display =
      node.type === "math" ||
      (start !== undefined && source.startsWith("$$", start));

    try {
      const rendered = await document.convertPromise(node.value, { display });
      const fragment = fromHtml(adaptor.outerHTML(rendered), {
        fragment: true,
      });
      const container = fragment.children.find(
        child => child.type === "element"
      );
      if (!container) throw new Error("Missing CHTML output");

      container.properties.role = "math";
      container.properties.ariaLabel =
        node.value.replace(/\s+/g, " ").trim() || "Empty formula";

      visit(container, "element", element => {
        const { properties } = element;
        // MathJax 4.1.3 can emit an invalid height on numbered equation rows.
        if (
          element.tagName === "mjx-mlabeledtr" &&
          typeof properties.style === "string"
        ) {
          const style = properties.style
            .replace(/(^|;\s*)height:\s*NaNem\s*(;|$)/g, "$1")
            .trim();
          if (style) properties.style = style;
          else delete properties.style;
        }

        // Explicit tags can repeat.
        if (typeof properties.id === "string") {
          const originalId = properties.id;
          for (let suffix = 2; ids.has(properties.id); suffix++) {
            properties.id = originalId + "-" + suffix;
          }
          ids.add(properties.id);
        }
      });

      node.data = {
        ...node.data,
        hName: "span",
        hProperties: display
          ? { className: ["math-display"], tabIndex: 0 }
          : {},
        hChildren: [container],
      };
    } catch (error) {
      const diagnostic = error instanceof Error ? error.message : String(error);
      file.fail("MathJax: " + diagnostic, { place: node.position });
    }
  }

  const astro = (file.data.astro ??= {});
  const frontmatter = (astro.frontmatter ??= {});
  frontmatter.mathJaxCss = adaptor.cssText(output.styleSheet(document));
};
