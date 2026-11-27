import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJobHistory, restoreCouncilHistory } from '../server/job-history.mjs';

test('Job history survives reopening, deduplicates rediscoveries and imports a completed run',()=>{
  const directory=mkdtempSync(join(tmpdir(),'atelier-history-'));
  const path=join(directory,'jobs.sqlite');
  const found={title:'Testingenieur',employer:'Musterlabor',location:'Beispielstadt',portal:'Firmenkarriere',
    description:'Planung von Prüfsystemen und Durchführung von Messreihen für technische Produkte.',
    target:'https://example.org/jobs/testing'};
  const elsewhere={...found,target:'https://example.org/jobs/validation',title:'Validierungsingenieur'};
  const migrated={...found,target:'https://example.org/jobs/development',title:'Entwicklungsingenieur'};
  let db=new DatabaseSync(path);
  try {
    let history=createJobHistory(db);
    history.record([{...found,council:{percent:82,evidence:[{cv:'Privater Text',advert:'Prüfsysteme'}]}}],'2026-11-25T10:00:00.000Z');
    history.record([found,elsewhere],'2026-11-26T10:00:00.000Z');
    db.close();
    db=new DatabaseSync(path);
    history=createJobHistory(db);
    assert.equal(history.list(1,0).total,2);
    assert.equal(history.list(1,1).rows.length,1);
    const job=history.list(25,0).rows.find(row=>row.target===found.target);
    assert.equal(job.firstSeen,'2026-11-25T10:00:00.000Z');
    assert.equal(job.lastSeen,'2026-11-26T10:00:00.000Z');
    assert.equal(job.score,82);
    assert.doesNotMatch(JSON.stringify(job),/Privater Text|evidence/);

    const id='11111111-1111-4111-8111-111111111111';
    writeFileSync(join(directory,id+'.request.json'),JSON.stringify({id,expiresAt:0,local:[],cvText:'Ich plane Prüfsysteme.'}));
    const notes=['Prüfsysteme sind belegt.'];
    writeFileSync(join(directory,id+'.result.json'),JSON.stringify({web:[migrated],checked:[],webNote:'',reviewers:{core:notes,transfer:notes},
      decisions:[{target:migrated.target,duties:40,skills:24,experience:17,recommendation:true,reasons:notes,gaps:[],
        evidence:[{cv:'plane Prüfsysteme',advert:'Planung von Prüfsystemen'}]}]}));
    restoreCouncilHistory(history,directory);
    restoreCouncilHistory(history,directory);
    assert.equal(history.list(25,0).total,3);
    assert.equal(history.list(25,0).rows.find(row=>row.target===migrated.target).score,81);
  } finally {db.close();rmSync(directory,{recursive:true,force:true});}
});
