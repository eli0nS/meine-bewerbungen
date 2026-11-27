import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterCommute } from '../server/commute.mjs';

test('Commute uses both legs and only allows a location-specific car fallback',async()=>{
  const original=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async url=>{
    calls.push(url);
    if(url.hostname==='photon.komoot.io') {
      const query=url.searchParams.get('q');
      const number=query.match(/(\d+)\s*,\s*80995/)?.[1];
      const attributes=number?{street:'Beispielweg',housenumber:number,postcode:'80995'}:{osm_key:'railway',name:'Musterbahnhof'};
      return Response.json({features:[{properties:{...attributes,city:'München',countrycode:'DE'},
        geometry:{type:'Point',coordinates:[number?11+Number(number)/1000:11,48]}}]});
    }
    if(url.hostname==='api.transitous.org') {
      const requested=Date.parse(url.searchParams.get('time'));
      return Response.json({itineraries:[{startTime:new Date(requested+120000).toISOString(),
        endTime:new Date(requested+1860000).toISOString(),legs:[{distance:5000}]}]});
    }
    const [,destination]=url.pathname.split('/').at(-1).split(';');
    const car=url.pathname.includes('routed-car');
    const near=destination.startsWith('11.001,');
    const time=near&&!car?1800:900;
    const returnDistance=near||car?20000:20001;
    return Response.json({routes:[{legs:[{distance:12000,duration:time},{distance:returnDistance,duration:time}]}]});
  };
  try {
    const posting=(employer,location)=>({employer,location,description:'Die Stelle entwickelt und prüft technische Systeme.'});
    const result=await filterCommute([
      posting('Beispiel AG','Beispielweg 1, 80995 München'),
      posting('Musterwerk GmbH','Beispielweg 2, 80995 München'),
      posting('Anderes Werk','Beispielweg 3, 80995 München'),
      posting('Nur Stadt bekannt','München'),
      posting('Remote GmbH','München · Remote'),
      posting('Hybrid GmbH','München · Remote · Hybrid')
    ],{commuteStart:'Musterbahnhof München',commuteMode:'transit-bike',commuteKm:'20',commuteMinutes:'60',
      commuteCarCompany:'Musterwerk GmbH',commuteCarSite:'80995'});
    assert.deepEqual(result.listings.map(job=>job.commute),[
      {mode:'bike',km:20,minutes:60},{mode:'car',km:20,minutes:30},{mode:'remote'}
    ]);
    assert.equal(result.commute.outside,1);
    assert.equal(result.commute.unknown,2);
    assert.equal(calls.filter(url=>url.pathname.includes('routed-car')).length,1);
  } finally {globalThis.fetch=original;}
});
