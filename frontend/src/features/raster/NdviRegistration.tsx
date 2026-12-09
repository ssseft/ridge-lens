import { useState } from 'react';
import type { Api } from '../auth/adminApi';

export function NdviRegistration({
  api,
  onRegistered,
}: {
  api: Api;
  onRegistered: () => void;
}) {
  const [message, setMessage] = useState('');
  const perform = (action: () => Promise<unknown>) => {
    setMessage('');
    void action()
      .then(onRegistered)
      .catch((error: unknown) => setMessage(String(error)));
  };
  return (
    <section className="admin-card">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          perform(async () => {
            const result = await api<{ assetId: string }>(
              '/api/raster-assets',
              { method: 'POST', body: form },
            );
            setMessage(`NDVI 자료 ID · ${result.assetId}`);
          });
        }}
      >
        <label>
          NDVI 검수 manifest <textarea name="manifest" required />
        </label>
        <label>
          NDVI GeoTIFF <input name="file" type="file" required />
        </label>
        <button type="submit">NDVI 원천 등록</button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
