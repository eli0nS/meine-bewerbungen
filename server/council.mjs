import { z } from 'zod';
import { webResults } from './discovery.mjs';
import { codexResult } from './agent.mjs';
import { workplaceAddress } from './commute.mjs';
import { matchesRoleFocus } from './search-profile.mjs';

export const munichArea = 'München, Garching, Ottobrunn, Taufkirchen, Unterhaching, Oberhaching, Neubiberg, Haar, Aschheim, Ismaning, Unterföhring, Unterschleißheim, Oberschleißheim, Feldkirchen, Kirchheim bei München, Putzbrunn, Grasbrunn, Brunnthal, Hohenbrunn, Sauerlach, Pullach, Grünwald, Planegg, Gräfelfing, Martinsried, Neuried, Germering, Gilching, Weßling, Oberpfaffenhofen, Starnberg, Gauting, Fürstenfeldbruck, Puchheim, Olching, Gröbenzell, Eichenau, Emmering, Dachau, Karlsfeld, Bergkirchen, Freising, Hallbergmoos, Neufahrn, Eching, Flughafen München, Erding, Poing, Markt Schwaben, Vaterstetten, Baldham, Parsdorf, Haimhausen, Wolfratshausen';

export function councilArea(place, surrounding) {
  if (!surrounding) return place;
  return place.split(/[,;]/).map(part => /^(münchen|muenchen|munchen|munich)$/i.test(part.trim()) ? munichArea : part.trim()).filter(Boolean).join(', ');
}

const notes = z.array(z.string().trim().min(6).max(460)).min(1).max(5);
const councilModel = 'gpt-6.1-sol';
const recentRule='Grundlage sind die zwei jüngsten tatsächlichen Arbeitsstellen nach Zeitraum. Achte auf konkrete Aufgaben, Verantwortung, Werkzeuge und eingesetzte Kenntnisse. Separat aufgeführte Skills ergänzen die Belege aus diesen Stationen. Leite weder Zielberufe noch Empfehlungen aus älteren Stellen, Ausbildungsberufen oder einzelnen Stichwörtern ab.';
const engineeringRule='Ziel sind Entwicklung, Testing, Validierung und technische Systemverantwortung auf Ingenieurniveau. Elektroniker, Kfz-Mechatroniker, Werkstatt-, Montage- und reine Servicetechnikerstellen sind ausgeschlossen. Beurteile die Tätigkeit anhand der Hauptaufgaben. Ein formaler Abschluss allein entscheidet nicht.';
const boards = {
  'stepstone.de':'Stepstone','indeed.com':'Indeed','linkedin.com':'LinkedIn Jobs',
  'arbeitsagentur.de':'Bundesagentur für Arbeit','xing.com':'XING','meinestadt.de':'meinestadt.de'
};
const boardName=url=>{
  const host=new URL(url).hostname;
  return Object.entries(boards).find(([domain])=>host===domain||host.endsWith('.'+domain))?.[1];
};
export const checkedJobBoards=urls=>[...new Set(urls.map(boardName).filter(Boolean))];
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
  web: webResults.max(16),
  checked: z.array(z.string().url().max(300).refine(value=>{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname);
  })).max(40),
  webNote: z.string().trim().max(500),
  reviewers: z.object({ core: notes, transfer: notes }).strict(),
  decisions: z.array(decision).max(32)
}).strict();

function publicText(value) {
  return String(value).replace(/\s+/g,' ').trim();
}

export function councilTopics(topics, proposed, cvText,focus) {
  const cv=publicText(cvText).toLocaleLowerCase('de-DE');
  const supported=proposed.map(publicText).filter(term=>term.length>=3&&term.length<=70&&
    /^[\p{L}\p{N}][\p{L}\p{N} .+&()/\-]*$/u.test(term)&&
    !/kontakt|entfernt|https?|bewerbung@/iu.test(term)&&cv.includes(term.toLocaleLowerCase('de-DE'))&&matchesRoleFocus({title:term},focus));
  return Array.from(new Map((supported.length?supported:topics.filter(term=>matchesRoleFocus({title:term},focus)))
    .map(term=>[term.toLocaleLowerCase('de-DE'),term])).values()).slice(0,14);
}

export function anonymizedCv(cv, profile, contacts) {
  let text = cv.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[E-Mail entfernt]')
    .replace(/(?:\+\d{1,3}|0)\s*(?:\(?\d{2,5}\)?[\s-/]*)\d(?:[\s-/]?\d){5,}/g,'[Telefon entfernt]');
  for (const value of new Set([profile.name, profile.email, profile.phone, contacts.name, contacts.email])) {
    if (value?.trim().length >= 3) text=text.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),'[entfernt]');
  }
  return text;
}

export function validateCouncilResult(value, {local,cvText,focus}) {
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
  const found=[...candidates.values()].map(job=>{
    const review=reviews.get(job.target);
    const percent=review.duties+review.skills+review.experience;
    return {...job,council:{...review,percent}};
  });
  return {result,found,listings:found.filter(job=>job.council.recommendation&&job.council.percent>=65&&matchesRoleFocus(job,focus))
    .sort((a,b)=>b.council.percent-a.council.percent)};
}

export async function generateCouncil(packet, progress, run=codexResult, onFound=()=>{}) {
  const {topics,query,area,cvText,local,skills='',focus=''}=packet;
  const roleRule=focus==='engineering'?' '+engineeringRule:'';
  const running=new Set(['core','transfer']);
  await progress([...running]);
  let saved=Promise.resolve();
  const profileSchema=z.object({notes,terms:z.array(z.string().trim().min(3).max(70)).max(8)}).strict();
  const review=async (key,role,instructions)=>{
    try {
      return await run(role,instructions+' '+recentRule+roleRule+' Extrahiere unter terms bis zu acht wörtliche Aufgaben und Fachbegriffe aus den zwei jüngsten Berufsstationen in cvText. Bevorzuge konkrete Tätigkeiten und beruflich eingesetzte Werkzeuge vor bloßen Stellenbezeichnungen. Keine Namen von Personen, Einrichtungen oder Arbeitgebern, Adressen und Kontaktdaten.',
        profileSchema,{cvText,skills,query},'medium',{model:'gpt-6.1-terra'});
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
  const keywords=councilTopics(topics,[...core.terms,...transfer.terms],cvText,focus);
  const browsing=councilResult.pick({web:true,checked:true,webNote:true}).extend({web:webResults.max(8)});
  const rules=' Verwende passende deutsche und englische Berufsbezeichnungen. Prüfe sichtbare Aufgaben, Ort und ob die Anzeige noch offen ist. Gib in location die vollständige Arbeitsadresse (Straße Hausnummer, PLZ Ort) an, wenn die Anzeige oder eine offizielle Standortseite sie eindeutig genau dieser Stelle zuordnet. Recherchiere fehlende Arbeitsadressen gezielt. Wenn sie unklar bleiben, gib nur den belegten Ort an. Markiere nur ausdrücklich vollständig ortsunabhängige Stellen als Remote. Gib bis zu acht belegte Einzelanzeigen mit den wichtigsten Aufgaben zurück. checked enthält nur tatsächlich gelesene öffentliche HTTPS-Seiten. Melde gesperrte Quellen unter webNote. Keine Anmeldung, Zugangssperren oder Portalaktionen.';
  const find=async(key,role,instructions)=>{
    try { return await run(role,instructions+rules+roleRule,browsing,{topics:keywords,query,area},'medium',{web:true,model:councilModel}); }
    finally {
      running.delete(key);
      const active=[...running];
      saved=saved.then(()=>progress(active));
      await saved;
    }
  };
  running.add('research');
  running.add('boards');
  await progress([...running]);
  const [companySearch,boardSearch]=await Promise.allSettled([
    find('research','Firmenrecherche','Suche in der Stadt und im Umland gezielt auf Karriereseiten passender Arbeitgeber. Berücksichtige Großunternehmen, Mittelstand, Zulieferer, Startups und Forschungsinstitute. Verwende für jede Anzeige die öffentliche Einzelanzeige des Arbeitgebers.'),
    find('boards','Jobbörsenrecherche','Suche unabhängig in den öffentlichen Stellenangeboten von Stepstone, Indeed, LinkedIn Jobs, der Jobsuche der Bundesagentur für Arbeit, XING und meinestadt.de. Führe für jedes Portal eine gezielte Websuche durch, nutze bei Bedarf eine domänenspezifische öffentliche Suche (site:). Nimm öffentlich lesbare Einzelanzeigen der Jobbörsen auf. Verwende den direkten Arbeitgeberlink, wenn dieselbe Stelle dort öffentlich auffindbar ist. Unter portal steht die Jobbörse, über die du die Stelle gefunden hast.')
  ]);
  const company=companySearch.status==='fulfilled'&&companySearch.value.checked.length?companySearch.value:null;
  const board=boardSearch.status==='fulfilled'&&checkedJobBoards(boardSearch.value.checked).length?boardSearch.value:null;
  if(!company&&!board&&!local.length) throw new Error('Codex konnte keine öffentlichen Stellenquellen prüfen. Starte die Suche erneut.');
  const available=[board,company].filter(Boolean);
  const search={
    web:[...new Map(available.flatMap(result=>result.web).filter(job=>matchesRoleFocus(job,focus)).map(job=>[job.target,job])).values()],
    checked:[...new Set(available.flatMap(result=>result.checked.slice(0,20)))],
    webNote:[
      !company&&'Firmenrecherche ohne verifizierbare Webquellen.',
      !board&&'Jobbörsenrecherche ohne verifizierbare Webquellen.',
      ...available.map(result=>result.webNote)
    ].filter(Boolean).join(' ').slice(0,500)
  };
  const candidates=[...new Map([...search.web,...local].map(job=>[job.target,job])).values()];
  await onFound(search.web);
  await progress(['council']);
  const batches=[];
  for(let offset=0;offset<candidates.length;offset+=12) batches.push(candidates.slice(offset,offset+12));
  const ratings=await Promise.all(batches.map(batch=>run('Stellen-Council',
    'Bewerte jede Anzeige einzeln im Suchgebiet. '+recentRule+roleRule+' Skala: duties 0–50 für Hauptaufgaben, skills 0–30 für Kenntnisse, experience 0–20 für Erfahrungsniveau. Empfehlung nur bei belegter Übereinstimmung der Hauptaufgaben. Fachwörter, ein Werkzeug oder eine Branchenbezeichnung allein reichen nicht. Fehlender Abschluss und Erfahrungsjahre allein sind kein Ausschluss. Begründe Treffer und Lücken. Für jede Empfehlung gib mindestens ein evidence-Paar mit wörtlichen Auszügen aus cvText und description an. Verwende dieselben target-URLs. Bewerte auch abgelehnte Anzeigen. Keine persönlichen Daten in der Ausgabe und keine Bewerbungsaktionen.',
    councilResult.pick({decisions:true}),{cvText,skills,query,area,reviewers,candidates:batch},'medium',{model:councilModel})));
  const decisions=ratings.flatMap(result=>result.decisions);
  return validateCouncilResult({...search,reviewers,decisions},packet).result;
}
