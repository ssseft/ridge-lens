import { useEffect, useState } from 'react';
import type { Api } from '../../features/auth/adminApi';

type Inputs = {
  trailCount: number;
  dsm: {
    file_id: string;
    original_name: string;
    source: string;
    source_version: string;
    vertical_datum: string;
  }[];
  assets: {
    asset_id: string;
    observed_on: string;
    source_label: string | null;
    published: boolean;
  }[];
};

export function MountainInputs({
  api,
  mountain,
  satellite,
  revision,
}: {
  api: Api;
  mountain: string;
  satellite: boolean;
  revision: number;
}) {
  const [result, setResult] = useState<{
    mountain: string;
    revision: number;
    data: Inputs | null;
  }>();
  useEffect(() => {
    if (!mountain) return;
    const controller = new AbortController();
    void api<Inputs>(
      `/api/admin/mountains/${encodeURIComponent(mountain)}/inputs`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setResult({ mountain, revision, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ mountain, revision, data: null });
      });
    return () => controller.abort();
  }, [api, mountain, revision]);
  const current =
    result?.mountain === mountain && result.revision === revision
      ? result
      : undefined;
  return (
    <section className="admin-card">
      <h2>{satellite ? '등록된 NDVI 관측 영상' : '산별 원천자료 현황'}</h2>
      {!mountain ? (
        <p>조회할 산을 선택하세요.</p>
      ) : !current ? (
        <p role="status">자료를 불러오는 중입니다.</p>
      ) : !current.data ? (
        <p role="alert">자료를 조회하지 못했습니다.</p>
      ) : satellite ? (
        current.data.assets.length ? (
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">관측일</th>
                  <th scope="col">출처</th>
                  <th scope="col">공개 상태</th>
                  <th scope="col">자료 ID</th>
                </tr>
              </thead>
              <tbody>
                {current.data.assets.map((asset) => (
                  <tr key={asset.asset_id}>
                    <td>{asset.observed_on.slice(0, 10)}</td>
                    <td>{asset.source_label ?? '출처 없음'}</td>
                    <td>{asset.published ? '공개' : '미공개'}</td>
                    <td>
                      <code>{asset.asset_id}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>등록된 NDVI 영상이 없습니다.</p>
        )
      ) : (
        <>
          <p>
            등산로 {current.data.trailCount}개 구간 · DSM{' '}
            {current.data.dsm.length}개
          </p>
          {current.data.dsm.length ? (
            <ul className="admin-records">
              {current.data.dsm.map((file) => (
                <li key={file.file_id}>
                  <strong>{file.original_name}</strong>
                  <p>
                    {file.source} · {file.source_version} ·{' '}
                    {file.vertical_datum}
                  </p>
                  <code>{file.file_id}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p>등록된 DSM이 없습니다.</p>
          )}
        </>
      )}
    </section>
  );
}
