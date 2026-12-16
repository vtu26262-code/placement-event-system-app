import { useState } from 'react';
import { Copy, ExternalLink, Mail, MessageCircle } from 'lucide-react';

export default function AbsentDeliveryPanel({ dispatch }) {
  const [waNote, setWaNote] = useState('');

  if (!dispatch?.results?.length) return null;

  const bulkEmail = dispatch.bulkEmail || {};
  const bulkWhatsApp = dispatch.bulkWhatsApp || {};
  const waTargets = bulkWhatsApp.targets || [];

  const handleOpenAllWhatsApp = () => {
    setWaNote('');
    if (!waTargets.length) return;
    let blocked = 0;
    waTargets.forEach((t, idx) => {
      setTimeout(() => {
        const win = window.open(t.url, '_blank', 'noopener,noreferrer');
        if (!win) {
          blocked++;
          setWaNote(
            `${blocked} WhatsApp tab(s) were blocked by your browser popup blocker. Allow popups for localhost:5173 or click individual Open WhatsApp buttons below.`
          );
        }
      }, idx * 250);
    });
  };

  const handleCopyBulkSummary = async () => {
    const lines = dispatch.results.map(
      (r) => `${r.name} | ${r.email || 'no-email'} | ${r.phone || 'no-phone'} | ${r.sessionLabel || ''}`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setWaNote('Copied all absent student emails and phone numbers to clipboard.');
    } catch {
      setWaNote('Could not access clipboard automatically.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      {(bulkEmail.count > 0 || waTargets.length > 0) && (
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '10px',
            background: 'var(--bg-surface-alt)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
            Send to All Absent Students at Once
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {bulkEmail.gmailBccUrl && (
              <a
                href={bulkEmail.gmailBccUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Mail size={14} /> Email All ({bulkEmail.count}) via Gmail <ExternalLink size={12} />
              </a>
            )}
            {bulkEmail.mailtoBccUrl && (
              <a
                href={bulkEmail.mailtoBccUrl}
                className="btn btn-secondary btn-sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Mail size={14} /> Mail App (All {bulkEmail.count})
              </a>
            )}
            {waTargets.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleOpenAllWhatsApp}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <MessageCircle size={14} /> Open All WhatsApp ({waTargets.length})
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyBulkSummary}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Copy size={14} /> Copy Contacts
            </button>
          </div>
          {waNote && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{waNote}</div>}
        </div>
      )}

      <div>
        <h4 style={{ margin: '0.25rem 0 0.5rem', fontSize: '0.92rem' }}>Delivery Status</h4>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Session</th>
                <th>Email</th>
                <th>WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {dispatch.results.map((r, idx) => (
                <tr key={`${r.studentId}-${idx}`}>
                  <td>
                    <strong>{r.name}</strong>
                    {r.rollNumber ? ` (${r.rollNumber})` : ''}
                  </td>
                  <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {r.sessionLabel || '—'}
                  </td>
                  <td>
                    {r.emailResult?.sent ? (
                      <span className="badge badge-success">Sent</span>
                    ) : r.emailResult?.gmailUrl || r.emailResult?.mailtoUrl ? (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {r.emailResult?.gmailUrl && (
                          <a
                            href={r.emailResult.gmailUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary btn-sm"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                          >
                            <Mail size={13} /> Open Mail <ExternalLink size={12} />
                          </a>
                        )}
                        {r.emailResult?.mailtoUrl && (
                          <a
                            href={r.emailResult.mailtoUrl}
                            className="btn btn-secondary btn-sm"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            title="Open in default desktop mail app"
                          >
                            Mail App
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="badge badge-danger">{r.emailResult?.error || 'Failed'}</span>
                    )}
                  </td>
                  <td>
                    {r.whatsappResult?.sent ? (
                      <span className="badge badge-success">Sent ({r.whatsappResult.provider})</span>
                    ) : r.whatsappResult?.whatsappUrl ? (
                      <a
                        href={r.whatsappResult.whatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <MessageCircle size={13} /> Open WhatsApp <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span className="badge badge-danger">{r.whatsappResult?.error || 'No phone'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
