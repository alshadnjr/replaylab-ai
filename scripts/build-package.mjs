// Builds the folder that goes to npm. The workspaces are private, so the server and the
// shared code are bundled into one package next to the built web app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'package');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

const { name, version, description, license, repository, homepage, bugs, engines, keywords } =
  read('package.json');
const { '@replaylab-ai/shared': _shared, ...dependencies } = read('server/package.json').dependencies;

fs.rmSync(out, { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: ['server/src/cli.ts'],
  outdir: path.join(out, 'dist'),
  bundle: true,
  splitting: true,
  platform: 'node',
  format: 'esm',
  target: 'node22.5',
  external: Object.keys(dependencies),
  alias: { '@replaylab-ai/shared': path.join(root, 'shared/src/index.ts') },
});

fs.cpSync(path.join(root, 'web/dist'), path.join(out, 'web/dist'), { recursive: true });
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE'));

// People who install from npm have no repository folder, so they need the npx commands.
function rewrite(text, replacements) {
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw new Error(`Text to replace was not found: ${from}`);
    text = text.replaceAll(from, () => to);
  }
  return text;
}
const npxCommand = ['npm run replaylab --', 'npx replaylab-ai'];
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
fs.writeFileSync(
  path.join(out, 'README.md'),
  rewrite(readme, [
    [
      '> Replaylab is not on npm yet, so the commands below use `npm run replaylab --` from this folder.\n\n',
      '',
    ],
    [
      'git clone https://github.com/alshadnjr/replaylab-ai.git\ncd replaylab-ai\nnpm install\nnpm run build\nnpm start',
      npxCommand[1],
    ],
    ['- [ ] Publish to npm\n', ''],
    npxCommand,
    ...['](docs/screenshot', '](docs/demo', '"docs/logo'].map((start) => [
      start,
      start.replace('docs/', 'https://raw.githubusercontent.com/alshadnjr/replaylab-ai/main/docs/'),
    ]),
  ])
);
const assets = path.join(out, 'web/dist/assets');
const script = fs.readdirSync(assets).find((file) => /^index-.*\.js$/.test(file));
const scriptPath = path.join(assets, script);
fs.writeFileSync(scriptPath, rewrite(fs.readFileSync(scriptPath, 'utf8'), [npxCommand]));
fs.writeFileSync(
  path.join(out, 'package.json'),
  `${JSON.stringify(
    {
      name,
      version,
      description,
      keywords,
      license,
      repository,
      homepage,
      bugs,
      type: 'module',
      engines,
      bin: { 'replaylab-ai': 'dist/cli.js', replaylab: 'dist/cli.js' },
      files: ['dist', 'web/dist'],
      dependencies,
    },
    null,
    2
  )}\n`
);
console.log(`Built ${name}@${version} in ${out}`);
