import { validOutcome } from './outcomes.ts'
import { validPlace } from './data.ts'
import { defaultPlan, profiles, shifts, nextHour, hour, type Job, type Place, type Plan } from './model.ts'

const key = 'frostwatch.planner.v1'
type State = {sites:Place[]; plan:Plan; recent:Place[]; jobs:Job[]}

function validPlan(p:Plan) {
  return !!p && validPlace(p.place) && Object.hasOwn(profiles,p.task) && Object.hasOwn(shifts,p.shift)
    && Number.isInteger(p.duration) && p.duration>=1 && p.duration<=6 && p.limits
    && Object.keys(defaultPlan.limits).every(k=>Number.isFinite(p.limits[k as keyof Plan['limits']]))
}
function validJob(j:Job) {
  return validPlan(j) && (j.outcome===undefined || validOutcome(j.outcome)) && Number.isSafeInteger(j.start) && nextHour(j.start-hour)===j.start &&
    Math.abs(j.start)<8e15 && typeof j.id==='string' && /^[a-z0-9-]{1,80}$/.test(j.id) && typeof j.name==='string'
}
export function load():State {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const state:State = JSON.parse(raw)
      return {sites:Array.isArray(state?.sites)?state.sites.filter(validPlace).slice(0,3):[],
        plan:validPlan(state?.plan)?state.plan:defaultPlan,
        recent:Array.isArray(state?.recent)?state.recent.filter(validPlace).slice(0,5):[],
        jobs:Array.isArray(state?.jobs)?state.jobs.filter(validJob):[]}
    }
  } catch { /* Storage may be blocked or corrupt. Keep the planner usable in memory. */ }
  return {sites:[],plan:defaultPlan, recent:[], jobs:[]}
}
export function persist(state:State) {
  try { localStorage.setItem(key,JSON.stringify(state)); return true }
  catch { return false }
}
