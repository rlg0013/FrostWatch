import type { Frame } from '../outlook'

function Pine({ x, y, size }: { x: number; y: number; size: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M-3 0h6v-26h-6z" fill="#243f51" />
    <path d="M0-117 -21-64 -13-66 -29-34 -20-37 -37-10 0-16 37-10 20-37 29-34 13-66 21-64Z" fill="#285266" />
    <path d="M0-117 0-16 37-10 20-37 29-34 13-66 21-64Z" fill="#183b4d" />
  </g>
}

function Lamp({ x, y, size }: { x: number; y: number; size: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d="M0 0V-129Q0-151 36-150" stroke="#294657" strokeWidth="4" fill="none" />
    <path d="M24-151H53" stroke="#294657" strokeWidth="7" strokeLinecap="round" />
    <path d="M26-148H52" stroke="#fff1be" strokeWidth="4" strokeLinecap="round" />
    <ellipse cx="39" cy="-147" rx="52" ry="40" fill="url(#lamp-halo)" />
  </g>
}

export function RoadView({ frame, hills }: { frame: Frame; hills: boolean }) {
  const haze = Math.max(0, 1 - frame.visibilityMeters / 1600)
  const cold = frame.temperatureCelsius < 3
  const wind = frame.windSpeedKmh > 40
  const hour = new Date(frame.time + 19800000).getUTCHours()
  const night = hour < 6 || hour >= 19
  return (
    <svg className="road-view" viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="road-sky" x2="0" y2="1">
          <stop stopColor={night ? '#182842' : cold ? '#6897b5' : '#70b5da'}/>
          <stop offset="1" stopColor={night ? '#68799a' : cold ? '#ebf2f7' : '#ffe4b4'}/>
        </linearGradient>
        <linearGradient id="asphalt" x2="0" y2="1">
          <stop stopColor="#708394"/><stop offset="1" stopColor="#273e51"/>
        </linearGradient>
        <linearGradient id="road-haze" x2="0" y2="1">
          <stop stopColor="#d7e3e9" stopOpacity=".24"/>
          <stop offset=".51" stopColor="#e4eced"/><stop offset="1" stopColor="#dce5e8" stopOpacity=".1"/>
        </linearGradient>
        <radialGradient id="lamp-halo">
          <stop stopColor="#fff3ae" stopOpacity=".9"/><stop offset="1" stopColor="#ffdc88" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="tail-light">
          <stop stopColor="#ff563a"/><stop offset="1" stopColor="#ff4e27" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id="bus-window" x2="1" y2="1">
          <stop stopColor="#223d55"/><stop offset="1" stopColor="#648294"/>
        </linearGradient>
      </defs>
      <rect width="640" height="200" fill="url(#road-sky)"/>
      <circle cx="420" cy="74" r="83" fill="url(#lamp-halo)" />
      <circle cx="420" cy="74" r="31" fill={night ? '#eef7fe' : '#fff1c3'} />
      <path d="M0 78H142L229 84H0 M468 54L640 41V54Z M164 40L290 36L370 42Z" fill="#fff" opacity=".28"/>
      {hills ? <>
        <path fill="#7595af" d="M0 70 65 40 142 86 256 24 338 91 385 66 488 120 615 25 640 44V180H0Z"/>
        <path fill="#e7f2ff" d="M159 77 256 24 338 91 276 59 263 63 242 43 217 63 215 56Z M520 96 615 25 640 44V56L609 42 599 59 592 54Z"/>
        <path fill="#42667d" d="M0 50Q180 115 321 152Q510 94 640 53V178H0Z"/>
      </> : <g fill="#557a8f" opacity=".7">
        {Array.from({ length: 26 }, (_, i) => {
          const h = 24 + (i * 47) % 69
          return <g key={i}>
            <rect x={i * 26} y={174-h} width={32} height={h}/>
            <path stroke="#dfe7dc" strokeWidth="3" strokeDasharray="4 5" d={`M${i*26+3} ${182-h}h22m-22 9h22`}/>
          </g>
        })}
        <path d="M124 120V92h5V62h2v30h6v28M329 152v-28h9q10-29 20 0h9v28z"/>
      </g>}
      <rect y="162" width="640" height="138" fill={cold ? '#a5bdca' : '#577e76'}/>
      {Array.from({length:18},(_,i) => <Pine key={i} x={i*39} y={176} size={.28+(i%4)*.1}/>)}
      <path fill="url(#asphalt)" d="M296 164H346L634 300H6Z"/>
      <path fill="#d3d9cd" d="M299 165 56 300H39L296 165ZM343 165 587 300H604L346 165Z"/>
      <path fill="#ffe6ac" d="M316 300L318 259H326L328 300ZM319 237 320 214H324L325 237ZM320 201V189H323L324 201ZM321 184V175H323V184Z"/>
      {[.29,.48,.8].map((s,i) => <g key={i}>
        <Lamp x={[252,206,128][i]} y={[180,198,235][i]} size={s}/>
        <g transform="translate(640 0) scale(-1 1)"><Lamp x={[252,206,128][i]} y={[180,198,235][i]} size={s}/></g>
      </g>)}
      <path fill="#304957" d="M353 181 358 168H383L389 181V191H353Z"/>
      {[360,382].map(x => <g key={x}><circle cx={x} cy="183" r="3" fill="white"/><circle cx={x} cy="183" r="21" fill="url(#lamp-halo)"/></g>)}
      <rect width="640" height="300" fill="url(#road-haze)" opacity={.25+haze*.68}/>
      <Pine x={28} y={231} size={1.9}/><Pine x={100} y={210} size={1.1}/>
      <Pine x={548} y={218} size={1.1}/><Pine x={618} y={241} size={1.9}/>
      <Lamp x={36} y={284} size={1.48}/>
      <g transform="translate(640 0) scale(-1 1)"><Lamp x={36} y={284} size={1.48}/></g>
      <g transform="translate(182 119)">
        <ellipse cx="56" cy="116" rx="72" ry="9" fill="#152e43" opacity=".42"/>
        <rect x="6" y="97" width="15" height="21" rx="3" fill="#152837"/>
        <rect x="80" y="97" width="15" height="21" rx="3" fill="#152837"/>
        <path d="M87 2 118 24V89L94 108Z" fill="#d78a2f"/>
        <path d="M102 21 115 29V58L102 63Z" fill="#38556b"/>
        <rect x="0" width="100" height="109" rx="10" fill="#ffbd4e"/>
        <rect x="7" y="13" width="86" height="48" rx="5" fill="url(#bus-window)"/>
        <path d="M9 18H91M50 14V60" stroke="#304759" strokeWidth="3"/>
        <path d="M14 55 46 20H61L28 55Z" fill="white" opacity=".12"/>
        <path d="M0 68H100M2 103H98" stroke="#364653" strokeWidth="6"/>
        <rect x="35" y="85" width="30" height="9" rx="1" fill="#fff2ca"/>
        <path d="M7 7H22M78 7H93" stroke="#e6683e" strokeWidth="4"/>
        {[10,90].map(x => <g key={x}><rect x={x-5} y="78" width="10" height="18" rx="3" fill="#c12f20"/><circle cx={x} cy="87" r="25" fill="url(#tail-light)"/><circle cx={x} cy="87" r="4" fill="#ffdac0"/></g>)}
      </g>
      <rect width="640" height="300" fill="url(#road-haze)" opacity={haze*.48}/>
      {wind && <g fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8" className="road-gust">
        <path d="M85 64H190a12 12 0 1 0-11-17M135 77H226a11 11 0 1 1-10 14M401 126H507a13 13 0 1 0-13-18M371 139H470" />
      </g>}
    </svg>
  )
}
