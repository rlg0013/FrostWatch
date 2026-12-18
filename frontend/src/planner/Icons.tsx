const paths = {
  brand:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.5 10.5l4-1.1-1-4M20.5 13.5l-4 1.1 1 4M3.5 13.5l4 1.1-1 4M20.5 10.5l-4-1.1 1-4',
  pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1114 0ZM15 10a3 3 0 11-6 0 3 3 0 016 0Z',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M8 15h2m4 0h2',
  refresh:'M3 12a9 9 0 0115.5-6.2L21 8m0-5v5h-5m5 4a9 9 0 01-15.5 6.2L3 16m0 5v-5h5',
  tune:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 11-4 0 2 2 0 014 0ZM18 17a2 2 0 11-4 0 2 2 0 014 0Z',
  arrow:'m6 9 6 6 6-6', rain:'M12 2s-7 8.5-7 13a7 7 0 0014 0c0-4.5-7-13-7-13ZM9 15q0 2 2 3',
  wind:'M3 8h10a3 3 0 10-3-3M3 12h16a2.5 2.5 0 10-2-4M4 16h10a3 3 0 11-3 3',
  eye:'M2 12q10-16 20 0-10 16-20 0Zm13 0a3 3 0 11-6 0 3 3 0 016 0Z',
  temp:'M9 13V5a3 3 0 016 0v8a5 5 0 11-6 0ZM12 17V9',
  plus:'M12 4v16M4 12h16', check:'m4 12 5 5L20 6',
}
export function Icon({name,size=18}:{name:keyof typeof paths;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export function Sky({code,day}:{code:number;day:boolean}) {
  return <svg viewBox="0 0 100 90" width="84" height="76" aria-hidden="true">
    <g transform={code===0?'translate(50 45)':'translate(39 35)'}>
      {code<3 && (day?<><circle r="22" fill="#ffcb55"/>{Array.from({length:8},(_,i)=>
        <path key={i} d="M0-29V-34" strokeLinecap="round" strokeWidth="4" stroke="#ffd67b" transform={'rotate('+i*45+')'}/>)}</>
        :<path fill="#ffe098" d="M6-26a26 26 0 1 0 20 34A26 26 0 0 1 6-26"/>)}
    </g>
    {code>0 && <path d="M28 64a15 15 0 0 1 1-30 22 22 0 0 1 42-1 16 16 0 1 1 4 31Z" fill="#f1f8ff"/>}
    {code>=45 && <path d={code>=95?'M54 53 40 72h13l-6 15 22-23H55l6-11':code<51?'M20 72h60m-48 9h40':code>=71 && code<=77||code===85||code===86?'M31 76h1m17 0h1m17 0h1':'M37 71l-5 10m22-10-5 10m22-10-5 10'}
      strokeLinecap="round" strokeWidth="5" stroke={code>=95?'#ffd86d':'#8fe2ff'} fill={code>=95?'#ffd86d':'none'}/>}
  </svg>
}
