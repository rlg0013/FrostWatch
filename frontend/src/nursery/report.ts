import { hour, time } from '../planner/model.ts'
import { nightLabel, stamp, type Entry, type Night, type Site, type Work } from './model.ts'

const en={
  title:'Nursery checks',low:'Outdoor low',degrees:'Tray check below',now:'Check now',by:'Check by',
  done:'Sheltered trays',plan:'Extra space to reserve',short:'Additional tray spaces needed',
  caution:'Check the temperature at tray height. Follow local advice.',local:'Low tray reading logged',
  none:'No forecast dip below the review points.',unknown:'Cover capacity not entered',
}
const hi={
  title:'नर्सरी की जाँच',low:'बाहर का न्यूनतम तापमान',degrees:'इससे नीचे ट्रे जाँचें',now:'अभी जाँचें',by:'इस समय तक जाँचें',
  done:'ढकी हुई ट्रे',plan:'और ट्रे के लिए जगह रखें',short:'इतनी और ट्रे के लिए जगह चाहिए',
  caution:'ट्रे की ऊँचाई पर तापमान जाँचें। स्थानीय सलाह मानें।',local:'ट्रे में कम तापमान दर्ज हुआ',
  none:'पूर्वानुमान में तापमान जाँच सीमा से नीचे नहीं है।',unknown:'ढकने की क्षमता दर्ज नहीं है',
}
const pa={
  title:'ਨਰਸਰੀ ਦੀ ਜਾਂਚ',low:'ਬਾਹਰ ਦਾ ਘੱਟੋ ਘੱਟ ਤਾਪਮਾਨ',degrees:'ਇਸ ਤੋਂ ਹੇਠਾਂ ਟਰੇਆਂ ਦੀ ਜਾਂਚ ਕਰੋ',now:'ਹੁਣੇ ਜਾਂਚ ਕਰੋ',by:'ਇਸ ਵੇਲੇ ਤੱਕ ਜਾਂਚ ਕਰੋ',
  done:'ਢੱਕੀਆਂ ਟਰੇਆਂ',plan:'ਹੋਰ ਟਰੇਆਂ ਲਈ ਥਾਂ ਰੱਖੋ',short:'ਇੰਨੀਆਂ ਹੋਰ ਟਰੇਆਂ ਲਈ ਥਾਂ ਚਾਹੀਦੀ ਹੈ',
  caution:'ਟਰੇਆਂ ਦੀ ਉਚਾਈ ਉੱਤੇ ਤਾਪਮਾਨ ਮਾਪੋ। ਸਥਾਨਕ ਸਲਾਹ ਮੰਨੋ।',local:'ਟਰੇਆਂ ਕੋਲ ਘੱਟ ਤਾਪਮਾਨ ਦਰਜ ਹੋਇਆ',
  none:'ਅਨੁਮਾਨ ਅਨੁਸਾਰ ਤਾਪਮਾਨ ਜਾਂਚ ਦੀ ਹੱਦ ਤੋਂ ਹੇਠਾਂ ਨਹੀਂ ਜਾਵੇਗਾ।',unknown:'ਢੱਕਣ ਦੀ ਸਮਰੱਥਾ ਦਰਜ ਨਹੀਂ ਹੈ',
}
const names={
  en:{Capsicum:'Capsicum',Tomato:'Tomato',Brinjal:'Brinjal',Cucumber:'Cucumber'},
  hi:{Capsicum:'शिमला मिर्च',Tomato:'टमाटर',Brinjal:'बैंगन',Cucumber:'खीरा'},
  pa:{Capsicum:'ਸ਼ਿਮਲਾ ਮਿਰਚ',Tomato:'ਟਮਾਟਰ',Brinjal:'ਬੈਂਗਣ',Cucumber:'ਖੀਰਾ'},
}
export type Language=keyof typeof names
export function handoff(site:Site,night:Night,work:Work,language:Language) {
  const t={en,hi,pa}[language]
  const result=[t.title+' · '+site.place.name+' · '+nightLabel(night.start)+' IST',
    t.low+' '+night.low.temp+'°C · '+stamp(night.low.at)+' · Open-Meteo']
  for (const {batch,review,loggedCold,entry,suggested} of work.queue) {
    if (!review && !loggedCold) continue
    result.push('',batch.label+' · '+names[language][batch.crop]+' · '+t.degrees+' '+batch.target+'°C',
      review?(review.urgent?t.now:t.by+' '+stamp(review.by)):t.local,
      t.done+' '+(entry?.covered??0)+'/'+batch.trays)
    if (loggedCold && review) result.push(t.local)
    if (suggested) result.push(t.plan+' '+suggested)
  }
  if (!work.queue.some(r=>r.needsCheck)) result.push(t.none)
  else if (work.shortage==null) result.push(t.unknown)
  else if (work.shortage>0) result.push(t.short+' '+work.shortage)
  return [...result,'',t.caution].join('\n')
}
function cell(v:string|number|null) {
  const text=String(v??'').replace(/[\r\n\t]/g,' ')
  return '"'+(typeof v==='string' && /^\s*[=+@-]/.test(text)?"'":'')+text.replace(/"/g,'""')+'"'
}
export function exportChecks(entries:Entry[]) {
  const ist=(at:number)=>new Date(at+5.5*hour).toISOString().slice(0,10)+' '+time(at)
  const header=['Night start IST','Location','State','Batch','Crop','Trays','Review below (C)','Last check IST',
    'Remaining outdoor forecast low at check (C)','Tray temperature at check (C)','Trays sheltered','Trays held from dispatch']
  const rows=entries.map(r=>[ist(r.start),r.place.name,r.place.state,r.batch.label,r.batch.crop,r.batch.trays,r.batch.target,
    ist(r.at),r.outsideLow,r.measured,r.covered,r.held])
  return '\uFEFF'+[header,...rows].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
}
