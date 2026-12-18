import { minute, type Night, type Site, type Work } from './model.ts'

export function reminders(night:Night,work:Work) {
  const groups=new Map<number,string[]>()
  for (const {review,batch} of work.queue) {
    if (!review || review.urgent) continue
    const line=batch.label+' ('+batch.crop+') · check below '+batch.target+'°C'
    groups.set(review.by,[...groups.get(review.by)??[],line])
  }
  const list=Array.from(groups,([at,lines])=>({at,title:'Check seedling trays',details:lines.join('\n')}))
  if (work.queue.some(r=>r.entry || r.needsCheck)) {
    list.push({at:night.end,title:'Morning dispatch inspection',details:'Inspect the trays. Record any holds in the FrostWatch check log.'})
  }
  return list.sort((a,b)=>a.at-b.at)
}
const escape=(v:string)=>v.replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/[;,]/g,'\\$&')
const utc=(at:number)=>new Date(at).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')
function fold(line:string) {
  const encoder=new TextEncoder()
  let n=0,result=''
  for (const ch of line) {
    const len=encoder.encode(ch).length
    if (n+len>75) {result+='\r\n ';n=1}
    result+=ch
    n+=len
  }
  return result
}

export function shiftCalendar(site:Site,night:Night,work:Work) {
  const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FrostWatch//Nursery//EN']
  for (const {at,title,details} of reminders(night,work)) {
    rows.push('BEGIN:VEVENT','UID:'+site.place.id+'-'+night.start+'-'+at+'-'+(title.startsWith('Morning')?'dispatch':'check')+'@frostwatch.local',
      'DTSTAMP:'+utc(night.now),'DTSTART:'+utc(at),'DTEND:'+utc(at+15*minute),'SUMMARY:'+escape(title+' · '+site.place.name),
      'DESCRIPTION:'+escape(details+'\nForecast snapshot. Check current local conditions.'),
      'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:'+escape(title),'END:VALARM','END:VEVENT')
  }
  return [...rows,'END:VCALENDAR',''].map(fold).join('\r\n')
}
