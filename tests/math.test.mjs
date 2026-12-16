import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { fromHtml } from "hast-util-from-html";
import { visit } from "unist-util-visit";

const run = promisify(execFile);
const project = new URL("..", import.meta.url);
const codeSample = String.raw`\(x^2\) \[x^2\] $$x^2$$`;
const configScript = `
  import { build } from "astro";
  import { relative, resolve } from "node:path";

  const [root, fixture] = process.argv.slice(1);
  try {
    await build({
      root,
      configFile: relative(root, resolve("astro.config.ts")),
      srcDir: resolve("tests/fixtures/math", fixture),
      logLevel: "silent",
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
`;

async function buildFixture(t, fixture) {
  const cache = new URL(".cache/", project);
  await mkdir(cache, { recursive: true });
  const root = await mkdtemp(fileURLToPath(new URL("math-test-", cache)));
  t.after(() => rm(root, { recursive: true, force: true }));
  await run(
    process.execPath,
    ["--input-type=module", "--eval", configScript, root, fixture],
    { cwd: project, timeout: 60_000 }
  );
  return join(root, "dist");
}

function elements(tree, predicate) {
  const matches = [];
  visit(tree, "element", node => {
    if (predicate(node)) matches.push(node);
  });
  return matches;
}

const tagged = (tree, name) => elements(tree, node => node.tagName === name);
const math = tree => tagged(tree, "mjx-container");
const hasClass = (node, name) => node.properties.className?.includes(name);
const text = node => node.value ?? node.children?.map(text).join("") ?? "";
const displayModes = formulas => formulas.map(node => node.properties.display);

test("Markdown and MDX build complete and accessible SVG equations", async t => {
  const dist = await buildFixture(t, "site");

  for (const page of ["markdown", "mdx"]) {
    await t.test(page, async () => {
      const html = await readFile(join(dist, page, "index.html"), "utf8");
      const tree = fromHtml(html);
      const equations = math(tree);
      assert.deepEqual(displayModes(equations), [
        undefined,
        undefined, // Inline parentheses
        "true",
        "true",
        "true", // Same-line dollars and display brackets
        "true",
        "true",
        "true", // Multiline and repeated tags
        undefined,
        undefined,
        undefined, // Reference, glyph, and macro
        undefined,
        "true", // List
        undefined,
        "true", // Callout
        undefined,
        "true", // Table
      ]);

      const details = tagged(tree, "details")[0];
      assert.equal(
        text(tagged(details, "summary")[0]).trim(),
        "Open Table of contents"
      );
      assert.ok(
        tagged(details, "a").some(
          node => node.properties.href === "#nested-content"
        )
      );
      const list = tagged(tree, "li").find(node =>
        text(node).includes("List math")
      );
      const [callout] = elements(
        tree,
        node => node.properties.dataCallout === "note"
      );
      for (const context of [list, callout, tagged(tree, "table")[0]]) {
        assert.deepEqual(displayModes(math(context)), [undefined, "true"]);
      }

      assert.ok(
        text(tree).includes(
          "$x^2$, $HOME, ${PATH}, $(pwd), and $10 to $20 are literal."
        )
      );
      if (page === "mdx") assert.ok(text(tree).includes("MDX expression"));
      assert.ok(tagged(tree, "code").some(node => text(node) === codeSample));
      const [fence] = elements(tree, node => hasClass(node, "language-math"));
      assert.equal(text(fence).trim(), codeSample + "\n\\undefinedCommand");
      const [shiki] = elements(tree, node => hasClass(node, "astro-code"));
      assert.equal(shiki.properties.dataLanguage, "bash");
      assert.ok(elements(shiki, node => hasClass(node, "highlighted")).length);
      assert.ok(text(shiki).includes("example.sh"));

      const ids = elements(tree, node => node.properties.id).map(
        node => node.properties.id
      );
      assert.equal(new Set(ids).size, ids.length, "document IDs are unique");
      assert.equal(ids.filter(id => id.startsWith("mjx-eqn:")).length, 5);
      assert.equal(tagged(tree, "script").length, 0);
      assert.ok(
        tagged(tree, "link").every(node =>
          node.properties.href.startsWith("/_astro/")
        )
      );
      assert.doesNotMatch(html, /data-mjx-error|data-mml-node="merror"/);

      for (const equation of equations) {
        const [svg] = equation.children;
        assert.equal(svg.tagName, "svg");
        assert.equal(svg.properties.role, "img");
        assert.equal(svg.properties.focusable, "false");
        assert.ok(svg.properties.ariaLabel);
        assert.ok(svg.properties.width && svg.properties.height);
        assert.ok(
          svg.properties.viewBox ||
            (svg.properties.dataMjxViewbox && tagged(svg, "svg").length > 0)
        );
        assert.match(svg.properties.style, /vertical-align:/);

        const glyphs = new Set(
          tagged(svg, "path").map(node => node.properties.id)
        );
        const uses = tagged(svg, "use");
        assert.ok(uses.length > 0, "glyph paths are in the SVG");
        for (const {
          properties: { href },
        } of uses) {
          assert.ok(href.startsWith("#") && glyphs.has(href.slice(1)), href);
        }
        for (const {
          properties: { href },
        } of tagged(svg, "a")) {
          assert.ok(
            href.startsWith("#") &&
              ids.includes(decodeURIComponent(href.slice(1))),
            href
          );
        }
      }

      const labels = equations.map(
        node => node.children[0].properties.ariaLabel
      );
      assert.equal(labels[0], "x^2");
      for (const command of [
        "\\boxed",
        "\\boldsymbol",
        "\\tag",
        "\\begin{aligned}",
        "\\begin{pmatrix}",
        "\\newcommand",
      ]) {
        assert.ok(
          labels.some(label => label.includes(command)),
          command
        );
      }
      const taggedMatrix = equations.find(node =>
        node.children[0].properties.ariaLabel.includes("\\begin{pmatrix}")
      );
      assert.ok(
        tagged(taggedMatrix, "path").some(node =>
          node.properties.id?.endsWith("-27FF")
        ),
        "a packaged dynamic glyph rendered inside a labeled equation"
      );
    });
  }
});

test("invalid TeX fails the Astro production build with a source location", async t => {
  await assert.rejects(
    () => buildFixture(t, "invalid"),
    error => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /broken\.mdx:7:8/);
      assert.match(
        error.stderr,
        /MathJax: Undefined control sequence \\undefinedCommand/
      );
      return true;
    }
  );
});
