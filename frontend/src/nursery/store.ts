import { validPlace } from '../planner/data.ts'
import type { Place } from '../planner/model.ts'
import { targets, type Batch, type Entry, type Site } from './model.ts'

const key='frostwatch.nurseries.v1'
const initial:Place={id:1264728,name:'Ludhiana',state:'Punjab',lat:30.912,lon:75.8538}
export const newSite=(place:Place):Site=>({place,capacity:null,lead:60,batches:[]})
export type Book={sites:Site[];entries:Entry[]}
const count=(n:number,max=1000000)=>Number.isSafeInteger(n) && n>=0 && n<=max
function validBatch(b:Batch) {
  return !!b && typeof b.id==='string' && !!b.id && typeof b.label==='string' && !!b.label.trim() &&
    Object.hasOwn(targets,b.crop) && count(b.trays) && b.trays>0 && Number.isFinite(b.target) && b.target>=0 && b.target<=25
}
function validSite(s:Site) {
  return !!s && validPlace(s.place) && (s.capacity===null || count(s.capacity)) && count(s.lead,240) &&
    Array.isArray(s.batches) && s.batches.every(validBatch)
}
function validEntry(r:Entry) {
  return !!r && validPlace(r.place) && validBatch(r.batch) && count(r.start,8e15) && count(r.at,8e15) &&
    (r.outsideLow===null || Number.isFinite(r.outsideLow)) && (r.measured===null || Number.isFinite(r.measured)) &&
    count(r.covered,r.batch.trays) && (r.held===null || count(r.held,r.batch.trays))
}
export function switchSite(book:Book,place:Place):Book {
  const site=book.sites.find(s=>s.place.id===place.id)??newSite(place)
  return {...book,sites:[site,...book.sites.filter(s=>s.place.id!==place.id)]}
}
export function loadBook() {
  const blank:Book={sites:[newSite(initial)],entries:[]}
  try {
    const raw=localStorage.getItem(key)
    if (!raw) return {book:blank,blocked:false}
    const book:Book=JSON.parse(raw)
    if (Array.isArray(book?.sites) && book.sites.length && book.sites.every(validSite) &&
      Array.isArray(book.entries) && book.entries.every(validEntry)) return {book,blocked:false}
  } catch { /* Avoid overwriting a book that could not be read. */ }
  return {book:blank,blocked:true}
}
export function saveBook(book:Book) {
  try {localStorage.setItem(key,JSON.stringify(book));return true}
  catch {return false}
}
