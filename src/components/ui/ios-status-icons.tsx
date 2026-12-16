/** Rede, Wi-Fi e bateria, como na barra do iOS. Medidas em cqw: o ecrã do telemóvel tem de ser um container. */
export function IosStatusIcons() {
  return <>
    <svg viewBox="0 0 18 12" style={{ width: '4.6cqw' }}><rect x="0" y="8" width="3" height="4" rx=".8" /><rect x="5" y="5.5" width="3" height="6.5" rx=".8" /><rect x="10" y="3" width="3" height="9" rx=".8" /><rect x="15" y="0" width="3" height="12" rx=".8" /></svg>
    <svg viewBox="0 0 16 12" style={{ width: '4.2cqw' }}><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .4C5.2.4 2.6 1.5.8 3.3L2 4.6a8.6 8.6 0 0 1 6-2.4zm0 3.6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.6 6.6 0 0 0 8 4c-1.8 0-3.4.7-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3zm0 3.5c-.6 0-1.2.2-1.6.6L8 11.6l1.6-1.7c-.4-.4-1-.6-1.6-.6z" /></svg>
    <svg viewBox="0 0 27 12" style={{ width: '6.8cqw' }}><rect x=".5" y=".5" width="22" height="11" rx="3.2" fill="none" stroke="currentColor" strokeOpacity=".4" /><rect x="2" y="2" width="19" height="8" rx="2" /><path d="M24.2 4v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" fillOpacity=".45" /></svg>
  </>
}
