/* ══════════════════════════════════════════════════════════════════
   SmartTime — tests/setup.js
   ══════════════════════════════════════════════════════════════════
   Minimal browser-environment shim so the shared service files (built
   to run in a browser via <script src>, where top-level `const X = ...`
   becomes available to every OTHER <script> tag on the same page via
   shared lexical scope — NOT via `window.X`) can be loaded and
   exercised under Node's built-in test runner.

   Node's CommonJS `require()` wraps each file in its own function
   scope, so a plain require() would NOT expose these top-level consts
   at all — that's a real mismatch between browser-script semantics and
   Node module semantics, not a bug in the service files themselves
   (which are correctly written for their actual runtime environment).
   loadBrowserScript() below bridges that gap for testing purposes only,
   without requiring any change to the shipped files.
   ══════════════════════════════════════════════════════════════════ */
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const store=new Map();
global.localStorage={
  getItem:(k)=>store.has(k)?store.get(k):null,
  setItem:(k,v)=>store.set(k,String(v)),
  removeItem:(k)=>store.delete(k),
  clear:()=>store.clear(),
};
global.window={SMARTTIME_SUPABASE_URL:'',SMARTTIME_SUPABASE_KEY:''};
const _origWarn=global.console.warn;
global.console.warn=()=>{}; // service files warn about no-Supabase-configured; silence expected noise

// Loads a shipped browser <script> file and exposes its top-level
// `const <name> = ...` declarations onto `global`, exactly as they'd
// be implicitly visible to a later <script> tag on the same page.
function loadBrowserScript(relativePath,globalNames){
  const filePath=path.join(__dirname,'..',relativePath);
  const source=fs.readFileSync(filePath,'utf8');
  const exposeLines=globalNames.map(n=>`globalThis.${n}=${n};`).join('\n');
  vm.runInThisContext(source+'\n'+exposeLines,{filename:filePath});
}

module.exports={resetStorage:()=>store.clear(),loadBrowserScript};
