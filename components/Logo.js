import Link from 'next/link';

// The Yard HD wordmark (public/email-logo.png, red on transparent).
export default function Logo({ height = 32, href, style }) {
  const img = <img src="/email-logo.png" alt="The Yard HD" style={{ height, width: 'auto', display: 'block', ...style }} />;
  return href ? <Link href={href} aria-label="The Yard HD home" style={{ display: 'inline-block', lineHeight: 0 }}>{img}</Link> : img;
}
