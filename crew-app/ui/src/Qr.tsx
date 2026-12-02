import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/**
 * QR code drawn as SVG rectangles from the module matrix (no HTML strings, no
 * innerHTML). Error correction M; the size of a full record link is measured in T2.9.
 */
export function Qr({ value, label, size = 240 }: { value: string; label: string; size?: number }) {
  const { n, path } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(value, 'Byte')
    qr.make()
    const count = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`
    }
    return { n: count + 8, path: d }
  }, [value])
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#FFFFFF" />
      <path d={path} fill="#1B2A44" />
    </svg>
  )
}
