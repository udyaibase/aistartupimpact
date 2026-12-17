import { describe, it, expect } from 'vitest';
import { isTrustedImage } from '@/lib/trusted-image';

describe('isTrustedImage: review screens load only our own pictures', () => {
  it.each([
    'https://webhook.site/12167e66-477b-417f-9a49-02efb37a1a52/logo.png',
    'http://media.udyaibase.com/a.png', 'https://media.udyaibase.com.evil.example/a.png', 'https://evil.example/media.udyaibase.com/a.png',
    'javascript:alert(1)', 'data:image/png;base64,AAAA', '//evil.example/a.png', '', null, undefined,
  ])('refuses %j', (url) => { expect(isTrustedImage(url)).toBe(false); });

  it.each(['https://media.udyaibase.com/logos/a.png', 'https://lh3.googleusercontent.com/a/abc', '/uploads/a.png'])(
    'accepts %j', (url) => { expect(isTrustedImage(url)).toBe(true); });
});
