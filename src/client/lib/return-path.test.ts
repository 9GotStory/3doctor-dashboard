import { afterEach, describe, expect, it } from 'vitest';
import { clearReturnPath, rememberReturnPath, takeReturnPath } from './return-path';

describe('return path after login (ADR-0014)', () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it.each([
    '/?year=2569&tab=elderly&units=00588',
    '/personal?hospcode=GA0000588',
    '/admin',
    '/sync',
  ])('returns to %j once', (path) => {
    rememberReturnPath(path);
    expect(takeReturnPath()).toBe(path);
    expect(takeReturnPath()).toBe('/');
  });

  const REJECTED = [
    '//evil.example',
    '//evil.example/personal',
    'https://evil.example',
    'https://evil.example/personal',
    '/\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
    '/auth/callback?code=1&state=2',
    '/login',
    '/unknown',
    '/personal/../login',
    '',
  ];

  it.each(REJECTED)('rejects %j when writing', (path) => {
    rememberReturnPath(path);
    expect(sessionStorage.length).toBe(0);
    expect(takeReturnPath()).toBe('/');
  });

  it.each(REJECTED)('rejects %j when reading a tampered value', (path) => {
    rememberReturnPath('/admin');
    sessionStorage.setItem(sessionStorage.key(0)!, path);
    expect(takeReturnPath()).toBe('/');
  });

  it('strips `search` when writing and when reading', () => {
    rememberReturnPath('/personal?search=1234567890123&tab=completeness');
    const key = sessionStorage.key(0)!;
    expect(sessionStorage.getItem(key)).toBe('/personal?tab=completeness');

    sessionStorage.setItem(key, '/personal?tab=completeness&search=1234567890123');
    expect(takeReturnPath()).toBe('/personal?tab=completeness');
  });

  it('forgets an earlier destination when the newest one is not allowed, or when cleared', () => {
    rememberReturnPath('/admin');
    rememberReturnPath('/login');
    expect(takeReturnPath()).toBe('/');

    rememberReturnPath('/admin');
    clearReturnPath();
    expect(takeReturnPath()).toBe('/');
  });
});
