const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/auth-token.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { userFromToken, tokenExpiresAt } = mod.exports;

const jwt = (payload) =>
  `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
const now = Math.floor(Date.now() / 1000);

test('a live token yields the user and its expiry', () => {
  const token = jwt({ sub: 'u1', role: 'haydovchi', exp: now + 3600 });
  assert.equal(userFromToken(token).canDriveEdit, true);
  assert.equal(tokenExpiresAt(token), (now + 3600) * 1000);
});

test('an expired token is refused unless a refresh is pending', () => {
  const token = jwt({ sub: 'u1', role: 'haydovchi', exp: now - 60 });
  assert.equal(userFromToken(token), null);
  assert.equal(userFromToken(token, true).id, 'u1');
});

test('a token without exp or a broken token is never accepted', () => {
  assert.equal(userFromToken(jwt({ sub: 'u1' }), true), null);
  assert.equal(userFromToken('garbage', true), null);
  assert.equal(tokenExpiresAt('garbage'), null);
});
