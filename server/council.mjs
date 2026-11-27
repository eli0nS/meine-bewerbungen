import { z } from 'zod';
import { webResults } from './discovery.mjs';
import { codexResult } from './agent.mjs';
import { workplaceAddress } from './commute.mjs';

export const munichArea = 'München, Garching, Ottobrunn, Taufkirchen, Unterhaching, Oberhaching, Neubiberg, Haar, Aschheim, Ismaning, Unterföhring, Unterschleißheim, Oberschleißheim, Feldkirchen, Kirchheim bei München, Putzbrunn, Grasbrunn, Brunnthal, Hohenbrunn, Sauerlach, Pullach, Grünwald, Planegg, Gräfelfing, Martinsried, Neuried, Germering, Gilching, Weßling, Oberpfaffenhofen, Starnberg, Gauting, Fürstenfeldbruck, Puchheim, Olching, Gröbenzell, Eichenau, Emmering, Dachau, Karlsfeld, Bergkirchen, Freising, Hallbergmoos, Neufahrn, Eching, Flughafen München, Erding, Poing, Markt Schwaben, Vaterstetten, Baldham, Parsdorf, Haimhausen, Wolfratshausen';

export function councilArea(place, surrounding) {
  if (!surrounding) return place;
  return place.split(/[,;]/).map(part => /^(münchen|muenchen|munchen|munich)$/i.test(part.trim()) ? munichArea : part.trim()).filter(Boolean).join(', ');
}

const notes = z.array(z.string().trim().min(6).max(460)).min(1).max(5);
const councilModel = 'gpt-6.1-sol';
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

export function councilTopics(topics, proposed, cvText) {
  const cv=publicText(cvText).toLocaleLowerCase('de-DE');
  const supported=proposed.map(publicText).filter(term=>term.length>=3&&term.length<=70&&
    /^[\p{L}\p{N}][\p{L}\p{N} .+&()/\-]*$/u.test(term)&&
    !/kontakt|entfernt|https?|bewerbung@/iu.test(term)&&cv.includes(term.toLocaleLowerCase('de-DE')));
  return Array.from(new Map([...supported,...topics].map(term=>[term.toLocaleLowerCase('de-DE'),term])).values()).slice(0,14);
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
  const candidates=new Map(result.web.map(job=>[job.target,job]));
  for(const job of local) {
    const online=candidates.get(job.target);
    const address=online&&workplaceAddress(online);
    candidates.set(job.target,address&&!workplaceAddress(job)?{...job,location:address.text}:job);
  }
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
  const running=new Set(['core','transfer']);
  await progress([...running]);
  let saved=Promise.resolve();
  const profileSchema=z.object({notes,terms:z.array(z.string().trim().min(3).max(70)).max(8)}).strict();
  const review=async (key,role,instructions)=>{
    try {
      return await run(role,instructions+' Extrahiere unter terms bis zu acht wörtliche Berufsbezeichnungen, Aufgaben und fachliche Kenntnisse aus dem Lebenslauf. Keine Namen von Personen, Einrichtungen oder Arbeitgebern, Adressen und Kontaktdaten.',
        profileSchema,{cvText,query},'medium',{model:'gpt-6.1-terra'});
    }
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
    throw new Error('Codex konnte die Lebenslaufbewertungen nicht abschließen. Prüfe die KI-Verbindung und starte die Suche erneut.');
  const [core,transfer]=profile.map(result=>result.value);
  const reviewers={core:core.notes,transfer:transfer.notes};
  const keywords=councilTopics(topics,[...core.terms,...transfer.terms],cvText);
  await progress(['research']);
  const browsing=councilResult.pick({web:true,checked:true,webNote:true}).extend({web:webResults.max(5)});
  const [city,...nearby]=area.split(',').map(place=>place.trim());
  const areas=nearby.length?[city,nearby.join(', ')]:[area];
  const searches=await Promise.allSettled(areas.map(part=>run('Firmenrecherche',
    'Leite aus den Fachbegriffen passende Berufsbilder und Branchen ab. Entdecke eigenständig Arbeitgeber in der Suchregion. Suche mit verschiedenen deutschen und englischen Berufsbezeichnungen. Prüfe große und kleine Firmen, Mittelstand, Zulieferer, Startups und Forschungsinstitute. Öffne öffentliche Einzelanzeigen auf den Karriereseiten. Jobbörsen sind zusätzliche Fundstellen. Prüfe Aufgaben, Ort und ob die Stelle noch offen ist. Gib in location die vollständige Adresse des Arbeitsortes (Straße Hausnummer, PLZ Ort) an, wenn die Anzeige oder eine offizielle Standortseite sie eindeutig dieser Stelle zuordnet. Verwende bei unklarem Einsatzort nur den belegten Ort. Firmenanschriften sind kein Ersatz für den Einsatzort. Markiere nur ausdrücklich vollständig ortsunabhängige Stellen als Remote. Gib zügig bis zu fünf belegte Einzelanzeigen zurück. checked enthält nur tatsächlich geöffnete HTTPS-Seiten. Gib bei fehlendem Webzugriff leere Listen zurück. Keine Anmeldung, keine Portalaktionen.',
    browsing,{topics:keywords,query,area:part},'medium',{web:true,model:councilModel})));
  const available=searches.flatMap(result=>result.status==='fulfilled'&&result.value.checked.length?[result.value]:[]);
  if(!available.length) throw new Error('Codex konnte keine öffentlichen Stellenquellen prüfen. Starte die Suche erneut.');
  const incomplete=searches.length!==available.length?'Ein Teilgebiet konnte nicht durchsucht werden. ':'';
  const search={web:[...new Map(available.flatMap(result=>result.web).map(job=>[job.target,job])).values()],
    checked:[...new Set(available.flatMap(result=>result.checked))].slice(0,40),
    webNote:(incomplete+available.map(result=>result.webNote).filter(Boolean).join(' ')).slice(0,500)};
  const candidates=[...new Map([...search.web,...local].map(job=>[job.target,job])).values()];
  await progress(['council']);
  const {decisions}=candidates.length?await run('Stellen-Council',
    'Bewerte jede Anzeige einzeln im Suchgebiet. Skala: duties 0–50 für Hauptaufgaben, skills 0–30 für Kenntnisse, experience 0–20 für Erfahrungsniveau. Empfehlung nur bei belegter Passung. Fehlender Abschluss und Erfahrungsjahre allein sind kein Ausschluss. Begründe Treffer und Lücken. Für jede Empfehlung gib mindestens ein evidence-Paar mit wörtlichen Auszügen aus cvText und description an. Verwende dieselben target-URLs. Bewerte auch abgelehnte Anzeigen. Keine persönlichen Daten in der Ausgabe und keine Bewerbungsaktionen.',
    councilResult.pick({decisions:true}),{cvText,query,area,reviewers,candidates},'medium',{model:councilModel}):{decisions:[]};
  return validateCouncilResult({...search,reviewers,decisions},packet).result;
}
