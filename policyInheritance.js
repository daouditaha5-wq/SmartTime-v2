/* ══════════════════════════════════════════════════════════════════
   SmartTime — policyInheritance.js
   ══════════════════════════════════════════════════════════════════
   Pure cascade-merge utility. No storage, no DOM — just the algorithm
   that turns four partial policy objects into one effective policy:

     Platform Default → Company Policy → Location Policy → Employee Exception

   Each level only needs to specify the fields it OVERRIDES; anything
   omitted falls through to the level above. This file's only job is
   the deep-merge + "what level did this value come from" bookkeeping
   that the rest of the Policy Engine and its UI depend on.
   ══════════════════════════════════════════════════════════════════ */

const PolicyInheritance=(function(){

  const LEVELS=['platform','company','location','employee']; // low → high precedence

  function isPlainObject(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}

  // Deep-merges `override` onto `base`, returning a NEW object (never
  // mutates inputs). Arrays are replaced wholesale (not concatenated) —
  // that's the correct semantic for policy config (e.g. a company's
  // list of "allowed break types" should fully replace the platform
  // default list, not merge with it).
  function deepMerge(base,override){
    if(!isPlainObject(base))return override===undefined?base:override;
    if(!isPlainObject(override))return override===undefined?{...base}:override;
    const out={...base};
    Object.keys(override).forEach(key=>{
      if(isPlainObject(override[key])&&isPlainObject(base[key])){
        out[key]=deepMerge(base[key],override[key]);
      }else{
        out[key]=override[key];
      }
    });
    return out;
  }

  // Resolves the effective policy from an ordered stack of partial
  // policies (any may be null/undefined — meaning "no override at
  // this level"). Returns { value, sources } where sources maps each
  // leaf field path to the level it was ultimately set at — this is
  // what lets the UI show "inherited from Company" vs "overridden
  // here" badges without re-deriving it from scratch.
  function resolve(levelPolicies){
    // levelPolicies: {platform, company, location, employee} — each optional
    let merged={};
    const sources={};
    LEVELS.forEach(level=>{
      const partial=levelPolicies[level];
      if(!partial)return;
      merged=deepMerge(merged,partial);
      trackSources(partial,level,sources,[]);
    });
    return{value:merged,sources};
  }

  function trackSources(obj,level,sources,path){
    if(!isPlainObject(obj)){
      sources[path.join('.')]=level;
      return;
    }
    Object.keys(obj).forEach(key=>{
      const nextPath=[...path,key];
      if(isPlainObject(obj[key]))trackSources(obj[key],level,sources,nextPath);
      else sources[nextPath.join('.')]=level;
    });
  }

  // Convenience: get a single dotted-path value out of a resolved
  // policy object, e.g. getPath(resolved.value, 'overtime.dailyThresholdHours')
  function getPath(obj,path){
    return path.split('.').reduce((acc,key)=>(acc&&acc[key]!==undefined?acc[key]:undefined),obj);
  }

  return{LEVELS,deepMerge,resolve,getPath};
})();
