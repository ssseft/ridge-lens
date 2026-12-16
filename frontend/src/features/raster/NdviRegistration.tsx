import { useState, useRef } from 'react';
import type { Api } from '../auth/adminApi';

export function NdviRegistration({
  api,
  mountain,
  onRegistered,
}: {
  api: Api;
  mountain: string;
  onRegistered: () => void;
}) {
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [message, setMessage] = useState('');
  const perform = (action: () => Promise<unknown>) => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setMessage('등록 중…');
    void action()
      .then(onRegistered)
      .catch((error: unknown) => setMessage(String(error)))
      .finally(() => {
        submitting.current = false;
        setPending(false);
      });
  };
  return (
    <section className="admin-card">
      <h2>처리된 NDVI 자료 등록</h2>
      <p>검수 manifest와 NDVI GeoTIFF를 함께 등록합니다.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            const manifest: unknown = JSON.parse(
              String(form.get('manifest')).trim(),
            );
            if (
              !manifest ||
              typeof manifest !== 'object' ||
              !('mountain_id' in manifest) ||
              manifest.mountain_id !== mountain
            ) {
              setMessage('선택한 산과 manifest의 mountain_id를 확인하세요.');
              return;
            }
          } catch {
            setMessage('manifest JSON 형식을 확인하세요.');
            return;
          }
          perform(async () => {
            await api<{ assetId: string }>('/api/raster-assets', {
              method: 'POST',
              body: form,
            });
            setMessage('등록 완료 · 해당 산과 계절에서 확인하세요.');
          });
        }}
      >
        <label>
          NDVI 검수 manifest <textarea name="manifest" required />
        </label>
        <label>
          NDVI GeoTIFF <input name="file" type="file" required />
        </label>
        <button type="submit" disabled={pending || !mountain}>
          NDVI 원천 등록
        </button>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
