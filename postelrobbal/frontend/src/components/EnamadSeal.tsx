import type { ImgHTMLAttributes } from 'react';

const ENAMAD_HREF = 'https://trustseal.enamad.ir/?id=8262678&Code=TvRGLjcSWIuJlYKlshLimTItaATbwQ5r';
const ENAMAD_SRC = 'https://trustseal.enamad.ir/logo.aspx?id=8262678&Code=TvRGLjcSWIuJlYKlshLimTItaATbwQ5r';
const ENAMAD_CODE = 'TvRGLjcSWIuJlYKlshLimTItaATbwQ5r';

type EnamadImgProps = ImgHTMLAttributes<HTMLImageElement> & { code?: string };

/** Official eNAMAD trust seal badge for public (non-logged-in) footers. */
export function EnamadSeal({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const imgProps: EnamadImgProps = {
    referrerPolicy: 'origin',
    src: ENAMAD_SRC,
    alt: '',
    style: { cursor: 'pointer' },
    code: ENAMAD_CODE,
    loading: 'lazy',
    decoding: 'async',
  };

  return (
    <a
      className={`py-enamad-badge${compact ? ' py-enamad-badge--compact' : ''}${className ? ` ${className}` : ''}`}
      referrerPolicy="origin"
      target="_blank"
      rel="noopener"
      href={ENAMAD_HREF}
      aria-label="نماد اعتماد الکترونیکی"
    >
      <img {...imgProps} />
    </a>
  );
}
