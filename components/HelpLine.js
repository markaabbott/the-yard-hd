// "Something not working?" — a phone line customers can call or text.
const fmt = (p) => { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p; };

export default function HelpLine({ phone = '7605535996', compact = false, style }) {
  const digits = String(phone).replace(/\D/g, '').slice(-10);
  const link = { color: 'inherit', fontWeight: 700 };
  return (
    <div style={{ fontSize: compact ? 12.5 : 13.5, color: 'rgba(0,0,0,.6)', lineHeight: 1.5, ...style }}>
      {compact ? 'Need help? ' : 'Questions, or something not working? '}
      <a href={`tel:${digits}`} style={link}>Call</a> or <a href={`sms:${digits}`} style={link}>text</a> {fmt(phone)}.
    </div>
  );
}
