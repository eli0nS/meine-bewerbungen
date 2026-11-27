import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validateCouncilResult } from './council.mjs';

export function createJobHistory(db) {
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS found_jobs (
      target TEXT PRIMARY KEY, employer TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL,
      portal TEXT NOT NULL, description TEXT NOT NULL, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
      score INTEGER, scored_at TEXT
    );
    CREATE INDEX IF NOT EXISTS found_jobs_last_seen ON found_jobs(last_seen DESC, target);`);
  const upsert=db.prepare(`
    INSERT INTO found_jobs VALUES ($target,$employer,$title,$location,$portal,$description,$seen,$seen,$score,$scoredAt)
    ON CONFLICT(target) DO UPDATE SET
      employer=CASE WHEN excluded.last_seen>=found_jobs.last_seen THEN excluded.employer ELSE found_jobs.employer END,
      title=CASE WHEN excluded.last_seen>=found_jobs.last_seen THEN excluded.title ELSE found_jobs.title END,
      location=CASE WHEN excluded.last_seen>=found_jobs.last_seen THEN excluded.location ELSE found_jobs.location END,
      portal=CASE WHEN excluded.last_seen>=found_jobs.last_seen AND excluded.portal!='' THEN excluded.portal ELSE found_jobs.portal END,
      description=CASE WHEN excluded.last_seen>=found_jobs.last_seen AND excluded.description!='' THEN excluded.description ELSE found_jobs.description END,
      first_seen=MIN(found_jobs.first_seen,excluded.first_seen),
      last_seen=MAX(found_jobs.last_seen,excluded.last_seen),
      score=CASE WHEN excluded.scored_at>=COALESCE(found_jobs.scored_at,'') THEN excluded.score ELSE found_jobs.score END,
      scored_at=COALESCE(MAX(COALESCE(found_jobs.scored_at,''),excluded.scored_at),found_jobs.scored_at)
  `);
  const count=db.prepare('SELECT count(*) AS total FROM found_jobs');
  const page=db.prepare(`SELECT target,employer,title,location,portal,description,first_seen AS firstSeen,last_seen AS lastSeen,score,scored_at AS scoredAt
    FROM found_jobs ORDER BY last_seen DESC,target LIMIT ? OFFSET ?`);

  function record(jobs,seen=new Date().toISOString()) {
    if(!jobs.length) return;
    db.exec('BEGIN IMMEDIATE');
    try {
      for(const job of jobs) {
        let url;
        try { url=new URL(job.target); } catch {continue;}
        if(url.protocol!=='https:'||url.username||url.password||url.port||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)||!job.title||!job.employer) continue;
        const score=Number.isInteger(job.council?.percent)?job.council.percent:null;
        upsert.run({target:url.href,employer:String(job.employer).slice(0,200),title:String(job.title).slice(0,300),
          location:String(job.location||'').slice(0,300),portal:String(job.portal||'').slice(0,100),
          description:String(job.description||'').slice(0,2000),seen,score,scoredAt:score===null?null:seen});
      }
      db.exec('COMMIT');
    } catch(error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {record,list:(limit,offset)=>({total:count.get().total,rows:page.all(limit,offset)})};
}

export function restoreCouncilHistory(history,folder) {
  let files;
  try { files=readdirSync(folder); }
  catch(error) {if(error.code==='ENOENT') return;throw error;}
  for(const file of files) {
    const id=file.match(/^([0-9a-f-]{36})\.result\.json$/)?.[1];
    if(!id) continue;
    const path=join(folder,file);
    let found,seen;
    try {
      const packet=JSON.parse(readFileSync(join(folder,id+'.request.json'),'utf8'));
      if(packet.id!==id) continue;
      const raw=JSON.parse(readFileSync(path,'utf8'));
      found=validateCouncilResult(raw,packet).found;
      seen=statSync(path).mtime.toISOString();
    } catch {
      // A missing or invalid legacy result cannot be restored.
      continue;
    }
    history.record(found,seen);
  }
}
