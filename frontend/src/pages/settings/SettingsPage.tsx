import { Fragment } from 'react';
import './settings.css';

const summaries = [
  ['분석 계절', '영상 기준', '등록된 NDVI 관측 자료에서 선택'],
  ['결과 표시', '지표별', '구간별 분석 근거 확인'],
  ['분석 기준', '검증 전', '가중치·유사 후보 기준 미확정'],
  ['활성 자료', '검수 기준', '검수 후 공개 버전 적용'],
];

function PolicyRows({
  rows,
}: {
  rows: readonly (readonly [string, string])[];
}) {
  return (
    <dl className="settings-rows">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function SettingsPage({
  onAnalysis,
  onCollection,
}: {
  onAnalysis: () => void;
  onCollection: () => void;
}) {
  return (
    <main className="admin-page settings-page">
      <header className="admin-title">
        <div>
          <p>환경 설정 / 분석 기준 및 자료 정책</p>
          <h1>환경 설정</h1>
          <p className="admin-title-description">
            환경 분석 기준과 데이터 이용 정책을 확인합니다.
          </p>
        </div>
        <span className="badge">읽기 전용</span>
      </header>

      <section className="admin-metrics" aria-label="환경 설정 요약">
        {summaries.map(([label, value, note]) => (
          <article className="admin-metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>

      <div className="settings-panels">
        <section className="admin-panel">
          <header>
            <div>
              <h2>분석 기준 관리</h2>
              <p>계절별 우선 표시 기준은 검토 중입니다.</p>
            </div>
            <span className="badge" data-tone="warning">
              설계안
            </span>
          </header>
          <PolicyRows
            rows={[
              ['봄 / 가을', '일조·식생 비교 중심'],
              ['여름', '열 노출 저감 후보 우선'],
              ['겨울', '강설 후 점검 후보 우선'],
            ]}
          />
          <div className="settings-divider settings-analysis">
            <h3>비교 기준</h3>
            <div className="settings-comparison">
              <label>
                기본 후보 표시
                <input readOnly value="미설정" />
              </label>
              <label>
                기본 비교 시간대
                <input readOnly value="화면에서 날짜와 시각 선택" />
              </label>
            </div>
            <PolicyRows
              rows={[
                ['종합 점수 산식', '검증 후 적용'],
                ['유사 후보 기준', '검증 후 적용'],
              ]}
            />
            <p>비교 지표는 실제 위험 확률이나 체감온도를 나타내지 않습니다.</p>
            <details>
              <summary className="button">분석 기준 상세 보기</summary>
              <p>
                현재 화면은 실제 NDVI·잠재 일조·기상 자료를 지표별로 제공합니다.
                종합 순위와 계절별 자동 후보는 미산출이며, 잠재 일조는 지형
                조건을 기준으로 모의한 값입니다.
              </p>
            </details>
          </div>
        </section>

        <section className="admin-panel settings-spaced">
          <header>
            <div>
              <h2>기상 자료 관리</h2>
              <p>산행 시점의 관측·예보 근거 확인</p>
            </div>
          </header>
          <PolicyRows
            rows={[
              ['관측 자료', '기상청 ASOS'],
              ['예보 자료', '기상청 단기예보'],
              ['최근 수신 시각', '관리 API 미제공'],
              ['강설 확인 상태', '산행 시점별 조회'],
            ]}
          />
          <p className="settings-divider">
            환경 분석에서 대상 산과 날짜·시간을 선택한 뒤 자료 상세의 산 대표
            기상을 확인하세요. 강설 결측은 자료 부족으로 표시합니다.
          </p>
          <button
            className="button settings-action"
            type="button"
            onClick={onAnalysis}
          >
            환경 분석에서 기상 확인
          </button>
        </section>

        <section className="admin-panel settings-spaced">
          <header>
            <div>
              <h2>자동수집 및 자료 품질</h2>
              <p>위성영상 수집 정책과 NDVI 자료 검수</p>
            </div>
          </header>
          <PolicyRows
            rows={[
              ['자동수집 정책', 'API 미제공'],
              ['구름 / 그림자', '품질 마스크 확인'],
              ['대상 영역 유효 픽셀', '자료별 유효 범위 확인'],
              ['공개 적용', '분석 결과 검수 후 적용'],
            ]}
          />
          <button
            className="button settings-action"
            type="button"
            onClick={onCollection}
          >
            자동수집 정책으로 이동
          </button>
        </section>

        <section className="admin-panel settings-spaced">
          <header>
            <div>
              <h2>관리자 환경</h2>
              <p>서비스 운영 방식 및 관리 범위</p>
            </div>
          </header>
          <PolicyRows
            rows={[
              ['환경 설정 이용 대상', '관리자'],
              ['최초 접속', '지도 중심 환경 분석'],
              ['분석 자료 조회', '공개된 활성 버전'],
              ['현장점검 이력', '현장점검 관리에서 조회'],
            ]}
          />
          <button
            className="button settings-action"
            type="button"
            onClick={onAnalysis}
          >
            환경 분석으로 이동
          </button>
        </section>
      </div>
    </main>
  );
}
