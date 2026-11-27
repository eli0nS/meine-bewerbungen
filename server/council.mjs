import { z } from 'zod';
import { webResults } from './discovery.mjs';
import { codexResult } from './agent.mjs';

export const munichArea = 'München, Garching, Ottobrunn, Taufkirchen, Unterhaching, Oberhaching, Neubiberg, Haar, Aschheim, Ismaning, Unterföhring, Unterschleißheim, Oberschleißheim, Feldkirchen, Kirchheim bei München, Putzbrunn, Grasbrunn, Brunnthal, Hohenbrunn, Sauerlach, Pullach, Grünwald, Planegg, Gräfelfing, Martinsried, Neuried, Germering, Gilching, Weßling, Oberpfaffenhofen, Starnberg, Gauting, Fürstenfeldbruck, Puchheim, Olching, Gröbenzell, Eichenau, Emmering, Dachau, Karlsfeld, Bergkirchen, Freising, Hallbergmoos, Neufahrn, Eching, Flughafen München, Erding, Poing, Markt Schwaben, Vaterstetten, Baldham, Parsdorf, Haimhausen, Wolfratshausen';

export function councilArea(place, surrounding) {
  if (!surrounding) return place;
  return place.split(/[,;]/).map(part => /^(münchen|muenchen|munchen|munich)$/i.test(part.trim()) ? munichArea : part.trim()).filter(Boolean).join(', ');
}

const notes = z.array(z.string().trim().min(6).max(460)).min(1).max(5);
const decision = z.object({
  target: z.string().url().max(2000),
  duties: z.number().int().min(0).max(50),
  skills: z.number().int().min(0).max(30),
  experience: z.number().int().min(0).max(20),
  recommendation: z.boolean(),
  reasons: notes,
  gaps: z.array(z.string().trim().min(6).max(460)).max(5),
  evidence: z.array(z.object({cv:z.string().trim().min(8).max(160),advert:z.string().trim().min(8).max(160)}).strict()).max(4)
}).strict();

export const councilResult = z.object({
  web: webResults.max(10),
  checked: z.array(z.string().url().max(300).refine(value=>{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname);
  })).max(40),
  webNote: z.string().trim().max(500),
  reviewers: z.object({ core: notes, transfer: notes }).strict(),
  decisions: z.array(decision).max(26)
}).strict();

function publicText(value) {
  return String(value).replace(/\s+/g,' ').trim();
}

export function anonymizedCv(cv, profile, contacts) {
  let text = cv.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[E-Mail entfernt]')
    .replace(/(?:\+\d{1,3}|0)\s*(?:\(?\d{2,5}\)?[\s-/]*)\d(?:[\s-/]?\d){5,}/g,'[Telefon entfernt]');
  for (const value of new Set([profile.name, profile.email, profile.phone, contacts.name, contacts.email])) {
    if (value?.trim().length >= 3) text=text.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),'[entfernt]');
  }
  return text;
}

export function validateCouncilResult(value, {local,cvText}) {
  const result=councilResult.parse(value);
  const candidates=new Map([...result.web,...local].map(job=>[job.target,job]));
  const reviews=new Map();
  for (const review of result.decisions) {
    const advert=candidates.get(review.target);
    if (!advert || reviews.has(review.target)) throw new Error('Eine Council-Entscheidung weist auf eine unbekannte oder doppelte Anzeige.');
    if (review.recommendation && !review.evidence.length) throw new Error('Einer Council-Empfehlung fehlen überprüfbare Belege.');
    for (const pair of review.evidence) {
      if (!publicText(cvText).includes(publicText(pair.cv)) || !publicText(advert.description).includes(publicText(pair.advert)))
        throw new Error('Ein Council-Zitat ist in der Anzeige oder im Lebenslauf nicht enthalten.');
    }
    reviews.set(review.target,review);
  }
  if (reviews.size!==candidates.size) throw new Error('Der Council muss jede gefundene Anzeige bewerten.');
  return { result, listings: [...candidates.values()].flatMap(job=>{
    const review=reviews.get(job.target);
    const percent=review.duties+review.skills+review.experience;
    return review.recommendation && percent>=65 ? [{...job,council:{...review,percent}}] : [];
  }).sort((a,b)=>b.council.percent-a.council.percent) };
}

export async function generateCouncil(packet, progress, run=codexResult) {
  const {topics,query,area,cvText,local}=packet;
  const browsing=councilResult.pick({web:true,checked:true,webNote:true});
  await progress(['research']);
  let search;
  try {
    search=await run('Firmenrecherche',
      'Suche aktuell veröffentlichte Einzelstellen. Beginne mit regionalen Unternehmen, Mittelständlern, Zulieferern, Startups und Forschungsinstituten. Für München suche getrennt in Stadt, Nord, Ost, Süd und West. Ermittle passende Firmen aktiv und öffne ihre Originalanzeigen. Stepstone, Indeed, LinkedIn und die Bundesagentur sind ergänzende Fundstellen. Prüfe Aufgaben, Ort und ob die Stelle noch offen ist. checked enthält nur tatsächlich geöffnete öffentliche HTTPS-Seiten. Gib in web keine Treffer ohne belegten Ort in der Suchregion zurück. Keine Anmeldung, keine Portalaktionen. Bei fehlendem Webzugriff liefere leere Listen und beschreibe das in webNote.',
      browsing,{topics,query,area},'high',{web:true,model:null});
  } catch {
    search={web:[],checked:[],webNote:'Die Live-Webrecherche war in diesem Lauf nicht verfügbar. Bewertet wurden die erreichbaren Direkttreffer.'};
  }
  const running=new Set(['core','transfer']);
  await progress([...running]);
  let saved=Promise.resolve();
  const profileSchema=z.object({notes}).strict();
  const review=async (key,role,instructions)=>{
    try { return (await run(role,instructions,profileSchema,{cvText,query},'medium',{model:null})).notes; }
    finally {
      running.delete(key);
      const active=[...running];
      saved=saved.then(()=>progress(active));
      await saved;
    }
  };
  const profile=await Promise.allSettled([
    review('core','CV-Fachprofil','Prüfe belegte Kernaufgaben, Werkzeuge, Fachkenntnisse und Berufsniveau. Gib kurze Befunde. Keine persönlichen Kontaktdaten oder Aussagen zu Stellen.'),
    review('transfer','CV-Transferprofil','Prüfe unabhängig übertragbare Tätigkeiten und erkennbare Lücken. Unterscheide Berufspraxis, Weiterbildung und reine Erwähnungen. Gib kurze Befunde. Keine persönlichen Kontaktdaten oder Aussagen zu Stellen.')
  ]);
  if(profile.some(result=>result.status==='rejected'))
    throw new Error('Codex konnte die unabhängigen Lebenslaufbewertungen in diesem Lauf nicht abschließen. Der Projektchat kann übernehmen.');
  const reviewers={core:profile[0].value,transfer:profile[1].value};
  const candidates=[...new Map([...search.web,...local].map(job=>[job.target,job])).values()];
  await progress(['council']);
  const {decisions}=candidates.length?await run('Stellen-Council',
    'Bewerte jede Anzeige einzeln im Suchgebiet. Skala: duties 0–50 für Hauptaufgaben, skills 0–30 für Kenntnisse, experience 0–20 für Erfahrungsniveau. Empfehlung nur bei belegter Passung. Fehlender Abschluss und Erfahrungsjahre allein sind kein Ausschluss. Begründe Treffer und Lücken. Für jede Empfehlung gib mindestens ein evidence-Paar mit wörtlichen Auszügen aus cvText und description an. Verwende dieselben target-URLs. Bewerte auch abgelehnte Anzeigen. Keine persönlichen Daten in der Ausgabe und keine Bewerbungsaktionen.',
    councilResult.pick({decisions:true}),{cvText,query,area,reviewers,candidates},'medium',{model:null}):{decisions:[]};
  return validateCouncilResult({...search,reviewers,decisions},packet).result;
}
