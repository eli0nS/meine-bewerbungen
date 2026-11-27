import { homedir } from 'node:os';
import { join,resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { completeNativeRequest, pendingRequests, readNativeRequest, updateNativeProgress } from '../server/native-queue.mjs';
import { handoffSchema } from '../server/agent.mjs';
import { webResults } from '../server/discovery.mjs';
import { councilTopics, validateCouncilResult } from '../server/council.mjs';
import { createJobHistory } from '../server/job-history.mjs';
import { appIsRunning, browserAddress } from './browser-start.mjs';

const data=resolve(process.env.ATELIER_DATA_DIR||join(homedir(),'.bewerbungsatelier'));
const args=process.argv.slice(2);
const research=args[0]==='research';
const council=args[0]==='council';
if(research||council) args.shift();
const folder=join(data,'live',council?'council-inbox':research?'research-inbox':'native-inbox');
const [command,id,...roles]=args;

async function readJsonInput() {
  const chunks=[];
  let size=0;
  for await(const chunk of process.stdin) {
    size+=chunk.length;
    if(size>128000) throw new Error('Die Eingabe ist zu groß.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

try {
  if(command==='status') {
    const url=browserAddress(process.env.ATELIER_LIVE_PORT||49570);
    console.log(JSON.stringify({running:await appIsRunning(url,'live'),url}));
  } else if(command==='wait') {
    const until=Date.now()+50000;
    let ready=[];
    do {
      ready=await pendingRequests(folder);
      if(ready.length)break;
      await setTimeout(1000);
    } while(Date.now()<until);
    console.log(JSON.stringify(ready));
  } else if(command==='list') {
    console.log(JSON.stringify(await pendingRequests(folder)));
  } else if(council&&command==='research') {
    const {topics,query,area,cvText,focus}=await readNativeRequest(folder,id||'');
    const terms=roles[0]==='--with-terms'?await readJsonInput():[];
    if(!Array.isArray(terms)||terms.length>16||terms.some(term=>typeof term!=='string')) throw new Error('Erwartet werden bis zu 16 Fachbegriffe.');
    console.log(JSON.stringify({topics:councilTopics(topics,terms,cvText,focus),query,area,...(focus?{focus}:{})}));
  } else if(council&&command==='progress') {
    if(roles.some(role=>!['research','boards','core','transfer','council'].includes(role))) throw new Error('Unbekannte Rolle.');
    await updateNativeProgress(folder,id||'', [...new Set(roles)]);
  } else if(command==='read') {
    console.log(JSON.stringify(await readNativeRequest(folder,id||'')));
  } else if(command==='complete') {
    const raw=await readJsonInput();
    const validated=council?validateCouncilResult(raw,await readNativeRequest(folder,id||'')):null;
    const result=validated?validated.result:(research?webResults:handoffSchema).parse(raw);
    await completeNativeRequest(folder,id||'',result);
    if(council||research) {
      const db=new DatabaseSync(join(data,'live','atelier.sqlite'));
      try { createJobHistory(db).record(validated?.found||result); }
      finally { db.close(); }
    }
    console.log(council?'Council-Ergebnis an die App übergeben.':research?'Suchergebnisse zur lokalen Prüfung übergeben.':'Entwurf übergeben. Prüfung und Versandentscheidung erfolgen in der Browser-App.');
  } else throw new Error('Verwende status, list, wait, read <id> oder complete <id>.');
} catch(error) {
  console.error(error.code==='ENOENT'?'Auftrag nicht gefunden.':error.message);
  process.exitCode=1;
}
