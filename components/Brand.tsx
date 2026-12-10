import Link from 'next/link';
export function Brand() {
  return <Link href="/" className="brand" aria-label="OCPV home"><svg viewBox="0 0 52 52" width="44" height="44" aria-hidden="true"><rect width="52" height="52" rx="15" fill="#a3e635"/><path d="M20 13h12v15h7L26 41 13 28h7z" fill="#101610"/></svg><span><svg className="wordmark" viewBox="0 0 105 28" width="105" height="28" aria-hidden="true"><text x="0" y="23" fontFamily="Arial, Helvetica, sans-serif" fontSize="28" fontWeight="800" letterSpacing="-1.5" fill="currentColor">OCPV<tspan fill="var(--accent)">.</tspan></text></svg><small>Created by Apoorva Deep Singh</small></span></Link>;
}
