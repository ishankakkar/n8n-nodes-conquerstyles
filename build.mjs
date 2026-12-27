// Builds dist/: the TypeScript of the nodes, the shared client turned into the module form n8n loads, and the icon.
// The client comes from lib/client.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(here, ...p);
const ts = createRequire(import.meta.url)('typescript');

fs.rmSync(at('dist'), { recursive: true, force: true });
fs.copyFileSync(at('lib', 'client', 'index.d.ts'), at('client.d.ts'));

const config = ts.parseJsonConfigFileContent(ts.readConfigFile(at('tsconfig.json'), ts.sys.readFile).config, ts.sys, here);
const program = ts.createProgram(config.fileNames, config.options);
const emitted = program.emit();
const faults = ts.getPreEmitDiagnostics(program).concat(emitted.diagnostics);
if (faults.length) {
  console.error(ts.formatDiagnostics(faults, { getCurrentDirectory: () => here, getCanonicalFileName: (f) => f, getNewLine: () => '\n' }));
  process.exit(1);
}

// the client over plain JSON: n8n verifies no package that speaks MCP to its service, so nothing of that is in what is packed
for (const [from, to] of [['plain.js', 'client.js'], ['core.js', 'core.js']]) {
  const made = ts.transpileModule(fs.readFileSync(at('lib', 'client', from), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  if (/jsonrpc|tools\/call/i.test(made.outputText)) throw new Error(`${from} speaks MCP`);
  fs.writeFileSync(at('dist', to), made.outputText);
}
for (const f of ['conquerstyles.svg', 'conquerstyles.dark.svg']) fs.copyFileSync(at('nodes', 'ConquerStyles', f), at('dist', 'nodes', 'ConquerStyles', f));
console.log('built dist/');
