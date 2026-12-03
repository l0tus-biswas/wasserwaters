// Build: self-hosted fonts, tree-shaken + minified Three.js bundle, inlined critical CSS/JS.
import {build, transform} from 'esbuild';
import fs from 'node:fs';

const dist = 'dist';
fs.rmSync(dist, {recursive: true, force: true});
fs.mkdirSync(`${dist}/assets/fonts`, {recursive: true});

// fonts (latin subset only, woff2)
const fonts = [
  ['node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'manrope-latin.woff2'],
  ['node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2', 'instrument-serif-italic.woff2'],
];
for (const [src, name] of fonts) fs.copyFileSync(src, `${dist}/assets/fonts/${name}`);
const fontCss = `@font-face{font-family:Manrope;font-style:normal;font-weight:200 800;font-display:swap;src:url(assets/fonts/manrope-latin.woff2) format("woff2")}
@font-face{font-family:"Instrument Serif";font-style:italic;font-weight:400;font-display:swap;src:url(assets/fonts/instrument-serif-italic.woff2) format("woff2")}`;

// css (inlined = no render-blocking request)
const css = (await transform(fontCss + fs.readFileSync('src/style.css', 'utf8'), {loader: 'css', minify: true})).code;

// 3D scene bundle (hashed -> immutable caching)
const out = await build({
  entryPoints: ['src/scene.js'], bundle: true, minify: true, format: 'esm', target: 'es2020',
  outdir: `${dist}/assets`, entryNames: 'scene-[hash]', metafile: true, legalComments: 'none', treeShaking: true,
});
const sceneFile = Object.keys(out.metafile.outputs).find(f => f.endsWith('.js')).split('/').pop();

// page script (small, inline)
const main = (await transform(fs.readFileSync('src/main.js', 'utf8'), {minify: true, target: 'es2020'})).code;

const drop = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 40"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fe8ff"/><stop offset="1" stop-color="#1b86d6"/></linearGradient></defs><path d="M16 1C16 1 3 16 3 26a13 13 0 0 0 26 0C29 16 16 1 16 1z" fill="url(#g)"/><path d="M8 27q4-4 8 0t8 0" fill="none" stroke="#031225" stroke-width="2" stroke-linecap="round"/></svg>')}`;
const head = `<link rel="icon" href="${drop}">
<link rel="preload" href="assets/fonts/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/instrument-serif-italic.woff2" as="font" type="font/woff2" crossorigin>
<link rel="modulepreload" href="assets/${sceneFile}">
<meta property="og:type" content="website">
<meta property="og:title" content="Wasser — 20-litre jar water, bulk supply from our own plant">
<meta property="og:description" content="Filled and sealed at our own plant, delivered in bulk. Place a bulk order online.">
<meta name="twitter:card" content="summary">`;

let html = fs.readFileSync('src/index.html', 'utf8')
  .replace('<!--FONTS-->', head)
  .replace('<!--CSS-->', `<style>${css}</style>`)
  .replace('<!--MAIN-->', () => `<script>${main}</script>`)
  .replace('<!--SCENE-->', `<script type="module" src="assets/${sceneFile}"></script>`);
fs.writeFileSync(`${dist}/index.html`, html);
fs.writeFileSync(`${dist}/robots.txt`, 'User-agent: *\nAllow: /\n');

fs.copyFileSync('design/wasser-jar.svg', `${dist}/assets/jar.svg`);
const kb = f => (fs.statSync(f).size / 1024).toFixed(1) + ' KB';
console.log('index.html', kb(`${dist}/index.html`), '| scene', sceneFile, kb(`${dist}/assets/${sceneFile}`));
