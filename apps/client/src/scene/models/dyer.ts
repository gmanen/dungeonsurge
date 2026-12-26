/**
 * Dyes a part's picture on the graphics chip, in a drawing of its own beside
 * the stage's. Point by point in the page's own time it takes a fifth of a
 * second for one person, and the page stands still meanwhile.
 */

/** What to dye: the picture, how much of which dye each point takes, and each dye's 256 shades (red, green, blue). */
export interface Dyeing {
  picture: ImageBitmap;
  mask: ImageBitmap;
  /** Up to three, one for each colour of the mask. */
  ramps: ReadonlyArray<Uint8ClampedArray>;
  /** The two dyes where two colours of the mask meet, both above `pair`. */
  legs: Uint8ClampedArray | null;
  boots: Uint8ClampedArray | null;
  pair: number;
  /** How much of the alpha says "metal". */
  metal: number;
}

const POINTS = `#version 300 es
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The same sums as `dye` (kit.ts) does by hand, in steps of 0 to 255 as there. */
const PAINT = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D picture, mask, ramps;
uniform vec3 dyes;
uniform vec2 pairs;
uniform float pair, metal;
in vec2 at;
out vec4 color;
vec3 shade(int which, int v) { return texelFetch(ramps, ivec2(v, which), 0).rgb; }
void main() {
  // The first row of a picture is its top; that of a drawing is its foot.
  vec2 from = vec2(at.x, 1.0 - at.y);
  vec4 paint = texture(picture, from);
  vec4 share = floor(texture(mask, from) * 255.0 + 0.5);
  // By hand it is read back from a canvas, which keeps colours only as fine as their alpha.
  share.rgb = floor(floor(share.rgb * share.a / 255.0 + 0.5) * 255.0 / max(share.a, 1.0) + 0.5);
  int v = int(paint.g * 255.0 + 0.5);
  color = paint;
  color.a *= 1.0 - (1.0 - share.a / 255.0) * metal;
  if (share.g > pair && share.r > pair) {
    if (pairs.x > 0.0) { color.rgb = shade(3, v); return; }
  } else if (share.g > pair && share.b > pair && pairs.y > 0.0) { color.rgb = shade(4, v); return; }
  share.rgb *= dyes;
  float sum = share.r + share.g + share.b;
  if (sum < 5.0) return;
  float whole = max(255.0, sum);
  color.rgb = paint.rgb * (1.0 - sum / whole)
    + (shade(0, v) * share.r + shade(1, v) * share.g + shade(2, v) * share.b) / whole;
}`;

interface Dyer {
  gl: WebGL2RenderingContext;
  /** It has dyed something without an error. Asked only once: the page waits for the answer. */
  proven: boolean;
  set(dyeing: Dyeing): void;
}

function createDyer(): Dyer | null {
  const gl = document.createElement("canvas").getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    // It is read right after it was drawn, before the page goes on.
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, POINTS],
    [gl.FRAGMENT_SHADER, PAINT],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const where = (name: string) => gl.getUniformLocation(program, name);
  const [dyes, pairs, pair, metal] = [where("dyes"), where("pairs"), where("pair"), where("metal")];
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  ["picture", "mask", "ramps"].forEach((name, unit) => {
    gl.uniform1i(where(name), unit);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    const smooth = unit < 2 ? gl.LINEAR : gl.NEAREST;
    for (const [what, how] of [
      [gl.TEXTURE_MIN_FILTER, smooth],
      [gl.TEXTURE_MAG_FILTER, smooth],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, what, how);
  });
  return {
    gl,
    proven: false,
    set({ picture, mask, ramps, legs, boots, ...how }) {
      const rows = new Uint8Array(256 * 5 * 4);
      [ramps[0], ramps[1], ramps[2], legs, boots].forEach((ramp, row) => {
        if (!ramp) return;
        for (let v = 0; v < 256; v++)
          rows.set(ramp.subarray(v * 3, v * 3 + 3), (row * 256 + v) * 4);
      });
      [picture, mask].forEach((image, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      });
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 5, 0, gl.RGBA, gl.UNSIGNED_BYTE, rows);
      gl.uniform3f(dyes, ramps[0] ? 1 : 0, ramps[1] ? 1 : 0, ramps[2] ? 1 : 0);
      gl.uniform2f(pairs, legs ? 1 : 0, boots ? 1 : 0);
      gl.uniform1f(pair, how.pair);
      gl.uniform1f(metal, how.metal);
    },
  };
}

/** Made when somebody is first dyed. Null: this browser cannot, or no longer. */
let dyer: Dyer | null | undefined;

/** The dyed picture; null where the graphics chip cannot, and it must be done by hand. */
export function dyeOnChip(dyeing: Dyeing): HTMLCanvasElement | null {
  if (dyer === undefined) dyer = createDyer();
  if (!dyer) return null;
  const { gl } = dyer;
  const { width, height } = dyeing.picture;
  const drawing = gl.canvas as HTMLCanvasElement;
  if (drawing.width !== width || drawing.height !== height)
    [drawing.width, drawing.height] = [width, height];
  gl.viewport(0, 0, width, height);
  dyer.set(dyeing);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  const pen = canvas.getContext("2d");
  if (!pen || gl.isContextLost() || (!dyer.proven && gl.getError() !== gl.NO_ERROR)) {
    dyer = null;
    return null;
  }
  dyer.proven = true;
  pen.drawImage(drawing, 0, 0);
  return canvas;
}
