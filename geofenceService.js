/* ══════════════════════════════════════════════════════════════════
   SmartTime — geofenceService.js
   ══════════════════════════════════════════════════════════════════
   Geofence CRUD + the centralized GPS validation function. Prior
   modules (Attendance, Employee Mobile App) each had their own local
   haversine() copy for a single hardcoded geofence — this file is the
   canonical version going forward, with per-location geofences and
   the exceptions/remote-work rules the brief asks for. Existing call
   sites are NOT rewritten to use this (see integration notes in the
   architecture doc) — this is the new central implementation ready
   for them to adopt.
   ══════════════════════════════════════════════════════════════════ */

const GeofenceService=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));}
  function _uid(p='geo'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const GEO_KEY='st6_geofences';

  function haversineMeters(lat1,lng1,lat2,lng2){
    const R=6371000;const r=x=>x*Math.PI/180;
    const a=Math.sin(r(lat2-lat1)/2)**2+Math.cos(r(lat1))*Math.cos(r(lat2))*Math.sin(r(lng2-lng1)/2)**2;
    return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
  }

  // ── CRUD ──────────────────────────────────────────────────────
  function listGeofences(companyId,locationId){
    let rows=(_get(GEO_KEY)||[]).filter(g=>g.companyId===companyId);
    if(locationId)rows=rows.filter(g=>g.locationId===locationId);
    return rows;
  }
  function saveGeofence(companyId,locationId,{lat,lng,radiusMeters,label}){
    const rows=_get(GEO_KEY)||[];
    const existingIx=rows.findIndex(g=>g.companyId===companyId&&g.locationId===locationId);
    const rec={id:existingIx>-1?rows[existingIx].id:_uid(),companyId,locationId,lat,lng,radiusMeters,label:label||'Primary',updatedAt:new Date().toISOString()};
    if(existingIx>-1)rows[existingIx]=rec;else rows.push(rec);
    _set(GEO_KEY,rows);
    return rec;
  }
  function removeGeofence(geofenceId){
    _set(GEO_KEY,(_get(GEO_KEY)||[]).filter(g=>g.id!==geofenceId));
  }

  // ── VALIDATION ────────────────────────────────────────────────
  // The single function everything else should call: given a punch's
  // GPS coordinates and the resolved policy for that context, decide
  // if the punch is inside an allowed zone. Honors gpsDisabled,
  // remoteWorkAllowed, and per-location exceptions from the policy —
  // not just distance math.
  function validatePunchLocation(companyId,locationId,{lat,lng,accuracyMeters},context={}){
    const cfg=(typeof PolicyEngine!=='undefined')?PolicyEngine.geofenceConfig(companyId,context):{required:true,radiusMeters:150,accuracyThresholdMeters:50,remoteWorkAllowed:false};

    if(!cfg.required)return{valid:true,reason:'gps_not_required'};
    if(cfg.remoteWorkAllowed)return{valid:true,reason:'remote_work_allowed'};
    if(lat==null||lng==null)return{valid:false,reason:'no_gps_data'};
    if(accuracyMeters!=null&&cfg.accuracyThresholdMeters&&accuracyMeters>cfg.accuracyThresholdMeters)
      return{valid:false,reason:'accuracy_too_low',accuracyMeters};

    const geofences=listGeofences(companyId,locationId);
    if(!geofences.length)return{valid:true,reason:'no_geofence_configured'}; // nothing configured = don't block

    for(const g of geofences){
      const dist=haversineMeters(lat,lng,g.lat,g.lng);
      const radius=g.radiusMeters||cfg.radiusMeters;
      if(dist<=radius)return{valid:true,reason:'within_geofence',distanceMeters:Math.round(dist),geofenceId:g.id};
    }
    const nearest=geofences.map(g=>haversineMeters(lat,lng,g.lat,g.lng)).sort((a,b)=>a-b)[0];
    return{valid:false,reason:'outside_geofence',distanceMeters:Math.round(nearest)};
  }

  return{haversineMeters,listGeofences,saveGeofence,removeGeofence,validatePunchLocation};
})();
