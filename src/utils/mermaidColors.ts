type Channels = [number, number, number];
type Oklch = { lightness: number; chroma: number; hue: number };

function linearize(channel: number) {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearRgb(hex: string): Channels {
  const value = Number.parseInt(hex.slice(1), 16);
  return [
    linearize((value >> 16) / 255),
    linearize(((value >> 8) & 255) / 255),
    linearize((value & 255) / 255),
  ];
}

// Both matrices use the D65 white point and linear sRGB channels.
export function toOklch(hex: string): Oklch {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bAxis = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(a, bAxis),
    hue: Math.atan2(bAxis, a),
  };
}

function toLinearRgb({ lightness, chroma, hue }: Oklch): Channels {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function inGamut(channels: Channels) {
  return channels.every(channel => channel >= 0 && channel <= 1);
}

export function gamutMap(color: Oklch): Channels {
  const original = toLinearRgb(color);
  if (inGamut(original)) return original;

  let low = 0;
  let high = color.chroma;
  for (let i = 0; i < 24; i++) {
    const chroma = (low + high) / 2;
    if (inGamut(toLinearRgb({ ...color, chroma }))) low = chroma;
    else high = chroma;
  }
  return toLinearRgb({ ...color, chroma: low });
}

function toHex(channels: Channels) {
  return (
    "#" +
    channels
      .map(channel => {
        const encoded =
          channel <= 0.0031308
            ? 12.92 * channel
            : 1.055 * channel ** (1 / 2.4) - 0.055;
        return Math.round(255 * encoded)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

function luminance(hex: string) {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first: string, second: string) {
  const a = luminance(first) + 0.05;
  const b = luminance(second) + 0.05;
  return Math.max(a, b) / Math.min(a, b);
}

export function invertForDark(hex: string) {
  const color = toOklch(hex);
  color.lightness = 0.21 + 0.75 * (1 - color.lightness);
  return color;
}

export function darkColor(
  hex: string,
  backgrounds: readonly string[] = [],
  minimum = 3
) {
  const color = invertForDark(hex);
  const paint = (lightness: number) => toHex(gamutMap({ ...color, lightness }));
  const passes = (candidate: string) =>
    backgrounds.every(
      background => contrastRatio(candidate, background) >= minimum
    );

  const initial = paint(color.lightness);
  if (passes(initial)) return initial;

  // Search toward the end of the range that contrasts with all the surfaces.
  // Check the rounded RGB values because those are what the SVG will use.
  let closest = initial;
  let distance = Infinity;
  for (const endpoint of [0, 1]) {
    let fail = color.lightness;
    let pass = endpoint;
    if (!passes(paint(pass))) continue;
    for (let i = 0; i < 24; i++) {
      const middle = (pass + fail) / 2;
      if (passes(paint(middle))) pass = middle;
      else fail = middle;
    }
    if (Math.abs(pass - color.lightness) < distance) {
      closest = paint(pass);
      distance = Math.abs(pass - color.lightness);
    }
  }
  return closest;
}
