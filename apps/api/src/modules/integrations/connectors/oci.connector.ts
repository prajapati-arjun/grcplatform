import { Injectable, Logger } from '@nestjs/common';
import { createSign } from 'crypto';
import { createHash } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { SyncResult } from './aws.connector';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface OciApiKeyCredential {
  type: 'api_key';
  tenancyOcid: string;
  userOcid: string;
  fingerprint: string;
  privateKey: string; // PEM-encoded RSA private key
  region: string;
}

interface OciSigningHeaders {
  date: string;
  host: string;
  '(request-target)': string;
  'content-length'?: string;
  'content-type'?: string;
  'x-content-sha256'?: string;
}

interface OciCompartment {
  id: string;
  name: string;
  lifecycleState: string;
  compartmentId: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class OciConnectorService {
  private readonly logger = new Logger(OciConnectorService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ────────────────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────────────────

  /**
   * Test OCI connectivity by listing root compartments.
   * Uses the Identity API: GET /20160918/compartments?compartmentId={tenancyOcid}
   */
  async testConnection(
    credential: OciApiKeyCredential,
    _config: Record<string, unknown>,
  ): Promise<{ success: boolean; tenancyId?: string; error?: string }> {
    try {
      const url = `https://identity.${credential.region}.oraclecloud.com/20160918/compartments?compartmentId=${encodeURIComponent(credential.tenancyOcid)}&limit=1`;

      const response = await this.ociRequest<OciCompartment[]>(credential, 'GET', url);

      this.logger.log(
        `OCI connection test successful. Tenancy=${credential.tenancyOcid}, region=${credential.region}`,
      );

      return { success: true, tenancyId: credential.tenancyOcid };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`OCI connection test failed: ${msg}`);
      return { success: false, error: msg };
    }
  }

  /**
   * Sync OCI Security Zone compliance violations.
   */
  async syncComplianceStatus(
    credential: OciApiKeyCredential,
    _config: Record<string, unknown>,
    integrationId: string,
    tenantId: string,
  ): Promise<SyncResult> {
    const result: SyncResult = { discovered: 0, synced: 0, failed: 0, errors: [] };

    try {
      // OCI Security Zones violations endpoint
      const url = new URL(
        `https://cloudguard.${credential.region}.oraclecloud.com/20200131/securityZones`,
      );
      url.searchParams.set('compartmentId', credential.tenancyOcid);
      url.searchParams.set('limit', '50');

      const zones = await this.ociRequest<Array<{
        id: string;
        displayName: string;
        lifecycleState: string;
        compartmentId: string;
      }>>(credential, 'GET', url.toString());

      result.discovered += Array.isArray(zones) ? zones.length : 0;

      // Store as evidence snapshot
      if (Array.isArray(zones) && zones.length > 0) {
        await (this.prisma as any).evidenceItem.create({
          data: {
            tenantId,
            integrationId,
            title: `OCI Security Zones Snapshot`,
            description: `Automated collection of ${zones.length} OCI Security Zones from tenancy ${credential.tenancyOcid}`,
            sourceType: 'AUTOMATED',
            collectedAt: new Date(),
            rawData: { zones } as unknown as Record<string, unknown>,
          },
        });

        result.synced++;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors.push(`OCI Security Zone compliance sync failed: ${msg}`);
    }

    this.logger.log(
      `[${integrationId}] OCI compliance sync complete. ` +
        `discovered=${result.discovered} synced=${result.synced} failed=${result.failed}`,
    );

    return result;
  }

  // ────────────────────────────────────────────────────────
  // Private helpers — OCI REST request signing
  // ────────────────────────────────────────────────────────

  /**
   * Signs and executes an OCI REST API request.
   * Implements the OCI HTTP Signature authentication scheme:
   * https://docs.oracle.com/en-us/iaas/Content/API/Concepts/signingrequests.htm
   */
  private async ociRequest<T>(
    credential: OciApiKeyCredential,
    method: string,
    urlString: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const parsedUrl = new URL(urlString);
    const date = new Date().toUTCString();
    const host = parsedUrl.hostname;
    const requestTarget = `${method.toLowerCase()} ${parsedUrl.pathname}${parsedUrl.search}`;

    const headersToSign: string[] = ['date', '(request-target)', 'host'];
    const signedHeaders: Record<string, string> = {
      date,
      '(request-target)': requestTarget,
      host,
    };

    let bodyString: string | undefined;
    let contentHash: string | undefined;

    if (body) {
      bodyString = JSON.stringify(body);
      contentHash = createHash('sha256').update(bodyString).digest('base64');
      const contentLength = Buffer.byteLength(bodyString, 'utf8').toString();

      headersToSign.push('content-length', 'content-type', 'x-content-sha256');
      signedHeaders['content-length'] = contentLength;
      signedHeaders['content-type'] = 'application/json';
      signedHeaders['x-content-sha256'] = contentHash;
    }

    // Build signing string
    const signingString = headersToSign
      .map((h) => `${h}: ${signedHeaders[h]}`)
      .join('\n');

    // Sign with RSA-SHA256
    const signer = createSign('RSA-SHA256');
    signer.update(signingString);
    const signature = signer.sign(credential.privateKey, 'base64');

    const authHeader =
      `Signature version="1",` +
      `keyId="${credential.tenancyOcid}/${credential.userOcid}/${credential.fingerprint}",` +
      `algorithm="rsa-sha256",` +
      `headers="${headersToSign.join(' ')}",` +
      `signature="${signature}"`;

    const fetchHeaders: Record<string, string> = {
      Authorization: authHeader,
      Date: date,
      Host: host,
    };

    if (bodyString) {
      fetchHeaders['Content-Type'] = 'application/json';
      fetchHeaders['Content-Length'] = Buffer.byteLength(bodyString, 'utf8').toString();
      fetchHeaders['x-content-sha256'] = contentHash!;
    }

    const response = await fetch(urlString, {
      method,
      headers: fetchHeaders,
      body: bodyString,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`OCI API error ${response.status}: ${errorBody}`);
    }

    const text = await response.text();
    if (!text) return undefined as unknown as T;

    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }
}
