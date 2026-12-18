import init, { isAuthorized } from '@cedar-policy/cedar-wasm/web'
import binary from '@cedar-policy/cedar-wasm/web/cedar_wasm_bg.wasm?url'
let pending:Promise<typeof isAuthorized>|undefined
export function loadCedar() {
  pending??=init({module_or_path:binary}).then(()=>isAuthorized).catch(e=>{pending=undefined;throw e})
  return pending
}
