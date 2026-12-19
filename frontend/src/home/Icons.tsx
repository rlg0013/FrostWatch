const strokes={
  sprout:'M12 21v-5C12 8 8 6 2 6c0 6 3 10 10 10m0-3C12 6 16 4 22 4c0 6-3 9-10 9M6 21h12',
  truck:'M4 17H2V5h12v12H8m6-9h4.5l3.5 5v4h-1.5m-4 0H14M18 9v4h4M8 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12.5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  next:'M4 12h15m-6-6 6 6-6 6',
  night:'M20.8 14.4A9.2 9.2 0 0 1 9.6 3.2a9.1 9.1 0 1 0 11.2 11.2ZM17 2v6m-3-3h6m1 4v3m-1.5-1.5h3',
  mist:'M5.4 11a3.5 3.5 0 0 1 1.3-6.1A5.5 5.5 0 0 1 17 7h1.5a3 3 0 0 1 2.5 4M3 14h12m3 0h3M5 17.5h14M3 21h3m3 0h11',
}
export function Glyph({name,size=20}:{name:keyof typeof strokes;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={strokes[name]}/>
  </svg>
}
