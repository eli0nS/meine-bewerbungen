const employment=/^(?:berufserfahrung|berufliche erfahrung|beruflicher werdegang|berufspraxis|berufliche stationen|work experience|professional experience|employment history|career history|experience)\s*:?$/iu;
const skillsHeading=/^(?:(?:software und programmier)?kenntnisse|(?:fachliche |technische |it[- ])kenntnisse|software(?:kenntnisse)?|skills|technical skills|tools)\s*:?$/iu;
const otherHeading=/^(?:ausbildung(?: und weiterbildung)?|bildung|studium|weiterbildung(?:en)?|qualifikationen|zertifikate|sprachen|interessen|hobbys|kontakt|education(?: and training)?|certifications|languages|interests|profile|profil)\s*:?$/iu;
const date='(?:0?[1-9]|1[0-2])[./](?:19|20)\\d{2}|(?:19|20)\\d{2}[-/](?:0[1-9]|1[0-2])|(?:19|20)\\d{2}';
const period=new RegExp(`(?<start>${date})\\s*(?:[–—-]|bis|to)\\s*(?<end>${date}|heute|aktuell|laufend|present|current|now)(?=$|[\\s,·|)])`,'iu');
const ongoing=new RegExp(`(?:seit|since)\\s+(?<start>${date})(?=$|[\\s,·|)])`,'iu');

function dateRank(value) {
  if(!value||!/[0-9]/.test(value)) return Infinity;
  const parts=value.split(/[./-]/).map(Number);
  return parts[0]<100?parts[1]*12+parts[0]:parts[0]*12+(parts[1]||0);
}

export function recentExperience(text) {
  const entries=[], skills=[];
  let section='', role=null;
  for(const raw of text.split('\n')) {
    const line=raw.replace(/\s+/g,' ').trim();
    if(!line) continue;
    if(employment.test(line)) {section='work';continue;}
    if(skillsHeading.test(line)) {section='skills';role=null;continue;}
    if(otherHeading.test(line)) {section='';role=null;continue;}
    if(section==='skills') {skills.push(line);continue;}
    if(section!=='work') continue;
    const dates=period.exec(line)||ongoing.exec(line);
    if(dates&&line.length<180&&!/^[•●▪–*-]|^(?:projekteinsatz|projekt|project)\b/iu.test(line)) {
      role={heading:line,lines:[line],start:dateRank(dates.groups.start),end:dateRank(dates.groups.end)};
      entries.push(role);
    } else if(role) {
      role.lines.push(line);
    }
  }
  const latest=entries.sort((a,b)=>(b.end-a.end)||(b.start-a.start)).slice(0,2);
  return {roles:latest.map(entry=>entry.heading),experience:latest.map(entry=>entry.lines.join('\n')).join('\n\n'),skills:skills.join('\n').slice(0,4000)};
}
