import { createECDH, createHmac, createCipheriv, createSign, randomBytes } from 'node:crypto';
import { env } from '../config/env';
import { PushSubscription } from '../models/PushSubscription';

const b64url = (value: Buffer | string) => Buffer.from(value).toString('base64url');
const fromB64url = (value: string) => Buffer.from(value, 'base64url');

function hmac(key: Buffer, value: Buffer) { return createHmac('sha256', key).update(value).digest(); }

function hkdfExpand(prk: Buffer, info: Buffer, length: number) {
  let previous = Buffer.alloc(0);
  const chunks: Buffer[] = [];
  for (let counter = 1; Buffer.concat(chunks).length < length; counter += 1) {
    previous = hmac(prk, Buffer.concat([previous, info, Buffer.from([counter])]));
    chunks.push(previous);
  }
  return Buffer.concat(chunks).subarray(0, length);
}

function vapidJwt(audience: string) {
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64url(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: env.vapidSubject }));
  const input = `${header}.${claims}`;
  const signer = createSign('SHA256'); signer.update(input); signer.end();
  const signature = signer.sign({ key: env.vapidPrivateKey.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64url(signature)}`;
}

function encryptPayload(payload: unknown, userPublicKey: Buffer, authSecret: Buffer) {
  const ecdh = createECDH('prime256v1');
  const serverPublicKey = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(userPublicKey);
  const authPrk = hmac(authSecret, sharedSecret);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), userPublicKey, serverPublicKey]);
  const ikm = hkdfExpand(authPrk, info, 32);
  const salt = randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0'), 12);
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const cleartext = Buffer.concat([Buffer.from(JSON.stringify(payload)), Buffer.from([2])]);
  const encrypted = Buffer.concat([cipher.update(cleartext), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(serverPublicKey.length, 20);
  return Buffer.concat([header, serverPublicKey, encrypted]);
}

export function pushConfigured() {
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey);
}

export async function sendPushToUser(userId: string, payload: { title: string; body: string; url?: string }) {
  if (!pushConfigured()) return 0;
  const subscriptions = await PushSubscription.find({ userId }).limit(20);
  let delivered = 0;
  for (const subscription of subscriptions) {
    try {
      const endpoint = new URL(subscription.endpoint);
      const publicKey = fromB64url(subscription.p256dh);
      const auth = fromB64url(subscription.auth);
      const body = encryptPayload(payload, publicKey, auth);
      const response = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `vapid t=${vapidJwt(endpoint.origin)}, k=${env.vapidPublicKey}`,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '86400',
        },
        body,
      });
      if (response.ok || response.status === 201) {
        delivered += 1;
        subscription.lastUsedAt = new Date();
        await subscription.save();
      } else if (response.status === 404 || response.status === 410) {
        await subscription.deleteOne();
      }
    } catch (error) {
      // A malformed or expired endpoint is removed; transient gateway failures remain for retry.
      if (error instanceof TypeError) await subscription.deleteOne();
      else console.error('[HABITERRA] Push send failed:', error);
    }
  }
  return delivered;
}
