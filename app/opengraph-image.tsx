import { ImageResponse } from 'next/og';
export const alt = 'OCPV — Download media. Keep it simple.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default function Image() {
  return new ImageResponse(<div style={{width:'100%',height:'100%',display:'flex',flexDirection:'column',justifyContent:'center',padding:'80px',background:'#0b100e',color:'#f0f6ef',fontSize:74,fontWeight:700}}><div style={{display:'flex',fontSize:38,color:'#a3e635',marginBottom:50}}>OCPV.</div><div>Download media.</div><div style={{color:'#a3e635'}}>Keep it simple.</div><div style={{fontSize:26,marginTop:45,color:'#a7b4aa'}}>Created by Apoorva Deep Singh</div></div>, size);
}
