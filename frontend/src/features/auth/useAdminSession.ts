import { useCallback, useEffect, useState } from 'react';
import { post } from './adminApi';

type Session = { username: string; csrf: string };

export function useAdminSession() {
  const [session, setSession] = useState<Session | null>();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const api = useCallback(
    async <T>(path: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers);
      if (session) headers.set('X-RidgeLens-CSRF', session.csrf);
      const response = await fetch(path, { ...init, headers });
      if (response.status === 401 && session && !init?.signal?.aborted) {
        setSession((current) => (current === session ? null : current));
        setMessage('관리자 세션이 만료되었습니다. 다시 로그인하세요.');
      }
      if (!response.ok) throw new Error(`요청 실패 (${response.status})`);
      const text = await response.text();
      return (text ? JSON.parse(text) : undefined) as T;
    },
    [session],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/admin/session', { signal: controller.signal })
      .then(async (response) => {
        const current = response.ok
          ? ((await response.json()) as Session)
          : null;
        if (controller.signal.aborted) return;
        if (!response.ok && response.status !== 401)
          setMessage('세션을 확인하지 못했습니다.');
        setSession(current);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSession(null);
        setMessage('세션 확인 중 연결 오류가 발생했습니다.');
      });
    return () => controller.abort();
  }, []);

  const login = async (data: FormData) => {
    setPending(true);
    setMessage('');
    try {
      const request = post({
        username: data.get('username'),
        password: data.get('password'),
      });
      setSession(
        await api<Session>('/api/admin/session', {
          ...request,
          headers: {
            'Content-Type': 'application/json',
            'X-RidgeLens-Login': '1',
          },
        }),
      );
    } catch (error) {
      setMessage(
        error instanceof Error && error.message.includes('(401)')
          ? '관리자 계정을 확인해 주세요.'
          : '로그인 요청에 실패했습니다.',
      );
    } finally {
      setPending(false);
    }
  };

  const logout = async () => {
    setPending(true);
    setMessage('');
    try {
      await api('/api/admin/logout', post());
      setSession(null);
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('(401)')))
        setMessage('로그아웃에 실패했습니다.');
    } finally {
      setPending(false);
    }
  };

  return { session, api, message, pending, login, logout };
}
