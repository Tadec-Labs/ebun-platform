import { whatsAppShareText, whatsAppShareUrl } from './whatsapp-share';

describe('whatsAppShareUrl', () => {
  const input = {
    phone: '+2348031234567',
    name: '  Ada   Obi ',
    companyName: 'Acme Ltd ',
    giftUrl: 'https://app.ebun.com.ng/reveal/abc123',
    expiresAt: '2027-03-12T10:00:00Z',
  };

  it('opens a chat with the person, message already written', () => {
    const url = whatsAppShareUrl(input);
    expect(url).not.toBeNull();
    const parsed = new URL(url as string);
    expect(parsed.origin).toBe('https://wa.me');
    expect(parsed.pathname).toBe('/2348031234567');
    expect(parsed.searchParams.get('text')).toBe(whatsAppShareText(input));
  });

  it('encodes the message so links and line breaks survive', () => {
    const url = whatsAppShareUrl(input) as string;
    expect(url).not.toContain(' ');
    expect(url).not.toContain('\n');
    expect(url).toContain(encodeURIComponent(input.giftUrl));
  });

  it('works for numbers outside Nigeria that carry their +', () => {
    const url = whatsAppShareUrl({ ...input, phone: '+447911123456' });
    expect(url).toMatch(/^https:\/\/wa\.me\/447911123456\?text=/);
  });

  it.each(['08031234567', '2348031234567', '+0123', 'abc', ''])(
    'refuses a number that is not stored as E.164 (%p)',
    (phone) => {
      expect(whatsAppShareUrl({ ...input, phone })).toBeNull();
    },
  );

  it.each([
    '/reveal/abc123',
    'app.ebun.com.ng/reveal/x',
    '',
    'javascript:alert(1)',
  ])('refuses a gift link that is not a full web address (%p)', (giftUrl) => {
    expect(whatsAppShareUrl({ ...input, giftUrl })).toBeNull();
  });
});

describe('whatsAppShareText', () => {
  const base = {
    phone: '+2348031234567',
    name: 'Ada Obi',
    companyName: 'Acme Ltd',
    giftUrl: 'https://app.ebun.com.ng/reveal/abc123',
    expiresAt: '2027-03-12T10:00:00Z',
  };

  it('greets by first name and names the company', () => {
    expect(whatsAppShareText(base)).toBe(
      [
        'Hi Ada, Acme Ltd sent you a gift on SendEbun.',
        '',
        'Open it here: https://app.ebun.com.ng/reveal/abc123',
        '',
        'This link is just for you, so please don’t share it.',
        'Claim it by 12 March 2027.',
      ].join('\n'),
    );
  });

  it('uses Lagos time for the claim-by date', () => {
    // 23:30 UTC on 11 March is 00:30 on 12 March in Lagos.
    expect(
      whatsAppShareText({ ...base, expiresAt: '2027-03-11T23:30:00Z' }),
    ).toContain('Claim it by 12 March 2027.');
  });

  it('leaves out the date rather than print a wrong one', () => {
    const text = whatsAppShareText({ ...base, expiresAt: 'not a date' });
    expect(text).not.toContain('Claim it by');
    expect(text).not.toContain('Invalid');
  });

  it('still reads well with a blank name', () => {
    expect(whatsAppShareText({ ...base, name: '   ' })).toMatch(/^Hi there,/);
  });
});
