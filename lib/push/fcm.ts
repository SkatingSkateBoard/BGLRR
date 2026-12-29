// lib/push/fcm.ts
// Sends Firebase Cloud Messaging (HTTP v1) alarms from the server.
// Uses fetch and Web Crypto only, so it runs on Cloudflare Workers.
// Messages are data-only: the Android app builds the alert itself, so it can show it full screen.

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export type AlarmMessage = {
  channelId: string;
  title: string;
  body: string;
  data: Record<string, string>; // FCM data values must all be strings
  fullscreen?: boolean; // show the full-screen alert on the phone
  sound?: string; // unused now: the sound comes from the channel. Kept so other callers still compile.
};

let cachedToken: { value: string; expiresAt: number } | null = null;

function loadServiceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
  return JSON.parse(raw) as ServiceAccount;
}

function base64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN [^-]+-----|-----END [^-]+-----|\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.value;

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claims}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`FCM auth failed (${res.status}).`);

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

/** Sends one alarm to each token. Returns the tokens FCM reports as dead so they can be removed. */
export async function sendAlarm(
  tokens: string[],
  msg: AlarmMessage
): Promise<{ sent: number; dead: string[] }> {
  if (tokens.length === 0) return { sent: 0, dead: [] };

  const sa = loadServiceAccount();
  const accessToken = await getAccessToken(sa);
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  const results = await Promise.all(
    tokens.map(async (token) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            // Data only, so the app shows the alert itself (full screen when allowed).
            data: {
              ...msg.data,
              title: msg.title,
              body: msg.body,
              channelId: msg.channelId,
              fullscreen: msg.fullscreen ? 'true' : 'false',
            },
            android: {
              priority: 'HIGH',
              ttl: '60s',
            },
          },
        }),
      });

      if (res.ok) return { ok: true, dead: false, token };
      const body = await res.text();
      const dead = res.status === 404 || body.includes('UNREGISTERED');
      return { ok: false, dead, token };
    })
  );

  return {
    sent: results.filter((r) => r.ok).length,
    dead: results.filter((r) => !r.ok && r.dead).map((r) => r.token),
  };
}