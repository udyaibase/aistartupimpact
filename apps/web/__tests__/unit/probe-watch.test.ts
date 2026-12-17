import { describe, it, expect, vi, beforeEach } from 'vitest';

const opsAlert = vi.fn(() => Promise.resolve(true));
vi.mock('@/lib/ops/alert', () => ({ opsAlert: (...a: unknown[]) => opsAlert(...(a as [])) }));
vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn(); } }));

import { probeSigns, watchForProbe } from '@/lib/security/probe-watch';
import { isPrivateAddress } from '@udyaibase/utils/safe-url';

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

describe('probeSigns: the 14 Dec 2026 probes are recognised', () => {
  it.each([
    ['Test Bcc: attacker@evil.com Subject: Hacked', 'email header text'],
    ['"><img src=x onerror=alert(1)>', 'script code'],
    ['<svg onload=alert(1)>', 'script code'],
    ['<script>alert(document.domain)</script>', 'script code'],
    ['https://webhook.site/12167e66-477b-417f-9a49-02efb37a1a52/ssrf-domain-verify', 'a request-catcher address'],
    ['http://169.254.169.254/latest/meta-data/', 'an internal address'],
    ['https://abc123.oast.fun/x', 'a request-catcher address'],
    ["x' OR '1'='1", 'database commands'],
    ['1 UNION SELECT password FROM users', 'database commands'],
    ['{{7*7}}', 'template code'],
    ['../../../../etc/passwd', 'a file path trick'],
  ])('%j → %s', (text, sign) => { expect(probeSigns(text)).toContain(sign); });

  it.each([
    'Ravi Kumar', 'Great tool, saves me an hour a day. 5 > 4 for sure <3', 'https://acme.ai', 'https://www.sarvam.ai/about',
    'We help teams select the right model and drop latency by 40%.', 'Subject matter experts loved it: fast and reliable.',
    'Contact us at hello@acme.ai', 'My website is mywebhook.sites.example.com', null, undefined, '',
  ])('leaves ordinary text alone: %j', (text) => { expect(probeSigns(text)).toEqual([]); });
});

describe('watchForProbe', () => {
  it('alerts the team once per account, with what was typed, and reports the signs', async () => {
    const signs = watchForProbe({ who: 'vogab77057@kruat.com', where: 'a tool review', texts: ['Nice', '<script>alert(document.domain)</script>'] });
    expect(signs).toEqual(['script code']);
    await Promise.resolve();
    expect(opsAlert).toHaveBeenCalledTimes(1);
    const [key, subject, lines] = opsAlert.mock.calls[0] as unknown as [string, string, string[]];
    expect(key).toBe('probe:vogab77057@kruat.com');
    expect(subject).toContain('vogab77057@kruat.com');
    expect(lines.join('\n')).toContain('a tool review');
  });

  it('stays silent for ordinary text', () => {
    expect(watchForProbe({ who: 'a@acme.ai', where: 'a tool review', texts: ['Great tool', 'Does what it says.'] })).toEqual([]);
    expect(opsAlert).not.toHaveBeenCalled();
  });

  it('never throws into the request it watches, even when the alert fails', async () => {
    opsAlert.mockRejectedValueOnce(new Error('mail down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => watchForProbe({ who: 'x', where: 'y', texts: ['<script>alert(1)</script>'] })).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});

describe('isPrivateAddress: nothing inside a network counts as public', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '198.18.0.1', '198.19.255.255', '192.0.0.1', '192.0.2.5', '198.51.100.7', '203.0.113.9', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fe90::1', 'febf::1', 'fec0::1', 'ff02::1', '2001:db8::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '64:ff9b::a9fe:a9fe', '64:ff9b::10.0.0.1', '2002:7f00:1::1', '2002:c0a8:101::',
    'not-an-ip', '1.2.3', '999.1.1.1',
  ])('%s is private', (ip) => { expect(isPrivateAddress(ip)).toBe(true); });

  it.each(['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '198.17.0.1', '198.20.0.1', '192.0.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8', '64:ff9b::808:808'])(
    '%s is public', (ip) => { expect(isPrivateAddress(ip)).toBe(false); });
});
