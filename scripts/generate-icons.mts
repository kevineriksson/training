/** Generates the PWA icon set from a single inline SVG so the home-screen icon matches the
 * app's own palette: near-black ground, one accent colour. */
import fs from "fs";
import path from "path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public", "icons");
const SIZES = [192, 512];

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#0a0a0a"/>
  <g stroke="#4ade80" stroke-width="34" stroke-linecap="round" fill="none">
    <path d="M132 200v112"/>
    <path d="M380 200v112"/>
    <path d="M92 232v48"/>
    <path d="M420 232v48"/>
    <path d="M132 256h248"/>
  </g>
</svg>`;

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const source = Buffer.from(svg);

  for (const size of SIZES) {
    const file = path.join(OUT_DIR, `icon-${size}.png`);
    await sharp(source).resize(size, size).png().toFile(file);
    console.log(`Wrote ${path.relative(process.cwd(), file)}`);
  }

  // Maskable icon: same mark inset so Android's safe-zone crop can't clip it.
  const maskableSvg = svg.replace('viewBox="0 0 512 512"', 'viewBox="-64 -64 640 640"');
  const maskableFile = path.join(OUT_DIR, "icon-maskable-512.png");
  await sharp(Buffer.from(maskableSvg)).resize(512, 512).png().toFile(maskableFile);
  console.log(`Wrote ${path.relative(process.cwd(), maskableFile)}`);

  const appleFile = path.join(OUT_DIR, "apple-touch-icon.png");
  await sharp(source).resize(180, 180).png().toFile(appleFile);
  console.log(`Wrote ${path.relative(process.cwd(), appleFile)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
