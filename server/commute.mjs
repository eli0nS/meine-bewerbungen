import { setTimeout as delay } from 'node:timers/promises';

const agent='Meine Bewerbungen/0.1 (https://github.com/eli0nS/meine-bewerbungen)';
const berlinDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',dateStyle:'short'});
const berlinOffset=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',timeZoneName:'shortOffset'});
const fold=text=>text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();
const starts=new Map();
const geocodes=new Map();

async function fetchMap(url, interval=0) {
  const host=url.hostname;
  const at=Math.max(Date.now(),starts.get(host)||0);
  if(interval) {
    starts.set(host,at+interval);
    if(at>Date.now()) await delay(at-Date.now());
  }
  const response=await fetch(url,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!response.ok) throw new Error('Kartendienst nicht erreichbar.');
  return response.json();
}

function locate(query, matches, reference=query) {
  const key=fold(reference);
  if(geocodes.has(key)) return geocodes.get(key);
  const request=(async()=>{
    const url=new URL('https://photon.komoot.io/api/');
    url.search=new URLSearchParams({q:query,lang:'de',countrycode:'DE',limit:5});
    const result=await fetchMap(url,1100);
    for(const feature of result.features||[]) {
      const coordinates=feature.geometry?.coordinates;
      if(feature.properties?.countrycode==='DE'&&matches(feature.properties)&&feature.geometry?.type==='Point'&&
        Array.isArray(coordinates)&&coordinates.length===2&&coordinates.every(Number.isFinite)&&
        Math.abs(coordinates[0])<=180&&Math.abs(coordinates[1])<=90) return coordinates;
    }
    return null;
  })();
  if(geocodes.size>=256) geocodes.delete(geocodes.keys().next().value);
  geocodes.set(key,request);
  void request.then(point=>{if(!point&&geocodes.get(key)===request) geocodes.delete(key);},()=>{
    if(geocodes.get(key)===request) geocodes.delete(key);
  });
  return request;
}

function publicStart(query) {
  const postal=query.match(/^(\d{5})(?:\s+(.+))?$/u);
  return locate(postal?.[1]||query,p=>postal
    ? p.osm_value==='postcode'&&p.name===postal[1]&&(!postal[2]||fold(p.city||'')===fold(postal[2]))
    : Boolean(p.name&&p.city)&&['railway','public_transport','place','amenity','tourism','leisure'].includes(p.osm_key)&&
      fold(query)===fold(p.name+' '+p.city),query);
}

export function workplaceAddress(job) {
  const explicit=job.description.match(/(?:Arbeitsort|Einsatzort|work location)\s*:\s*([^\n;·]{1,130})/iu)?.[1]||'';
  for(const value of [job.location,explicit]) {
    const address=value.match(/(?:^|[,·;]\s*)([\p{L}][\p{L} .’'-]+?)\s+(\d+[a-zA-Z]?)\s*,?\s+(\d{5})\s+([\p{L}][\p{L} .’'-]*)/u);
    if(address) {
      const [text,street,number,zip,city]=address;
      return {text:text.replace(/^[,·;]\s*/, '').trim(),street,number,zip,city:city.trim()};
    }
  }
  return null;
}

const within=(journey,prefs)=>journey&&journey.legs.every(leg=>leg.distance<=Number(prefs.commuteKm)*1000)&&
  journey.legs.reduce((total,leg)=>total+leg.duration,0)<=Number(prefs.commuteMinutes)*60;

async function roadJourney(origin,destination,mode) {
  const points=[origin,destination,origin].map(point=>point.join(',')).join(';');
  const url=new URL(`https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${points}`);
  url.search=new URLSearchParams({overview:'false',generate_hints:'false',continue_straight:'false',radiuses:'200;200;200'});
  const result=await fetchMap(url,1100);
  const legs=result.routes?.[0]?.legs;
  return legs?.length===2&&legs.every(leg=>Number.isFinite(leg.distance)&&Number.isFinite(leg.duration)&&leg.distance>=0&&leg.duration>=0)
    ? {mode,legs}:null;
}

function nextWeekday() {
  const day=new Date(berlinDay.format(new Date())+'T12:00:00Z');
  do { day.setUTCDate(day.getUTCDate()+1); } while(day.getUTCDay()===0||day.getUTCDay()===6);
  const offset=Number(berlinOffset.formatToParts(day).find(part=>part.type==='timeZoneName').value.replace('GMT',''));
  return {date:day.toISOString().slice(0,10),offset};
}

function geometryDistance(geometry) {
  const {points,precision}=geometry||{};
  if(typeof points!=='string'||!Number.isInteger(precision)||precision<5||precision>7) return NaN;
  let index=0,latitude=0,longitude=0,distance=0,count=0;
  const radians=Math.PI/(180*10**precision);
  function delta() {
    let value=0;
    for(let shift=0;shift<30&&index<points.length;shift+=5) {
      const byte=points.charCodeAt(index++)-63;
      if(byte<0||byte>63) break;
      value|=(byte&31)<<shift;
      if(byte<32) return value&1?~(value>>>1):value>>>1;
    }
    return NaN;
  }
  while(index<points.length) {
    const dy=delta(),dx=delta();
    if(!Number.isFinite(dx+dy)) return NaN;
    const a=Math.sin(dy*radians/2)**2+Math.cos(latitude*radians)*Math.cos((latitude+dy)*radians)*Math.sin(dx*radians/2)**2;
    if(count++) distance+=12742000*Math.asin(Math.min(1,Math.sqrt(a)));
    latitude+=dy;
    longitude+=dx;
    if(Math.abs(latitude*radians)>Math.PI/2||Math.abs(longitude*radians)>Math.PI) return NaN;
  }
  return count>=2?distance:NaN;
}

async function transitLeg(origin,destination,time) {
  const url=new URL('https://api.transitous.org/api/v6/plan');
  url.search=new URLSearchParams({fromPlace:[...origin].reverse().join(','),toPlace:[...destination].reverse().join(','),
    time:time.toISOString(),directModes:'',maxTravelTime:'120'});
  const result=await fetchMap(url);
  return (result.itineraries||[]).flatMap(itinerary=>{
    const start=Date.parse(itinerary.startTime),end=Date.parse(itinerary.endTime);
    const legs=itinerary.legs||[];
    const distance=legs.reduce((sum,leg)=>sum+(Number.isFinite(leg.distance)&&leg.distance>=0
      ? leg.distance:geometryDistance(leg.legGeometry)),0);
    const duration=(end-time.getTime())/1000;
    return legs.length&&start>=time.getTime()&&end>=start&&Number.isFinite(distance)&&distance>=0&&duration<=7200
      ? [{duration,distance}]:[];
  });
}

async function transitJourney(origin,destination,prefs,weekday) {
  const at=hour=>new Date(Date.parse(weekday.date+'T'+hour+':00Z')-weekday.offset*3600000);
  const [out,back]=await Promise.all([transitLeg(origin,destination,at('07:30')),transitLeg(destination,origin,at('17:00'))]);
  if(!out.length||!back.length) return null;
  const pairs=out.flatMap(go=>back.map(returning=>({mode:'transit',legs:[go,returning]})));
  return pairs.find(pair=>within(pair,prefs))||pairs[0];
}

export async function filterCommute(listings,prefs) {
  if(!prefs.commuteMode) return {listings};
  const commute={outside:0,unknown:0,startUnavailable:false,mode:prefs.commuteMode,km:prefs.commuteKm,minutes:prefs.commuteMinutes};
  const local=listings.map(job=>{
    const location=job.location.split(/[·;,]/).map(fold);
    const remote=location.some(part=>/^(?:100 )?(?:remote|home office|homeoffice)$/.test(part))&&
      !location.some(part=>/hybrid|vor ort|on site/.test(part));
    return {job,remote,address:remote?null:workplaceAddress(job)};
  });
  const origin=local.some(item=>item.address)?await publicStart(prefs.commuteStart).catch(()=>null):null;
  commute.startUnavailable=!origin&&local.some(item=>item.address);
  const weekday=nextWeekday();
  const accepted=[];
  const commuteOpen=[];
  for(const {job,remote,address} of local) {
    if(remote) {accepted.push({...job,commute:{mode:'remote'}});continue;}
    const street=text=>fold(text).replace(/str$/,'strasse');
    const destination=origin&&address&&await locate(address.text,p=>p.street&&street(p.street)===street(address.street)&&
      fold(p.housenumber||'')===fold(address.number)&&p.postcode===address.zip&&fold(p.city||'')===fold(address.city)).catch(()=>null);
    if(!destination) {
      commuteOpen.push({...job,commuteReason:!address?'Die genaue Arbeitsadresse steht nicht fest.':
        !origin?'Der öffentliche Startpunkt konnte nicht geprüft werden.':'Die Arbeitsadresse konnte auf der Karte nicht bestätigt werden.'});
      continue;
    }
    const configured=prefs.commuteMode==='transit-bike'?['transit','bike']:[prefs.commuteMode];
    const fallback=prefs.commuteMode!=='car'&&prefs.commuteCarCompany&&prefs.commuteCarSite&&
      (' '+fold(job.employer)+' ').includes(' '+fold(prefs.commuteCarCompany)+' ')&&
      (' '+fold(address.text)+' ').includes(' '+fold(prefs.commuteCarSite)+' ');
    const route=mode=>mode==='transit'?transitJourney(origin,destination,prefs,weekday):roadJourney(origin,destination,mode);
    const journeys=await Promise.all(configured.map(mode=>route(mode).catch(()=>null)));
    if(fallback&&!journeys.some(journey=>within(journey,prefs))) journeys.push(await route('car').catch(()=>null));
    const passed=journeys.find(journey=>within(journey,prefs));
    if(passed) {
      accepted.push({...job,commute:{mode:passed.mode,
        km:Math.ceil(Math.max(...passed.legs.map(leg=>leg.distance))/100)/10,
        minutes:Math.ceil(passed.legs.reduce((total,leg)=>total+leg.duration,0)/60)}});
    } else if(journeys.every(Boolean)) commute.outside++;
    else commuteOpen.push({...job,commuteReason:'Für mindestens ein gewähltes Verkehrsmittel konnte keine vollständige Route berechnet werden.'});
  }
  commute.unknown=commuteOpen.length;
  return {listings:accepted,commuteOpen,commute};
}
