import type { MouseEvent } from 'react'

export type Page = 'home' | 'nursery' | 'transport' | 'log'
export type Navigate = (page:Page)=>void
export const pages:Record<Page,string>={home:'Overview',nursery:'Nursery',transport:'Transport',log:'Check log'}
export function readPage():Page {
  const param=new URLSearchParams(location.search).get('view')
  return param==='nursery'||param==='transport'||param==='log'?param:'home'
}

export function destination(page:Page) {
  return page==='home'?'/?view=agri':'/?view='+page
}

export function routeClick(event:MouseEvent<HTMLAnchorElement>,page:Page,go:Navigate) {
  if (event.button!==0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  go(page)
}
