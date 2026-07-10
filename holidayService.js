/* ══════════════════════════════════════════════════════════════════
   SmartTime — holidayService.js
   ══════════════════════════════════════════════════════════════════
   Holiday calendar management + the compliance-profile scaffolding
   (§10 of the brief: "every country should be configurable without
   changing code"). Each country profile is DATA — a list of national
   holiday rules — not a code branch, so adding "Germany" later means
   adding an entry to COUNTRY_PROFILES, not writing new logic.
   ══════════════════════════════════════════════════════════════════ */

const HolidayService=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));}
  function _uid(p='hol'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const CAL_KEY='st6_holiday_calendar';

  // ══════════════════════════════════════════════════════════════
  // COUNTRY COMPLIANCE PROFILES — data, not code. `rule` describes how
  // to compute the date each year: either a fixed month/day, or a
  // nth-weekday-of-month rule (e.g. "3rd Monday of February").
  // This is deliberately a small, honest starter set per country —
  // full statutory accuracy (especially observed-date shifting rules)
  // is a legal-research task, not something to fake as complete.
  // ══════════════════════════════════════════════════════════════
  const COUNTRY_PROFILES={
    CA:{name:'Canada',profileId:'canada_standard',holidays:[
      {name:"New Year's Day",rule:{type:'fixed',month:1,day:1}},
      {name:'Canada Day',rule:{type:'fixed',month:7,day:1}},
      {name:'Labour Day',rule:{type:'nthWeekday',month:9,weekday:1,n:1}},
      {name:'Christmas Day',rule:{type:'fixed',month:12,day:25}},
      {name:'Boxing Day',rule:{type:'fixed',month:12,day:26}},
    ]},
    US:{name:'United States',profileId:'us_standard',holidays:[
      {name:"New Year's Day",rule:{type:'fixed',month:1,day:1}},
      {name:'Independence Day',rule:{type:'fixed',month:7,day:4}},
      {name:'Labor Day',rule:{type:'nthWeekday',month:9,weekday:1,n:1}},
      {name:'Thanksgiving',rule:{type:'nthWeekday',month:11,weekday:4,n:4}},
      {name:'Christmas Day',rule:{type:'fixed',month:12,day:25}},
    ]},
    FR:{name:'France',profileId:'france_standard',holidays:[
      {name:"Jour de l'An",rule:{type:'fixed',month:1,day:1}},
      {name:'Fête du Travail',rule:{type:'fixed',month:5,day:1}},
      {name:'Fête Nationale',rule:{type:'fixed',month:7,day:14}},
      {name:'Noël',rule:{type:'fixed',month:12,day:25}},
    ]},
    GB:{name:'United Kingdom',profileId:'uk_standard',holidays:[
      {name:"New Year's Day",rule:{type:'fixed',month:1,day:1}},
      {name:'Christmas Day',rule:{type:'fixed',month:12,day:25}},
      {name:'Boxing Day',rule:{type:'fixed',month:12,day:26}},
    ]},
    AU:{name:'Australia',profileId:'australia_standard',holidays:[
      {name:"New Year's Day",rule:{type:'fixed',month:1,day:1}},
      {name:'Australia Day',rule:{type:'fixed',month:1,day:26}},
      {name:'Christmas Day',rule:{type:'fixed',month:12,day:25}},
    ]},
    CUSTOM:{name:'Custom / Other',profileId:'custom',holidays:[]},
  };

  function listCountryProfiles(){return Object.entries(COUNTRY_PROFILES).map(([code,p])=>({code,name:p.name,profileId:p.profileId}));}

  function _resolveRuleToDate(rule,year){
    if(rule.type==='fixed')return new Date(year,rule.month-1,rule.day);
    if(rule.type==='nthWeekday'){
      const d=new Date(year,rule.month-1,1);
      let count=0;
      while(d.getMonth()===rule.month-1){
        if(d.getDay()===rule.weekday){count++;if(count===rule.n)return new Date(d);}
        d.setDate(d.getDate()+1);
      }
    }
    return null;
  }

  // Generates the recurring national holidays for a given country+year
  // as calendar entries — used to seed a company's holiday calendar,
  // not stored as-is (a company can then edit/remove individual ones).
  function generateNationalHolidays(countryCode,year){
    const profile=COUNTRY_PROFILES[countryCode];
    if(!profile)return[];
    return profile.holidays.map(h=>{
      const date=_resolveRuleToDate(h.rule,year);
      return date?{name:h.name,date:date.toISOString().split('T')[0],scope:'national',recurring:true,country:countryCode}:null;
    }).filter(Boolean);
  }

  // ══════════════════════════════════════════════════════════════
  // HOLIDAY CALENDAR CRUD (national/provincial/company/location,
  // recurring or one-time)
  // ══════════════════════════════════════════════════════════════
  function listHolidays(companyId,{locationId,year}={}){
    let rows=(_get(CAL_KEY)||[]).filter(h=>h.companyId===companyId||h.scope==='national');
    if(locationId)rows=rows.filter(h=>!h.locationId||h.locationId===locationId);
    if(year)rows=rows.filter(h=>h.date.startsWith(String(year)));
    return rows.sort((a,b)=>a.date.localeCompare(b.date));
  }
  function addHoliday(companyId,holiday){
    const rows=_get(CAL_KEY)||[];
    const rec={id:_uid(),companyId,scope:holiday.scope||'company',locationId:holiday.locationId||null,
      name:holiday.name,date:holiday.date,recurring:!!holiday.recurring,
      holidayPayEligible:holiday.holidayPayEligible!==false,createdAt:new Date().toISOString()};
    rows.push(rec);_set(CAL_KEY,rows);
    return rec;
  }
  function removeHoliday(holidayId){
    _set(CAL_KEY,(_get(CAL_KEY)||[]).filter(h=>h.id!==holidayId));
  }
  function seedFromCountry(companyId,countryCode,year){
    const generated=generateNationalHolidays(countryCode,year);
    const rows=_get(CAL_KEY)||[];
    generated.forEach(h=>{
      const exists=rows.some(r=>r.companyId===companyId&&r.date===h.date&&r.name===h.name);
      if(!exists)rows.push({id:_uid(),companyId,scope:'national',locationId:null,name:h.name,date:h.date,recurring:true,holidayPayEligible:true,createdAt:new Date().toISOString()});
    });
    _set(CAL_KEY,rows);
    return generated.length;
  }
  function isHoliday(companyId,dateStr,locationId){
    return listHolidays(companyId,{locationId}).some(h=>h.date===dateStr);
  }

  return{COUNTRY_PROFILES,listCountryProfiles,generateNationalHolidays,listHolidays,addHoliday,removeHoliday,seedFromCountry,isHoliday};
})();
