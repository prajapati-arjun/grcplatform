import { HttpCallStepHandler } from './http-call.handler';
import { StepExecutionContext } from '../types/step.types';
import * as crypto from 'crypto';

describe('HttpCallStepHandler', () => {
  function ctx(config: Record<string, unknown>): StepExecutionContext {
    return {
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      workflowId: 'wf-1',
      step: { id: 'step-http', type: 'http_call', name: 'POST', config },
      triggerPayload: { hello: 'world' },
      prismaTenantClient: {} as any,
      createdBy: null,
    };
  }

  let originalFetch: any;
  beforeEach(() => {
    originalFetch = (global as any).fetch;
  });
  afterEach(() => {
    (global as any).fetch = originalFetch;
    jest.useRealTimers();
  });

  it('issues GET and returns success on 2xx', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve('ok-body'),
    });
    (global as any).fetch = fetchMock;

    const handler = new HttpCallStepHandler();
    const result = await handler.execute(
      ctx({
        url: 'https://example.com/hook',
        method: 'GET',
      }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.com/hook');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET' });
    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect((result.output as any).status).toBe(200);
    }
  });

  it('signs POST body with HMAC-SHA-256 and includes X-Secureline-Signature', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: () => Promise.resolve('{}'),
    });
    (global as any).fetch = fetchMock;

    const body = { foo: 'bar' };
    const secret = 'shhh';
    const expectedSig =
      'sha256=' +
      crypto
        .createHmac('sha256', secret)
        .update(JSON.stringify(body))
        .digest('hex');

    const handler = new HttpCallStepHandler();
    const result = await handler.execute(
      ctx({
        url: 'https://example.com/hook',
        method: 'POST',
        body,
        signingSecretKey: secret,
        headers: { 'X-Custom': 'yes' },
      }),
    );

    expect(result.status).toBe('success');
    const opts = fetchMock.mock.calls[0][1];
    expect(opts.method).toBe('POST');
    expect(opts.headers['X-Secureline-Signature']).toBe(expectedSig);
    expect(opts.headers['X-Custom']).toBe('yes');
    expect(opts.headers['Content-Type']).toContain('application/json');
    expect(opts.body).toBe(JSON.stringify(body));
  });

  it('returns failed for non-2xx response', async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: () => Promise.resolve('boom'),
    });

    const handler = new HttpCallStepHandler();
    const result = await handler.execute(
      ctx({ url: 'https://example.com', method: 'GET' }),
    );
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toContain('500');
    }
  });

  it('returns failed when fetch rejects (network)', async () => {
    (global as any).fetch = jest
      .fn()
      .mockRejectedValue(new Error('ECONNREFUSED'));

    const handler = new HttpCallStepHandler();
    const result = await handler.execute(
      ctx({ url: 'https://example.com', method: 'GET' }),
    );
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toContain('ECONNREFUSED');
    }
  });

  it('returns failed when url is missing', async () => {
    (global as any).fetch = jest.fn();
    const handler = new HttpCallStepHandler();
    const result = await handler.execute(ctx({ method: 'GET' }));
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.error).toBe('invalid_url');
    }
  });

  describe('SSRF blocklist (assertSafeUrl)', () => {
    it('blocks localhost loopback and never calls fetch', async () => {
      const fetchMock = jest.fn();
      (global as any).fetch = fetchMock;
      const handler = new HttpCallStepHandler();
      const result = await handler.execute(
        ctx({ url: 'http://localhost:8080/probe', method: 'GET' }),
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.status).toBe('failed');
      if (result.status === 'failed') {
        expect(result.error).toBe('ssrf_blocked');
      }
    });

    it('blocks link-local IMDS endpoint (169.254.169.254)', async () => {
      const fetchMock = jest.fn();
      (global as any).fetch = fetchMock;
      const handler = new HttpCallStepHandler();
      const result = await handler.execute(
        ctx({
          url: 'http://169.254.169.254/latest/meta-data/',
          method: 'GET',
        }),
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.status).toBe('failed');
      if (result.status === 'failed') {
        expect(result.error).toBe('ssrf_blocked');
      }
    });

    it('blocks RFC-1918 private host (10.0.0.5)', async () => {
      const fetchMock = jest.fn();
      (global as any).fetch = fetchMock;
      const handler = new HttpCallStepHandler();
      const result = await handler.execute(
        ctx({ url: 'http://10.0.0.5/admin', method: 'GET' }),
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.status).toBe('failed');
      if (result.status === 'failed') {
        expect(result.error).toBe('ssrf_blocked');
      }
    });

    it('blocks non-http(s) protocols (ftp://example.com)', async () => {
      const fetchMock = jest.fn();
      (global as any).fetch = fetchMock;
      const handler = new HttpCallStepHandler();
      const result = await handler.execute(
        ctx({ url: 'ftp://example.com/file', method: 'GET' }),
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.status).toBe('failed');
      if (result.status === 'failed') {
        expect(result.error).toBe('invalid_url_protocol');
      }
    });

    it('allows public https hosts (https://example.com) through to fetch', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: () => Promise.resolve('ok'),
      });
      (global as any).fetch = fetchMock;
      const handler = new HttpCallStepHandler();
      const result = await handler.execute(
        ctx({ url: 'https://example.com/api', method: 'GET' }),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('success');
    });
  });
});
