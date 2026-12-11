import { useState, type FormEvent } from 'react';
import type { Api } from '../auth/adminApi';

export function SourceFiles({ api }: { api: Api }) {
  const [message, setMessage] = useState('');
  const [uploaded, setUploaded] = useState<{ name: string; id: string }[]>([]);
  const perform = (action: () => Promise<unknown>) => {
    setMessage('');
    void action().catch((error: unknown) => setMessage(String(error)));
  };
  const upload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('file');
    if (!(file instanceof File) || !file.size) return;
    perform(async () => {
      const result = await api<{ name: string; id: string }>(
        '/api/admin/files',
        {
          method: 'POST',
          body: file,
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
          },
        },
      );
      setUploaded((previous) => [...previous, result]);
    });
  };
  return (
    <section className="admin-card">
      <form onSubmit={upload}>
        <label>
          등산로 ZIP 또는 DSM 파일 <input name="file" type="file" required />
        </label>
        <button type="submit">원천 파일 올리기</button>
      </form>
      {uploaded.length > 0 && (
        <ul>
          {uploaded.map((file) => (
            <li key={file.id}>
              {file.name} · <code>{file.id}</code>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
