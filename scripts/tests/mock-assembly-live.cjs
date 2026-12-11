'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(process.cwd());
require('dotenv').config({ path: path.join(root, '.env') });
require('dotenv').config({ path: path.join(root, '.env.local'), override: true });

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (typeof request === 'string' && request.startsWith('@/')) {
    request = path.join(root, request.slice(2));
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

require.extensions['.ts'] = function transpile(module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
};

async function main() {
  const { assembleMock } = require('../../utils/mockService.ts');
  for (const exam of ['upsc', 'ssc', 'tnpsc']) {
    const started = Date.now();
    const paper = await assembleMock(exam);
    const expected = paper?.config.sections.reduce((sum, section) => sum + section.count, 0) || 0;
    const elapsedMs = Date.now() - started;
    const result = { exam, elapsedMs, expected, received: paper?.totalQuestions || 0, complete: !!paper && paper.totalQuestions === expected };
    console.log(JSON.stringify(result));
    if (!result.complete || elapsedMs > 20_000) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
