import type { isAuthorized } from '@cedar-policy/cedar-wasm/web'
import { visibilityLimit, type Load, type Slot } from './model.ts'

// Client-side planning policy. This authorizes the pickup-sheet action only.
const rules={
  create:'permit(principal == Operator::"dispatcher", action == Action::"prepareSheet", resource is Pickup);',
  inspection:'forbid(principal,action,resource) unless { context.inspected };',
  quantity:'forbid(principal,action,resource) when { context.quantity <= 0 || context.quantity > context.available };',
  vehicle:'forbid(principal,action,resource) when { context.capacity <= 0 || context.quantity > context.capacity };',
  route:'forbid(principal,action,resource) unless { context.hasDestination };',
  forecast:'forbid(principal,action,resource) unless { context.complete };',
  localFog:'forbid(principal,action,resource) when { context.reportedFog };',
  visibility:'forbid(principal,action,resource) when { context.fog || (context.complete && context.metres < context.threshold) };',
}

export function checkPolicy(authorize:typeof isAuthorized,load:Load,slot:Slot,quantity:number,capacity:number) {
  const context={
    inspected:load.inspected,quantity,available:load.ready,capacity,
    hasDestination:slot.points.length>1,complete:slot.complete,
    reportedFog:slot.points.some(p=>p.report!=null),
    fog:slot.points.some(p=>p.sample?.fog===true),metres:Math.floor(slot.min??0),threshold:visibilityLimit,
  }
  const result=authorize({
    principal:{type:'Operator',id:'dispatcher'}, action:{type:'Action',id:'prepareSheet'},
    resource:{type:'Pickup',id:'selected'},context,entities:[],policies:{staticPolicies:rules},
  })
  if (result.type!=='success' || result.response.diagnostics.errors.length) throw Error('Policy check failed')
  return {allowed:result.response.decision==='allow',reasons:result.response.diagnostics.reason}
}
