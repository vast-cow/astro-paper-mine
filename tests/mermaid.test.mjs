import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { fromHtml } from "hast-util-from-html";
import { visit } from "unist-util-visit";

const run = promisify(execFile);
const project = new URL("..", import.meta.url);
const cache = new URL(".cache/", project);
const configScript = `
  import { build } from "astro";
  import { relative, resolve } from "node:path";

  const [root] = process.argv.slice(1);
  try {
    await build({
      root,
      configFile: relative(root, resolve("astro.config.ts")),
      logLevel: "silent",
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
`;

const loader = fileURLToPath(
  new URL("src/utils/globWithMermaidErrors.ts", project)
);
const collectionConfig = `
  import { defineCollection } from "astro:content";
  import { globWithMermaidErrors } from ${JSON.stringify(loader)};

  export const collections = {
    posts: defineCollection({
      loader: globWithMermaidErrors({ pattern: "*.{md,mdx}", base: "./src/posts" }),
    }),
  };
`;
const collectionPage = `---
import { getCollection, render } from "astro:content";

export async function getStaticPaths() {
  return (await getCollection("posts")).map(post => ({
    params: { slug: post.id },
    props: { post },
  }));
}

const { Content } = await render(Astro.props.post);
---
<article class="app-prose"><Content /></article>
`;

async function buildFixture(t, files) {
  await mkdir(cache, { recursive: true });
  const root = await mkdtemp(fileURLToPath(new URL("mermaid-test-", cache)));
  t.after(() => rm(root, { recursive: true, force: true }));

  await Promise.all(
    Object.entries({
      "src/content.config.mjs": collectionConfig,
      "src/pages/[slug].astro": collectionPage,
      ...files,
    }).map(async ([path, content]) => {
      const file = join(root, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    })
  );

  await run(
    process.execPath,
    ["--input-type=module", "--eval", configScript, root],
    {
      cwd: project,
      timeout: 60_000,
    }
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
const hasClass = (node, name) => node.properties.className?.includes(name);
const text = node => node.value ?? node.children?.map(text).join("") ?? "";
const fence = (source, lang) => ["```" + lang, source, "```"].join("\n");

const japanese =
  "記事の執筆からレビュー完了までに必要な作業を説明する日本語ラベル";
const workflow = [
  "flowchart LR",
  "  accTitle: 公開ワークフロー",
  "  accDescr: 作成して公開する手順",
  `  A["${japanese}"] -->|確認| B[ビルド] --> C[公開]`,
].join("\n");
const sequence = "sequenceDiagram\n  Reader->>Site: 記事を読む";
const article = [
  "---\ntitle: Mermaid fixture\n---",
  fence(workflow, "mermaid"),
  fence(workflow, "mermaid"),
  fence(sequence, "mermaid"),
  fence("echo ok", "bash file=example.sh"),
  fence("$$x^2$$", "math"),
  "\\(x^2\\)",
].join("\n\n");

test("Markdown and MDX collections render accessible Mermaid SVG at build time", async t => {
  const dist = await buildFixture(t, {
    "src/posts/markdown.md": article,
    "src/posts/mdx.mdx": `${article}\n\n{\"MDX expression\"}\n`,
  });
  const documentIds = new Set();

  for (const page of ["markdown", "mdx"]) {
    await t.test(page, async () => {
      const html = await readFile(join(dist, page, "index.html"), "utf8");
      const tree = fromHtml(html);
      const diagrams = elements(tree, node =>
        hasClass(node, "mermaid-diagram")
      );
      assert.equal(diagrams.length, 3);

      for (const [index, diagram] of diagrams.entries()) {
        const [scroller] = elements(diagram, node =>
          hasClass(node, "mermaid-scroll")
        );
        const [svg] = tagged(scroller, "svg");
        assert.equal(scroller.properties.tabIndex, 0);
        assert.equal(svg.properties.role, "img");
        assert.equal(svg.properties.dataMermaidVersion, "13.0.0");
        assert.ok(
          svg.properties.viewBox &&
            svg.properties.width &&
            svg.properties.height
        );
        assert.match(
          svg.properties.style,
          /var\(--mermaid-(mainBkg|primaryColor)/
        );
        assert.equal(tagged(svg, "foreignObject").length, 0);

        const ids = elements(svg, node => node.properties.id).map(
          node => node.properties.id
        );
        for (const id of ids) {
          assert.ok(!documentIds.has(id), id);
          documentIds.add(id);
        }

        if (index < 2) {
          const [title] = tagged(svg, "title");
          const [description] = tagged(svg, "desc");
          assert.equal(text(title), "公開ワークフロー");
          assert.equal(text(description), "作成して公開する手順");
          assert.equal(
            String(svg.properties.ariaLabelledBy),
            title.properties.id
          );
          assert.equal(
            String(svg.properties.ariaDescribedBy),
            description.properties.id
          );
          assert.ok(tagged(svg, "text").map(text).join("").includes(japanese));
        } else {
          assert.equal(svg.properties.ariaLabel, "Mermaid diagram");
          assert.ok(text(svg).includes("記事を読む"));
        }

        const [source] = tagged(diagram, "details");
        assert.equal(text(tagged(source, "summary")[0]), "Mermaid source");
        assert.equal(
          text(tagged(source, "code")[0]),
          index < 2 ? workflow : sequence
        );
      }

      const [shiki] = elements(tree, node => hasClass(node, "astro-code"));
      assert.equal(shiki.properties.dataLanguage, "bash");
      assert.ok(text(shiki).includes("example.sh"));
      assert.equal(
        elements(tree, node => hasClass(node, "astro-code")).length,
        1
      );
      assert.equal(
        elements(tree, node => hasClass(node, "language-math")).length,
        1
      );
      assert.equal(tagged(tree, "mjx-container").length, 1);
      assert.equal(tagged(tree, "script").length, 0);
      if (page === "mdx") assert.ok(text(tree).includes("MDX expression"));
    });
  }
});

for (const extension of ["md", "mdx"]) {
  test(`invalid Mermaid in a ${extension} collection entry fails the build with a source location`, async t => {
    const file = `broken.${extension}`;
    const source = [
      "---",
      "title: Invalid diagram",
      "description: Build diagnostic fixture",
      "---",
      "",
      "# Invalid diagram",
      "",
      "> ```mermaid",
      "> flowchart LR",
      "> A --> B[broken",
      "> ```",
      "",
    ].join("\n");

    await assert.rejects(
      () => buildFixture(t, { [`src/posts/${file}`]: source }),
      error => {
        assert.equal(error.code, 1);
        assert.ok(error.stderr.includes(`${file}:10:10`), error.stderr);
        assert.match(error.stderr, /Mermaid: Unclosed node label/);
        return true;
      }
    );
  });
}
