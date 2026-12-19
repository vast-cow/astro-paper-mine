import type { MermaidConfig } from "mermaid";
import { darkColor } from "./mermaidColors.ts";

const lightDark = (light: string, dark: string) =>
  `light-dark(${light}, ${dark})`;

const lightCanvas = "#ffffff";
const canvas = darkColor(lightCanvas);
const background = lightDark(lightCanvas, canvas);

// The light values come from Mermaid 13's default theme. Leave sizes and
// direct aliases (such as nodeBorder and arrowheadColor) to Mermaid.
const ink = "#1f2240";
const node = "#f0f1fe";
const cluster = "#f9f9fb";
const note = "#fff5ad";
const secondary = "#cccccc";
const darkNode = darkColor(node);
const darkCluster = darkColor(cluster);
const darkNote = darkColor(note);
const darkSecondary = darkColor(secondary);

// Mermaid writes these 12 pairs directly into fills and strokes, including
// sequence participants, ER entities and flowchart groups.
const fills =
  "#fdf4ff #f0fdfa #fff7ed #ecfeff #f0fdf4 #f5f3ff #fef2f2 #fefce8 #eef2ff #f7fee7 #f0f9ff #fff1f2".split(
    " "
  );
const borders =
  "#e879f9 #2dd4bf #fb923c #22d3ee #4ade80 #a78bfa #f87171 #facc15 #818cf8 #a3e635 #38bdf8 #fb7185".split(
    " "
  );
const darkFills = fills.map(color => darkColor(color));
const darkBorders = borders.map((color, index) =>
  darkColor(color, [canvas, darkCluster, darkFills[index]])
);

// The default pie mixes its stroke into white at 50%, using purple for
// slice four. Invert the resulting fill separately from the stroke.
const pies = borders.map((color, index) => {
  const stroke = index === 3 ? "#c084fc" : color;
  const channels = stroke.slice(1).match(/../g)!;
  const roundedFill =
    "#" +
    channels
      .map(channel =>
        Math.round((255 + Number.parseInt(channel, 16)) / 2).toString(16)
      )
      .join("");
  const fill = darkColor(roundedFill);
  return {
    fill: lightDark(`color-mix(in srgb, ${lightCanvas}, ${stroke})`, fill),
    darkFill: fill,
    stroke: lightDark(stroke, darkColor(stroke, [canvas, fill])),
  };
});

const textSurfaces = [
  canvas,
  darkNode,
  darkCluster,
  ...darkFills,
  ...pies.map(pie => pie.darkFill),
];
const darkInk = darkColor(ink, textSurfaces, 4.5);
const text = lightDark(ink, darkInk);
const paint = (light: string, surfaces?: string[], minimum?: number) =>
  lightDark(light, darkColor(light, surfaces, minimum));

const baseColors = {
  background,
  primaryColor: lightDark(secondary, darkSecondary),
  secondaryColor: lightDark(secondary, darkSecondary),
  tertiaryColor: background,
  primaryTextColor: text,
  mainBkg: lightDark(node, darkNode),
  primaryBorderColor: paint("#6a6fdc", [canvas, darkNode, darkCluster]),
  lineColor: text,
  clusterBkg: lightDark(cluster, darkCluster),
  clusterBorder: paint("#bdbccc", [canvas, darkCluster]),
  noteBkgColor: lightDark(note, darkNote),
  noteTextColor: paint("#28253d", [darkNote], 4.5),
  noteBorderColor: paint("#facc15", [canvas, darkNote]),
  bkgColorArray: fills.map((color, index) =>
    lightDark(color, darkFills[index])
  ),
  borderColorArray: borders.map((color, index) =>
    lightDark(color, darkBorders[index])
  ),
  plotColorArray: ["#c9cbf5", ...borders.slice(2), ...borders.slice(0, 2)].map(
    color => paint(color, [canvas])
  ),
};

// Mermaid's contrast rules can emit JS-selected literal colors into CSS.
// Supply both colors where it would otherwise keep the light ink in dark
// mode. Let Mermaid derive from the author's colors when it has those inputs.
const derivedColors: [name: string, value: string, inputs: string[]][] = [
  ["nodeTextColor", text, ["mainBkg", "textColor", "primaryTextColor"]],
  ["titleColor", text, ["clusterBkg", "textColor", "primaryTextColor"]],
  ["secondaryTextColor", text, ["secondaryColor", "primaryTextColor"]],
  ["tertiaryTextColor", text, ["tertiaryColor", "primaryTextColor"]],
  [
    "secondaryBorderColor",
    paint("#adadad", [canvas, darkSecondary]),
    ["secondaryColor"],
  ],
  ["tertiaryBorderColor", paint("#d9d9d9", [canvas]), ["tertiaryColor"]],
  [
    "flowchartEdgeLabelColor",
    text,
    [
      "flowchartEdgeLabelBackground",
      "edgeLabelBackground",
      "background",
      "textColor",
      "primaryTextColor",
    ],
  ],
  [
    "classEdgeLabelColor",
    text,
    [
      "classEdgeLabelBackground",
      "edgeLabelBackground",
      "background",
      "textColor",
      "primaryTextColor",
    ],
  ],
  [
    "erEdgeLabelColor",
    text,
    [
      "erEdgeLabelBackground",
      "linkLabelBkg",
      "edgeLabelBackground",
      "background",
      "textColor",
      "primaryTextColor",
    ],
  ],
  [
    "erRowOddTextColor",
    text,
    ["rowOdd", "mainBkg", "nodeTextColor", "textColor", "primaryTextColor"],
  ],
  [
    "erRowEvenTextColor",
    text,
    ["rowEven", "mainBkg", "nodeTextColor", "textColor", "primaryTextColor"],
  ],
  ["rectBkgColor", paint("#f5f5f5"), ["background"]],
  [
    "activationBorderColor",
    paint("#b3b3b3", [canvas, darkSecondary]),
    ["secondaryColor"],
  ],
  [
    "sequenceNumberColor",
    paint("#e0ddbf", [darkInk], 4.5),
    ["lineColor", "signalColor", "textColor", "primaryTextColor"],
  ],
  ...pies.flatMap<[string, string, string[]]>(({ fill, stroke }, index) => {
    const slice = `pie${index + 1}`;
    const palette = [
      "borderColorArray",
      "seriesColorArray",
      "cScale",
      `cScale${index}`,
    ];
    return [
      [slice, fill, ["background", ...palette]],
      [`pieStroke${index + 1}`, stroke, [slice, "pieStrokeColor", ...palette]],
    ];
  }),
];

const themeBackgrounds: Readonly<Record<string, string>> = {
  auto: "var(--mermaid-auto-background)",
  base: "#f4f4f4",
  null: "#f4f4f4",
  dark: "#13141f",
  "classic-dark": "#333333",
  "neo-dark": "#333333",
  "redux-dark": "#333333",
  "redux-dark-color": "#333333",
  classic: lightCanvas,
  forest: lightCanvas,
  neo: lightCanvas,
  neutral: lightCanvas,
  redux: lightCanvas,
  "redux-color": lightCanvas,
};

export function mermaidTheme(
  config: Pick<MermaidConfig, "theme" | "themeVariables">
) {
  const author = config.themeVariables as Record<string, unknown> | undefined;
  const customBackground = author?.background;
  const namedBackground =
    config.theme && Object.hasOwn(themeBackgrounds, config.theme)
      ? themeBackgrounds[config.theme]
      : undefined;
  const authorDark = author?.darkMode === true || author?.darkMode === "true";
  const canvasColor =
    typeof customBackground === "string" &&
    /^[\w#.,%()/ +\-]+$/.test(customBackground)
      ? customBackground
      : (namedBackground ?? (authorDark ? lightCanvas : background));

  if (namedBackground || authorDark) return { canvasColor };

  const overrides = Object.entries(baseColors).filter(
    ([name]) => !author?.[name]
  );
  for (const [name, value, inputs] of derivedColors) {
    if (!author?.[name] && !inputs.some(input => author?.[input])) {
      overrides.push([name, value]);
    }
  }

  return { canvasColor, themeVariables: Object.fromEntries(overrides) };
}
