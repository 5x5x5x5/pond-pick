import { describe, expect, it } from 'vitest';
import {
  decodeEmbedConfig,
  encodeEmbedConfig,
  resolveActionHref,
  resolveActions,
  SAMPLE_ACTION_CONFIG,
  sanitizeHref,
} from '../src/types';

describe('@pond-pick/embed helpers', () => {
  it('sanitizes URLs and blocks unsafe schemes', () => {
    expect(sanitizeHref('https://buy.stripe.com/test_123')).toBe('https://buy.stripe.com/test_123');
    expect(sanitizeHref('mailto:hello@example.org?subject=Hi')).toBe('mailto:hello@example.org?subject=Hi');
    expect(sanitizeHref('sms:+15550199')).toBe('sms:+15550199');
    expect(sanitizeHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeHref('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('builds mailto and sms deep links for message actions', () => {
    const mail = resolveActionHref({
      title: 'Email us',
      category: 'message',
      mailto: 'team@example.org',
      subject: 'Hello',
      body: 'Count me in!',
    });
    expect(mail).toContain('mailto:team@example.org?');
    expect(mail).toContain('subject=Hello');
    expect(mail).toContain('body=Count+me+in%21');

    const sms = resolveActionHref({
      title: 'Text us',
      category: 'message',
      sms: '+1 (555) 019-9999',
      body: 'On my way',
    });
    expect(sms).toBe('sms:+1(555)019-9999?&body=On%20my%20way');
  });

  it('resolves all three built-in categories with defaults', () => {
    const resolved = resolveActions(SAMPLE_ACTION_CONFIG);
    expect(resolved.length).toBe(SAMPLE_ACTION_CONFIG.actions.length);
    const signup = resolved.find((a) => a.category === 'signup')!;
    const msg = resolved.find((a) => a.category === 'message')!;
    const donate = resolved.find((a) => a.category === 'donate')!;
    expect(signup.finish).toBe('clear');
    expect(msg.finish).toBe('striped');
    expect(donate.finish).toBe('gold');
    expect(donate.href).toMatch(/^https:\/\/buy\.stripe\.com\//);
  });

  it('round-trips embed config through base64url encoding', () => {
    const encoded = encodeEmbedConfig(SAMPLE_ACTION_CONFIG);
    expect(encoded).not.toMatch(/[+/=]/);
    const decoded = decodeEmbedConfig(encoded);
    expect(decoded?.title).toBe(SAMPLE_ACTION_CONFIG.title);
    expect(decoded?.actions).toHaveLength(SAMPLE_ACTION_CONFIG.actions.length);
    expect(decodeEmbedConfig('not-valid-base64!!!')).toBeNull();
  });
});
