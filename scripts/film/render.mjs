// Run from the project root: node scripts/film/render.mjs
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
const { chromium } = createRequire(
  new URL("../../apps/market/package.json", import.meta.url),
)("@playwright/test");
const duration = 20,
  rate = 48000,
  fps = 30;
const track = new Float32Array(duration * rate);
function tone(start, len, note, gain, decay = 4, bend = 0) {
  const hz = 440 * 2 ** ((note - 69) / 12);
  for (
    let i = 0;
    i < len * rate && i + Math.round(start * rate) < track.length;
    i++
  ) {
    const t = i / rate,
      phase = 2 * Math.PI * (hz * t + bend * (1 - Math.exp(-40 * t)));
    const env =
      gain * Math.min(1, t * 130, (len - t) * 18) * Math.exp(-decay * t);
    track[Math.round(start * rate) + i] +=
      env *
      (Math.sin(phase) +
        0.18 * Math.sin(2.003 * phase) +
        0.07 * Math.sin(3 * phase));
  }
}
const chords = [
  [50, 57, 61, 66, 69],
  [45, 52, 56, 61, 64],
  [47, 54, 57, 62, 66],
  [43, 50, 57, 59, 62],
];
for (let bar = 0; bar < 10; bar++) {
  const chord = chords[bar >= 8 ? 0 : bar % 4],
    start = bar * 2;
  chord.forEach((n, i) =>
    tone(start + 0.034 * i, 1.98, n, i ? 0.076 : 0.145, 1.7),
  );
  if (bar !== 9) {
    for (const [i, j] of bar % 2
      ? [
          [1, 3],
          [2.5, 4],
          [5, 2],
          [6, 1],
        ]
      : [
          [1.5, 2],
          [3, 4],
          [4, 3],
          [6.5, 2],
        ])
      tone(start + i * 0.25, 0.8, chord[j] + 12, 0.083, 5);
    if (bar > 0)
      for (const offset of [0, 1]) tone(start + offset, 0.23, 34, 0.145, 16, 2);
  }
}
for (const start of [2.5, 5, 8, 11, 14, 17]) {
  tone(start, 0.09, 82, 0.097, 33, 4);
  tone(start + 0.042, 0.22, 78, 0.059, 14);
}
for (let i = 0; i < track.length; i++)
  track[i] *= Math.min(1, (track.length - i) / rate);
const logo = readFileSync("site/capx.svg", "base64");
const browser = await chromium.launch();
try {
  await Promise.all(
    ["zh", "en"].map(async (lang) => {
      const page = await browser.newPage();
      await page.addScriptTag({ path: "scripts/film/scene.js" });
      await page.evaluate(
        ([logo, lang]) => window.setup(logo, lang),
        [logo, lang],
      );
      const frame = async (t, poster = false) =>
        Buffer.from(
          await page.evaluate(([t, p]) => window.frame(t, p), [t, poster]),
          "base64",
        );
      const name = "site/capx-" + lang;
      writeFileSync(name + ".jpg", await frame(2.43, true));
      const encoder = spawn(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-y",
          "-f",
          "image2pipe",
          "-framerate",
          "30",
          "-vcodec",
          "mjpeg",
          "-i",
          "pipe:0",
          "-f",
          "f32le",
          "-ar",
          "48000",
          "-ac",
          "1",
          "-i",
          "pipe:3",
          "-c:v",
          "libx264",
          "-threads",
          "4",
          "-preset",
          "fast",
          "-crf",
          "17",
          "-pix_fmt",
          "yuv420p",
          "-g",
          "60",
          "-c:a",
          "aac",
          "-b:a",
          "112k",
          "-movflags",
          "+faststart",
          name + ".mp4",
        ],
        { stdio: ["pipe", "ignore", "inherit", "pipe"] },
      );
      const done = once(encoder, "close");
      encoder.stdio[3].end(Buffer.from(track.buffer));
      for (let i = 0; i < duration * fps; i++) {
        if (!encoder.stdin.write(await frame(i / fps)))
          await once(encoder.stdin, "drain");
      }
      encoder.stdin.end();
      if ((await done)[0]) throw Error("Encode failed");
      console.log(name);
    }),
  );
} finally {
  await browser.close();
}
