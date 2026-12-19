// The same blue tray travels from the night nursery to the pickup truck.
function Leaves({x,y,s=1}:{x:number;y:number;s?:number}) {
  return <g transform={'translate('+x+' '+y+') scale('+s+')'}>
    <path d="M0 2Q2-9-7-15M0-6Q1-17 8-22" stroke="#227159" strokeWidth="2" fill="none"/>
    <path d="M0-10Q-17-8-16-22Q-2-22 0-10" fill="#4ca66a"/>
    <path d="M1-13Q-2-28 14-29Q14-16 1-13" fill="#7dbe5d"/>
    <path d="M-10-18l10 8m9-14-8 11" fill="none" strokeWidth="1.2" stroke="#297357"/>
  </g>
}

function Tray() {
  return <g>
    {[0,1,2,3,4].map(i=><Leaves key={i} x={12+i*18} y={-3} s={[.76,1.02,.85,1.04,.78][i]}/>)}
    <path fill="#2551aa" d="m3 0 6 20h79l6-20"/>
    {[0,1,2,3,4].map(i=><path key={i} transform={'translate('+(i*16)+' 0)'} fill="#436fe1" d="m8 3 4 15h10l2-15Z"/>)}
    <rect y="-5" width="96" height="8" rx="3" fill="#6c98fa"/>
    <path d="M0 0h96" stroke="#3158b1" strokeWidth="2"/>
  </g>
}

function Landscape({day=false}:{day?:boolean}) {
  return <>
    <path d="M25 101v-6a83 64 0 0 1 166 0v6" fill={day?'#fff0d2':'#e9f2ff'}/>
    <path d="M13 100Q48 62 103 80T203 92v8" fill={day?'#f8deb0':'#c9defb'}/>
    <path d="M38 101q17-22 56-15l39-10q40-12 75 25" fill={day?'#e1e7da':'#bed2f1'}/>
    <path d="M9 103h201" stroke="#b1c7e5" strokeWidth="2" strokeLinecap="round"/>
    <ellipse cx="110" cy="105" rx="70" ry="5" fill="#e0e9fa"/>
  </>
}

export function StepsArt({index}:{index:number}) {
  return <svg viewBox="0 0 220 120" className="step-art" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
    {index===0?<><Landscape/>
      <path d="M71 20a21 21 0 1 0 19 31Q63 51 71 20" fill="#537ee7"/>
      <g stroke="#618fe3" strokeWidth="2"><path d="M95 27v9m-4-4.5h8M46 61v8m-4-4h8m82-44v6m-3-3h6"/></g>
      <path d="M115 92V65a26 26 0 0 1 52 0v27Z" fill="#bed6fb" stroke="#7da5e3" strokeWidth="2"/>
      <path d="M141 39h20q26 3 26 29v24h-20V65a26 26 0 0 0-26-26Z" fill="#90b6eb" stroke="#7da5e3" strokeWidth="2"/>
      <path d="M128 90V65q13-25 26 0v25" fill="#8db6ea"/>
      <path d="M125 51q15-16 30 0" stroke="#fff" strokeWidth="2" fill="none"/>
      <g transform="translate(47 83)"><Tray/></g>
      <Leaves x={29} y={100} s={.58}/><Leaves x={189} y={101} s={.55}/>
    </>:index===1?<><Landscape/>
      <g transform="rotate(-7 102 65)">
        <rect x="65" y="20" width="71" height="87" rx="7" fill="#3765d6"/>
        <rect x="70" y="26" width="60" height="75" rx="4" fill="white"/>
        <path d="M84 31v-8q0-4 4-4h6q1-10 8-10t8 10h5q4 0 4 4v8Z" fill="#749df5"/>
        <circle cx="102" cy="17" r="3" fill="white"/>
        {[45,63,81].map(y=><g key={y} transform={'translate(78 '+y+')'} fill="none" strokeWidth="3">
          <path d="m0 0 3 4 7-9" stroke="#328969"/><path d="M17-2h22M17 4h14" stroke="#bad3fd"/>
        </g>)}
      </g>
      <g transform="translate(115 90) scale(.69)"><Tray/></g>
      <circle cx="149" cy="46" r="17" fill="#279a73" stroke="#fff" strokeWidth="3"/>
      <path d="m141 46 6 6 10-12" fill="none" stroke="#fff" strokeWidth="3"/>
      <Leaves x={43} y={101} s={.76}/>
    </>:<><Landscape day/>
      <circle cx="154" cy="42" r="22" fill="#ffba59"/>
      <path stroke="#fff" strokeWidth="4.5" d="M141 45h46m-33 9h50M31 54h43m-59 8h14"/>
      <g transform="translate(36 65) scale(.87)"><Tray/></g>
      <path d="M35 62h93v32H35Z" fill="#628fee"/>
      <path d="M36 70h91m-91 8h91" fill="none" stroke="#b9d6ff" strokeWidth="3"/>
      <path d="M127 94V51q0-5 5-5h23q6 0 9 5l13 20h5q6 2 6 10v13Z" fill="#3568d7"/>
      <path d="M135 54h22l11 17h-33Z" fill="#dbedff"/>
      <path d="M153 54h4l11 17h-7Z" fill="#8ebef1"/>
      <rect x="178" y="78" width="10" height="6" rx="2" fill="#ffd07b"/>
      <path d="M32 91h158" stroke="#22457d" strokeWidth="6"/>
      {[63,155].map(x=><g key={x}><circle cx={x} cy="94" r="12" fill="#1c365b"/><circle cx={x} cy="94" r="5.5" fill="#ccddf5"/></g>)}
      <path d="M13 73h12m-6 8h23" strokeWidth="3" stroke="#aac7ee"/>
    </>}
  </svg>
}
