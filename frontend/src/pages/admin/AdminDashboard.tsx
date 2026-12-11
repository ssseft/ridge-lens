import { useEffect, useState } from 'react';
import type { Api } from '../../features/auth/adminApi';
import type { AdminSection } from './AdminPage';

type Job = {
  id: string;
  mountainId: string;
  kind: string;
  state: string;
  attempt: number;
  reviewedAt: string | null;
  appliedAt: string | null;
  error: string | null;
};

type Inputs = {
  trailCount: number;
  dsm: { file_id: string; original_name: string }[];
  assets: { asset_id: string; observed_on: string; published: boolean }[];
};
type InputsResult = { mountain: string; data?: Inputs; error?: boolean };

const stateLabel: Record<string, string> = {
  QUEUED: '대기',
  RUNNING: '실행 중',
  SUCCEEDED: '성공',
  FAILED: '실패',
  CANCELLED: '취소',
};

export function AdminDashboard({
  mountains,
  mountain,
  api,
  onPageChange,
}: {
  mountains: { id: string; name: string }[];
  mountain: string;
  api: Api;
  onPageChange: (page: AdminSection) => void;
}) {
  const [jobs, setJobs] = useState<Job[]>();
  const [jobsError, setJobsError] = useState(false);
  const [inputsResult, setInputsResult] = useState<InputsResult>();

  useEffect(() => {
    const controller = new AbortController();
    void api<Job[]>('/api/admin/jobs', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setJobs(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setJobsError(true);
      });
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    if (!mountain) return;
    const controller = new AbortController();
    void api<Inputs>(
      `/api/admin/mountains/${encodeURIComponent(mountain)}/inputs`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setInputsResult({ mountain, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setInputsResult({ mountain, error: true });
      });
    return () => controller.abort();
  }, [api, mountain]);

  const currentInputs =
    inputsResult?.mountain === mountain ? inputsResult : undefined;
  const inputsError = currentInputs?.error ?? false;
  const inputs = currentInputs?.data;
  const mountainJobs = jobs?.filter((job) => job.mountainId === mountain) ?? [];
  const running = mountainJobs.filter((job) =>
    ['QUEUED', 'RUNNING'].includes(job.state),
  ).length;
  const pendingReview = mountainJobs.filter(
    (job) => job.state === 'SUCCEEDED' && !job.reviewedAt,
  ).length;
  const reviewJobs = mountainJobs.filter(
    (job) => job.state === 'SUCCEEDED' && !job.reviewedAt,
  );
  const recentJobs = mountainJobs.slice(0, 5);
  const count = (
    value: number | undefined,
    loading: boolean,
    error: boolean,
  ) => (error ? '조회 실패' : loading ? '불러오는 중' : String(value ?? '—'));

  return (
    <div className="admin-dashboard">
      <section className="admin-metrics" aria-label="운영 현황 요약">
        {[
          ['등록 산', String(mountains.length), '산 목록 API'],
          [
            '등산로 구간',
            mountain
              ? count(inputs?.trailCount, !inputs && !inputsError, inputsError)
              : '산 선택 필요',
            mountain || '산 선택 필요',
          ],
          [
            '진행 중 작업',
            count(jobs ? running : undefined, !jobs && !jobsError, jobsError),
            '선택한 산 기준',
          ],
          [
            '검수 대기',
            count(
              jobs ? pendingReview : undefined,
              !jobs && !jobsError,
              jobsError,
            ),
            '성공한 미검수 작업',
          ],
        ].map(([label, value, detail]) => (
          <article className="admin-metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{detail}</small>
          </article>
        ))}
      </section>

      <section
        className="admin-workflow"
        aria-labelledby="admin-workflow-title"
      >
        <header>
          <h2 id="admin-workflow-title">운영 흐름</h2>
          <p>원천자료 등록부터 공개 적용까지 기존 관리 기능으로 이동합니다.</p>
        </header>
        <ol>
          {[
            ['01', '원천자료 등록', '등산로 · DSM · NDVI', 'sources'],
            ['02', '분석 요청', '산과 자료 조건 선택', 'jobs'],
            ['03', '분석 작업', '상태 · 실패 · 재시도', 'jobs'],
            ['04', '결과 검수', '산출물 및 통계 확인', 'publication'],
            ['05', '결과 공개', '활성 버전 및 복원 이력', 'publication'],
          ].map(([number, title, description, page]) => (
            <li key={number}>
              <button
                type="button"
                onClick={() => onPageChange(page as AdminSection)}
              >
                <span>{number}</span>
                <strong>{title}</strong>
                <small>{description}</small>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="admin-panel" aria-labelledby="recent-jobs-title">
        <header>
          <div>
            <h2 id="recent-jobs-title">최근 분석 작업</h2>
            <p>서버가 반환한 최신 작업 5건</p>
          </div>
          <button
            className="button"
            type="button"
            onClick={() => onPageChange('jobs')}
          >
            전체 작업 보기
          </button>
        </header>
        {jobsError ? (
          <p role="alert">작업 목록을 불러오지 못했습니다.</p>
        ) : !jobs ? (
          <p role="status">작업 목록을 불러오는 중입니다.</p>
        ) : recentJobs.length === 0 ? (
          <p>선택한 산의 작업이 없습니다.</p>
        ) : (
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">작업 ID</th>
                  <th scope="col">분석 유형</th>
                  <th scope="col">상태</th>
                  <th scope="col">시도</th>
                  <th scope="col">실패 사유</th>
                </tr>
              </thead>
              <tbody>
                {recentJobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <code>{job.id.slice(0, 8)}</code>
                    </td>
                    <td>{job.kind}</td>
                    <td>{stateLabel[job.state] ?? job.state}</td>
                    <td>{job.attempt}</td>
                    <td>{job.error ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="admin-dashboard-lower">
        <section className="admin-panel" aria-labelledby="review-queue-title">
          <header>
            <div>
              <h2 id="review-queue-title">검수 대기</h2>
              <p>검수되지 않은 성공 작업</p>
            </div>
            <button
              className="button"
              type="button"
              onClick={() => onPageChange('publication')}
            >
              결과 검수
            </button>
          </header>
          {jobsError ? (
            <p role="alert">검수 대기 목록을 불러오지 못했습니다.</p>
          ) : !jobs ? (
            <p role="status">작업 목록을 불러오는 중입니다.</p>
          ) : reviewJobs.length === 0 ? (
            <p>검수 대기 작업이 없습니다.</p>
          ) : (
            <ul className="admin-review-queue">
              {reviewJobs.map((job) => (
                <li key={job.id}>
                  <span>{job.kind}</span>
                  <code>{job.id.slice(0, 8)}</code>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-panel" aria-labelledby="source-status-title">
          <header>
            <div>
              <h2 id="source-status-title">원천자료 현황</h2>
              <p>
                {mountains.find(({ id }) => id === mountain)?.name ?? '대상 산'}
              </p>
            </div>
            <button
              className="button"
              type="button"
              onClick={() => onPageChange('sources')}
            >
              원천자료 관리
            </button>
          </header>
          {inputsError ? (
            <p role="alert">선택한 산의 자료 현황을 불러오지 못했습니다.</p>
          ) : !inputs ? (
            <p role="status">
              {mountain ? '자료 현황을 불러오는 중입니다.' : '산을 선택하세요.'}
            </p>
          ) : (
            <dl className="admin-source-summary">
              <dt>등산로</dt>
              <dd>{inputs.trailCount}개 구간</dd>
              <dt>DSM</dt>
              <dd>{inputs.dsm.length}개</dd>
              <dt>NDVI 관측 영상</dt>
              <dd>{inputs.assets.length}개</dd>
              <dt>공개 NDVI</dt>
              <dd>
                {inputs.assets.filter((asset) => asset.published).length}개
              </dd>
            </dl>
          )}
        </section>
      </div>
    </div>
  );
}
