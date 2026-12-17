import { useEffect, useRef, useState, type FormEvent } from 'react';
import { post, type Api } from '../auth/adminApi';

type Mountain = {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
};
type UploadedFile = { name: string; id: string };
type SourceKind = 'TRAILS' | 'DSM';
type Bounds = { west: string; south: string; east: string; north: string };
type NewMountain = {
  id: string;
  name: string;
  longitude: string;
  latitude: string;
  elevationM: string;
  analysisArea: string;
  stacSearchArea: string;
};

const NEW_MOUNTAIN = '__new__';
const emptyBounds: Bounds = { west: '', south: '', east: '', north: '' };
const emptyMountain: NewMountain = {
  id: '',
  name: '',
  longitude: '',
  latitude: '',
  elevationM: '',
  analysisArea: '',
  stacSearchArea: '',
};

export function SourceFiles({
  api,
  mountain,
  mountains,
  onSubmitted,
}: {
  api: Api;
  mountain: string;
  mountains: Mountain[];
  onSubmitted?: (mountainId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<SourceKind>('TRAILS');
  const [file, setFile] = useState<File>();
  const [uploadedFile, setUploadedFile] = useState<UploadedFile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [trailVersion, setTrailVersion] = useState('');
  const [sourceCode, setSourceCode] = useState('');
  const [encoding, setEncoding] = useState('CP949');
  const [bounds, setBounds] = useState(emptyBounds);
  const [dsmSource, setDsmSource] = useState('');
  const [dsmVersion, setDsmVersion] = useState('');
  const [verticalDatum, setVerticalDatum] = useState('');
  const [newMountain, setNewMountain] = useState(emptyMountain);
  const isNewMountain = mountain === NEW_MOUNTAIN;
  const selectedMountain = mountains.find((item) => item.id === mountain);

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open)
      dialog.current.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!isNewMountain && !selectedMountain)
        throw new Error('대상 산을 먼저 선택하세요.');
      if (!file && !uploadedFile) throw new Error('원천 파일을 선택하세요.');

      const mountainId = isNewMountain ? newMountain.id.trim() : mountain;
      const name = isNewMountain
        ? newMountain.name.trim()
        : selectedMountain!.name;
      const longitude = isNewMountain
        ? Number(newMountain.longitude)
        : selectedMountain!.longitude;
      const latitude = isNewMountain
        ? Number(newMountain.latitude)
        : selectedMountain!.latitude;
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(mountainId))
        throw new Error('산 ID는 영문 소문자, 숫자, 하이픈으로 입력하세요.');
      if (!name || !Number.isFinite(longitude) || !Number.isFinite(latitude))
        throw new Error('산 이름과 WGS84 대표 좌표를 확인하세요.');
      if (isNewMountain && !newMountain.stacSearchArea.trim())
        throw new Error('신규 산의 위성영상 검색 영역을 입력하세요.');
      const area = newMountain.analysisArea.trim()
        ? JSON.parse(newMountain.analysisArea)
        : undefined;
      const stacSearchArea = newMountain.stacSearchArea.trim()
        ? JSON.parse(newMountain.stacSearchArea)
        : undefined;

      const trail = kind === 'TRAILS';
      const parsedBounds = [
        bounds.west,
        bounds.south,
        bounds.east,
        bounds.north,
      ].map(Number);
      if (
        trail &&
        (!trailVersion.trim() ||
          !/^\d{1,20}$/.test(sourceCode) ||
          parsedBounds.some((value) => !Number.isFinite(value)))
      )
        throw new Error('등산로 버전, 원천 코드, WGS84 범위를 확인하세요.');
      if (
        !trail &&
        (!dsmSource.trim() || !dsmVersion.trim() || !verticalDatum.trim())
      )
        throw new Error('DSM 출처, 버전, 수직 기준을 입력하세요.');

      let stored = uploadedFile;
      if (!stored) {
        const selectedFile = file;
        if (!selectedFile) throw new Error('원천 파일을 선택하세요.');
        stored = await api<UploadedFile>('/api/admin/files', {
          method: 'POST',
          body: selectedFile,
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(selectedFile.name),
          },
        });
        setUploadedFile(stored);
      }

      const draft = {
        name,
        longitude,
        latitude,
        elevationM:
          isNewMountain && newMountain.elevationM.trim()
            ? Number(newMountain.elevationM)
            : null,
        analysisArea: area,
        stacSearchArea,
        trailVersion: trail ? trailVersion.trim() : '',
        encoding: trail ? encoding : 'CP949',
        bounds: trail ? parsedBounds : [],
        trails: trail ? [{ fileId: stored.id, sourceCode }] : [],
        dsm: trail
          ? []
          : [
              {
                fileId: stored.id,
                source: dsmSource.trim(),
                version: dsmVersion.trim(),
                verticalDatum: verticalDatum.trim(),
              },
            ],
      };
      await api('/api/admin/jobs', post({ kind: 'INTAKE', mountainId, draft }));
      onSubmitted?.(mountainId);
      setNotice('파일을 올리고 선택한 산의 원천자료 작업을 만들었습니다.');
      setOpen(false);
      setFile(undefined);
      setUploadedFile(undefined);
      setNewMountain(emptyMountain);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        className="button"
        type="button"
        disabled={!mountain || busy}
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        원천 파일 업로드
      </button>
      {notice && (
        <span className="source-upload-notice" role="status">
          {notice}
        </span>
      )}
      <dialog
        className="source-upload-dialog"
        ref={dialog}
        aria-labelledby="source-upload-title"
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) setOpen(false);
        }}
        onClose={() => setOpen(false)}
      >
        <form onSubmit={submit}>
          <header>
            <div>
              <p>운영 관리 / 원천자료</p>
              <h2 id="source-upload-title">원천 파일 올리기</h2>
              <p>
                파일을 저장하고 선택한 산의 원천자료 확인 작업을 시작합니다.
              </p>
            </div>
            <button
              className="button"
              type="button"
              disabled={busy}
              aria-label="업로드 창 닫기"
              onClick={() => setOpen(false)}
            >
              닫기
            </button>
          </header>
          <p className="source-upload-target">
            대상 산 ·{' '}
            {isNewMountain
              ? '새 산 등록'
              : selectedMountain
                ? `${selectedMountain.name} (${selectedMountain.id})`
                : '산을 선택하지 않았습니다'}
          </p>
          {isNewMountain && (
            <fieldset>
              <legend>신규 산 정보</legend>
              <div className="source-upload-grid">
                <label>
                  산 ID
                  <input
                    value={newMountain.id}
                    onChange={(event) =>
                      setNewMountain((value) => ({
                        ...value,
                        id: event.target.value,
                      }))
                    }
                    pattern="[a-z0-9][a-z0-9-]{0,79}"
                    placeholder="예: seoraksan"
                    required
                  />
                </label>
                <label>
                  산 이름
                  <input
                    value={newMountain.name}
                    onChange={(event) =>
                      setNewMountain((value) => ({
                        ...value,
                        name: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  경도 (WGS84)
                  <input
                    type="number"
                    step="any"
                    value={newMountain.longitude}
                    onChange={(event) =>
                      setNewMountain((value) => ({
                        ...value,
                        longitude: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  위도 (WGS84)
                  <input
                    type="number"
                    step="any"
                    value={newMountain.latitude}
                    onChange={(event) =>
                      setNewMountain((value) => ({
                        ...value,
                        latitude: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  고도 (m, 선택)
                  <input
                    type="number"
                    step="any"
                    value={newMountain.elevationM}
                    onChange={(event) =>
                      setNewMountain((value) => ({
                        ...value,
                        elevationM: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>
              <label>
                분석 영역 GeoJSON (선택)
                <textarea
                  rows={4}
                  value={newMountain.analysisArea}
                  onChange={(event) =>
                    setNewMountain((value) => ({
                      ...value,
                      analysisArea: event.target.value,
                    }))
                  }
                  placeholder='{"type":"Polygon","coordinates":[...]}'
                  spellCheck={false}
                />
              </label>
              <label>
                위성영상 검색 영역 GeoJSON (필수)
                <textarea
                  rows={4}
                  value={newMountain.stacSearchArea}
                  onChange={(event) =>
                    setNewMountain((value) => ({
                      ...value,
                      stacSearchArea: event.target.value,
                    }))
                  }
                  placeholder='{"type":"Polygon","coordinates":[...]}'
                  spellCheck={false}
                  required
                />
              </label>
            </fieldset>
          )}
          <label>
            자료 종류
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value as SourceKind)}
            >
              <option value="TRAILS">등산로 ZIP</option>
              <option value="DSM">DSM GeoTIFF</option>
            </select>
          </label>
          <label>
            파일
            <input
              type="file"
              accept={
                kind === 'TRAILS'
                  ? '.zip,application/zip'
                  : '.tif,.tiff,image/tiff'
              }
              required={!uploadedFile}
              onChange={(event) => {
                setFile(event.target.files?.[0]);
                setUploadedFile(undefined);
                setError('');
              }}
            />
          </label>
          {uploadedFile && (
            <p role="status">
              업로드 완료 · {uploadedFile.name} · 등록 작업 재시도에 저장된
              파일을 사용합니다.
            </p>
          )}
          {kind === 'TRAILS' ? (
            <>
              <div className="source-upload-grid">
                <label>
                  자료 버전
                  <input
                    value={trailVersion}
                    onChange={(event) => setTrailVersion(event.target.value)}
                    placeholder="원천 데이터 버전"
                    required
                  />
                </label>
                <label>
                  문자 인코딩
                  <select
                    value={encoding}
                    onChange={(event) => setEncoding(event.target.value)}
                  >
                    <option value="CP949">CP949</option>
                    <option value="UTF-8">UTF-8</option>
                    <option value="EUC-KR">EUC-KR</option>
                  </select>
                </label>
                <label>
                  원천 코드 (숫자)
                  <input
                    inputMode="numeric"
                    pattern="[0-9]{1,20}"
                    value={sourceCode}
                    onChange={(event) => setSourceCode(event.target.value)}
                    required
                  />
                </label>
              </div>
              <fieldset>
                <legend>등산로 범위 (WGS84)</legend>
                <div className="source-upload-grid source-upload-bounds">
                  {(['west', 'south', 'east', 'north'] as const).map((edge) => (
                    <label key={edge}>
                      {
                        {
                          west: '서쪽 경도',
                          south: '남쪽 위도',
                          east: '동쪽 경도',
                          north: '북쪽 위도',
                        }[edge]
                      }
                      <input
                        type="number"
                        step="any"
                        value={bounds[edge]}
                        onChange={(event) =>
                          setBounds((value) => ({
                            ...value,
                            [edge]: event.target.value,
                          }))
                        }
                        required
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            <div className="source-upload-grid">
              <label>
                DSM 출처
                <input
                  value={dsmSource}
                  onChange={(event) => setDsmSource(event.target.value)}
                  required
                />
              </label>
              <label>
                자료 버전
                <input
                  value={dsmVersion}
                  onChange={(event) => setDsmVersion(event.target.value)}
                  required
                />
              </label>
              <label>
                수직 기준
                <input
                  value={verticalDatum}
                  onChange={(event) => setVerticalDatum(event.target.value)}
                  placeholder="예: EGM96"
                  required
                />
              </label>
            </div>
          )}
          <p className="source-upload-help">
            등록 작업은 파일 체크섬과 공간 범위를 먼저 확인합니다. 검토가 끝난
            뒤 작업 목록에서 미리보기를 승인해야 산에 연결됩니다.
          </p>
          {error && (
            <p role="alert">원천자료 작업을 만들지 못했습니다 · {error}</p>
          )}
          <footer>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              취소
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={busy}
            >
              {busy
                ? '파일 확인 및 작업 생성 중…'
                : '업로드하고 확인 작업 시작'}
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
