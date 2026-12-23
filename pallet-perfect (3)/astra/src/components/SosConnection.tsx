import React, { useEffect, useState } from 'react';
import { auth } from '../../../src/lib/firebase';

export class SosRequestError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

type SosAction =
  | { action: 'lookup' | 'shipment'; po: string }
  | { action: 'status' | 'connect' }
  | { action: 'register'; clientId: string; clientSecret: string };

export async function sosRequest<T>(body: SosAction): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new SosRequestError('Sign in to Palletizer to use SOS Inventory.', 'UNAUTHORIZED');

  const response = await fetch('/api/sos', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + await user.getIdToken(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new SosRequestError(
      typeof data?.error === 'string' ? data.error : 'SOS lookup is unavailable. Try again in a moment.',
      typeof data?.code === 'string' ? data.code : 'UNAVAILABLE',
    );
  }
  return data as T;
}

type ConnectionStatus = { connected: boolean; canConnect: boolean; configured: boolean; canConfigure?: boolean; redirectUri?: string };

export function SosConnection() {
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const registrationAvailable = status?.canConfigure && (!status.configured || editing);

  const register = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await sosRequest({ action: 'register', clientId: String(fields.get('clientId') ?? '').trim(), clientSecret: String(fields.get('clientSecret') ?? '').trim() });
      setEditing(false);
      setAttempt(a => a + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the SOS registration.');
    } finally {
      form.reset();
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    setError('');
    setStatus(null);
    sosRequest<ConnectionStatus>({ action: 'status' })
      .then(result => { if (active) setStatus(result); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Connection status is unavailable.'); });
    return () => { active = false; };
  }, [attempt]);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const { authorizationUrl } = await sosRequest<{ authorizationUrl: string }>({ action: 'connect' });
      const url = new URL(authorizationUrl);
      if (url.origin !== 'https://api.sosinventory.com' || url.pathname !== '/oauth2/authorize') {
        throw new Error('The server did not return an SOS authorization page.');
      }
      window.location.assign(url.href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to open SOS authorization.');
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded border border-slate-200 bg-white p-5 text-slate-800">
      <h3 className="font-bold">SOS Inventory connection</h3>
      <p className="text-sm text-slate-600" role="status">
        {status?.connected ? 'Connected for sales-order lookup.'
          : status && !status.configured ? 'Server setup is required before SOS can request authorization.'
          : status?.canConnect ? 'Open SOS Inventory and authorize this app to look up sales orders.'
          : status ? 'A connection administrator can authorize SOS Inventory here.'
          : !error ? 'Checking connection…' : ''}
      </p>
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
      {registrationAvailable && (
        <form onSubmit={register} className="space-y-3 text-sm">
          <p>Register the app in <a className="font-semibold text-indigo-700 underline" href="https://developer.sosinventory.com/" target="_blank" rel="noreferrer">SOS Developer Portal</a> with this redirect URI.</p>
          <code className="block break-all rounded bg-slate-100 p-2">{status.redirectUri}</code>
          <label className="block">Client ID<input autoComplete="off" name="clientId" required className="mt-1 block w-full rounded border border-slate-300 p-2" /></label>
          <label className="block">Client secret<input autoComplete="new-password" name="clientSecret" type="password" required className="mt-1 block w-full rounded border border-slate-300 p-2" /></label>
          <button type="submit" disabled={busy} className="rounded bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-50">Save SOS registration</button>
        </form>
      )}
      {status?.configured && status.canConnect && !status.connected && (
        <button type="button" disabled={busy} className="rounded bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-50" onClick={connect}>
          {busy ? 'Opening SOS…' : 'Authorize SOS Inventory'}
        </button>
      )}
      {status?.configured && status.canConfigure && !status.connected && (
        <button type="button" disabled={busy} className="ml-2 px-2 py-1 text-sm font-semibold text-indigo-700" onClick={() => setEditing(!editing)}>{editing ? 'Cancel edit' : 'Edit app registration'}</button>
      )}
      {(status || error) && <button type="button" disabled={busy} className="ml-2 px-2 py-1 text-sm font-semibold text-indigo-700" onClick={() => setAttempt(a => a + 1)}>Check connection</button>}
    </section>
  );
}
