import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { fromHtml } from "hast-util-from-html";
import { visit } from "unist-util-visit";
import {
  contrastRatio,
  darkColor,
  gamutMap,
  invertForDark,
  toOklch,
} from "../src/utils/mermaidColors.ts";
import { mermaidTheme } from "../src/utils/mermaidTheme.ts";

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
const sequence = [
  "sequenceDiagram",
  "  autonumber",
  "  Reader->>+Site: 記事を読む",
  "  Note right of Site: Note",
  "  Site-->>-Reader: Reply",
].join("\n");
const classDiagram = "classDiagram\n  Reader <|-- Site : relation";
const er =
  "erDiagram\n  READER ||--o{ POST : reads\n  POST {\n    string title\n  }";
const pie = 'pie title Pie\n  "A": 20\n  "B": 40\n  "C": 50\n  "D": 35';
const custom = [
  "---",
  "config:",
  "  themeVariables:",
  '    mainBkg: "#fedcba"',
  '    nodeTextColor: "#112233"',
  '    background: "#e8eef2"',
  "---",
  "flowchart LR",
  "  A -->|edge| B --> C",
  "  style A fill:#ffedbc,stroke:#123456,color:#421777",
  "  classDef custom fill:#abcabc,stroke:#422576,color:#155532",
  "  class B custom",
  "  linkStyle 0 stroke:#ba6753,color:#0f3742",
].join("\n");
const customPie = `---\nconfig:\n  themeVariables:\n    pie1: "#986621"\n---\n${pie}`;
const customSequence = `---\nconfig:\n  themeVariables:\n    bkgColorArray: ["#fedcba"]\n    borderColorArray: ["#412345"]\n---\n${sequence}`;
const diagramsBySource = [
  workflow,
  workflow,
  sequence,
  classDiagram,
  er,
  pie,
  custom,
  customPie,
  customSequence,
];
const article = [
  "---\ntitle: Mermaid fixture\n---",
  ...diagramsBySource.map(source => fence(source, "mermaid")),
  fence("echo ok", "bash file=example.sh"),
  fence("$$x^2$$", "math"),
  "\\(x^2\\)",
].join("\n\n");

test("OKLCH inversion preserves in-gamut colors and reduces only chroma at the gamut boundary", () => {
  assert.equal(darkColor("#ffffff"), "#181818");
  assert.equal(darkColor("#000000"), "#f2f2f2");
  assert.equal(darkColor("#f0f1fe"), "#1e1e27");

  const original = invertForDark("#2dd4bf");
  const mapped = gamutMap(original);
  assert.ok(mapped.every(channel => channel >= 0 && channel <= 1));
  assert.ok(Math.min(...mapped) < 1e-7);
  const rgb = darkColor("#2dd4bf");
  const roundTrip = toOklch(rgb);
  assert.ok(Math.abs(roundTrip.lightness - original.lightness) < 0.002);
  assert.ok(Math.abs(roundTrip.hue - original.hue) < 0.02);
  assert.ok(roundTrip.chroma < original.chroma);
});

test("dark text and borders meet minimum contrast after RGB rounding", () => {
  const canvas = "#181818";
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(darkColor("#1f2240", [canvas], 4.5), darkColor("#1f2240"));

  const text = darkColor("#888888", [canvas], 4.5);
  assert.notEqual(text, darkColor("#888888"));
  assert.ok(contrastRatio(text, canvas) >= 4.5);

  const { themeVariables: colors } = mermaidTheme({ theme: "default" });
  const dark = pair => /#[\da-f]{6}\)$/.exec(pair)[0].slice(0, -1);
  assert.equal(colors.bkgColorArray.length, 12);
  assert.equal(colors.borderColorArray.length, 12);
  const pairs = [
    [colors.mainBkg, colors.primaryBorderColor],
    [colors.noteBkgColor, colors.noteBorderColor],
    [colors.clusterBkg, colors.clusterBorder],
    ...colors.bkgColorArray.map((fill, index) => [
      fill,
      colors.borderColorArray[index],
    ]),
    ...Array.from({ length: 12 }, (_, i) => [
      colors[`pie${i + 1}`],
      colors[`pieStroke${i + 1}`],
    ]),
  ];
  for (const [fill, border] of pairs) {
    assert.ok(contrastRatio(dark(border), dark(fill)) >= 3, border);
    assert.ok(contrastRatio(dark(border), canvas) >= 3, border);
    assert.ok(
      contrastRatio(dark(colors.primaryTextColor), dark(fill)) >= 4.5,
      fill
    );
  }
  assert.ok(
    contrastRatio(dark(colors.noteTextColor), dark(colors.noteBkgColor)) >= 4.5
  );
  assert.ok(
    contrastRatio(
      dark(colors.sequenceNumberColor),
      dark(colors.primaryTextColor)
    ) >= 4.5
  );
});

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
      assert.equal(diagrams.length, diagramsBySource.length);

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
        assert.match(svg.properties.style, /light-dark\(/);
        assert.match(
          svg.properties.style,
          /--mermaid-fontFamily,[^;]*Noto Sans CJK JP/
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
        } else if (index === 2) {
          assert.equal(svg.properties.ariaLabel, "Mermaid diagram");
          assert.ok(text(svg).includes("記事を読む"));
          const [actor] = elements(svg, node => hasClass(node, "actor"));
          assert.equal(actor.properties.fill, "light-dark(#fdf4ff, #201a21)");
          assert.equal(actor.properties.stroke, "light-dark(#e879f9, #a334b3)");
        } else if (index === 6) {
          assert.match(
            scroller.properties.style,
            /background-color:\s*#e8eef2/
          );
          assert.match(svg.properties.style, /--mermaid-mainBkg,#fedcba/);
          assert.match(svg.properties.style, /--mermaid-nodeTextColor,#112233/);
          for (const [property, color] of [
            ["fill", "#ffedbc"],
            ["stroke", "#123456"],
            ["fill", "#421777"],
            ["fill", "#abcabc"],
            ["stroke", "#422576"],
            ["fill", "#155532"],
            ["stroke", "#ba6753"],
            ["fill", "#0f3742"],
          ]) {
            assert.ok(
              elements(svg, node => node.properties[property] === color).length,
              color
            );
          }
        } else if (index === 7) {
          assert.match(svg.properties.style, /--mermaid-pie1,#986621/);
          assert.match(
            svg.properties.style,
            /--mermaid-pieStroke1,[^;]*var\(--_pi1\)/
          );
        } else if (index === 8) {
          const actors = tagged(svg, "rect").filter(node =>
            hasClass(node, "actor")
          );
          assert.equal(actors.length, 4);
          for (const actor of actors) {
            assert.equal(actor.properties.fill, "#fedcba");
            assert.equal(actor.properties.stroke, "#412345");
          }
        }

        const [source] = tagged(diagram, "details");
        assert.equal(text(tagged(source, "summary")[0]), "Mermaid source");
        assert.equal(text(tagged(source, "code")[0]), diagramsBySource[index]);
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
