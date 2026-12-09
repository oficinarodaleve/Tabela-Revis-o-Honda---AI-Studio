import dns from 'node:dns/promises';
import net from 'node:net';
import type { DomainDnsStatus, DomainType } from '../types.ts';
import {
  extractHostnameFromDomainInput,
  isValidPublicDomainHostname,
  normalizeCustomDomainUrl,
} from '../utils/seoSchema.ts';

export interface DomainVerificationResult {
  ok: true;
  status: DomainDnsStatus;
  statusLabel: string;
  detail: string;
  normalizedUrl: string;
  hostname: string;
  domainType: DomainType;
  dnsRecords: {
    a: string[];
    cname: string[];
  };
  httpStatus: number | null;
  checkedAt: string;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = String(ip || '').trim().toLowerCase();
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const octets = clean.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(clean)) {
    const bare = clean.split('%')[0];
    if (bare === '::1' || bare === '::') return true;
    if (bare.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(bare.slice(7));
    }
    if (bare.startsWith('fc') || bare.startsWith('fd')) return true;
    if (
      bare.startsWith('fe8') ||
      bare.startsWith('fe9') ||
      bare.startsWith('fea') ||
      bare.startsWith('feb')
    ) {
      return true;
    }
    if (bare.startsWith('ff')) return true;
    return false;
  }

  return true;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallbackValue: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallbackValue), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallbackValue);
      });
  });
}

export async function verifyDomainConnection(
  rawDomain?: string,
  domainType: DomainType = 'subdomain'
): Promise<DomainVerificationResult> {
  const checkedAt = new Date().toISOString();
  const trimmed = String(rawDomain || '').trim();
  const hostname = extractHostnameFromDomainInput(trimmed);
  const normalizedUrl = normalizeCustomDomainUrl(trimmed);

  if (!trimmed || !hostname || !normalizedUrl || !isValidPublicDomainHostname(hostname)) {
    return {
      ok: true,
      status: 'not_configured',
      statusLabel: 'Não configurado',
      detail: trimmed
        ? 'Informe um domínio público válido (ex.: https://revisao.rodalevehonda.com.br).'
        : 'Nenhum domínio personalizado cadastrado ainda.',
      normalizedUrl: '',
      hostname: '',
      domainType,
      dnsRecords: { a: [], cname: [] },
      httpStatus: null,
      checkedAt,
    };
  }

  const [aRecords, cnameRecords, lookupRows] = await Promise.all([
    withTimeout(dns.resolve4(hostname).catch(() => [] as string[]), 4000, [] as string[]),
    withTimeout(dns.resolveCname(hostname).catch(() => [] as string[]), 4000, [] as string[]),
    withTimeout(
      dns.lookup(hostname, { all: true }).catch(() => [] as Array<{ address: string; family: number }>),
      4000,
      [] as Array<{ address: string; family: number }>
    ),
  ]);

  const allResolvedIps = Array.from(
    new Set([...aRecords, ...lookupRows.map((row) => row.address)].filter(Boolean))
  );

  if (allResolvedIps.some((ip) => isPrivateOrReservedIp(ip))) {
    return {
      ok: true,
      status: 'not_configured',
      statusLabel: 'Não configurado',
      detail:
        'O domínio informado resolve para um IP privado ou reservado e foi bloqueado por segurança.',
      normalizedUrl,
      hostname,
      domainType,
      dnsRecords: { a: [], cname: cnameRecords },
      httpStatus: null,
      checkedAt,
    };
  }

  if (aRecords.length === 0 && cnameRecords.length === 0 && lookupRows.length === 0) {
    return {
      ok: true,
      status: 'propagating',
      statusLabel: 'Aguardando propagação DNS',
      detail:
        'Nenhum registro A ou CNAME público foi encontrado ainda para este endereço. Confira o apontamento no seu provedor de DNS.',
      normalizedUrl,
      hostname,
      domainType,
      dnsRecords: { a: [], cname: [] },
      httpStatus: null,
      checkedAt,
    };
  }

  let httpStatus: number | null = null;
  try {
    let response = await fetch(normalizedUrl, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
    });
    if (response.status === 405) {
      response = await fetch(normalizedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });
    }
    httpStatus = response.status;
    if (response.status < 500) {
      return {
        ok: true,
        status: 'connected',
        statusLabel: 'Online / Conectado',
        detail: `DNS resolvido e HTTPS respondendo normalmente (HTTP ${response.status}).`,
        normalizedUrl,
        hostname,
        domainType,
        dnsRecords: { a: allResolvedIps, cname: cnameRecords },
        httpStatus,
        checkedAt,
      };
    }

    return {
      ok: true,
      status: 'propagating',
      statusLabel: 'Aguardando propagação DNS',
      detail: `DNS encontrado, mas o servidor respondeu com HTTP ${response.status}. Verifique a publicação e o certificado SSL.`,
      normalizedUrl,
      hostname,
      domainType,
      dnsRecords: { a: allResolvedIps, cname: cnameRecords },
      httpStatus,
      checkedAt,
    };
  } catch {
    const dnsSummary =
      cnameRecords.length > 0
        ? `CNAME → ${cnameRecords[0]}`
        : allResolvedIps.length > 0
          ? `IP ${allResolvedIps[0]}`
          : 'DNS detectado';

    return {
      ok: true,
      status: 'propagating',
      statusLabel: 'Aguardando propagação DNS',
      detail: `Registro DNS localizado (${dnsSummary}), porém o acesso HTTPS/SSL ainda está em propagação ou não respondeu.`,
      normalizedUrl,
      hostname,
      domainType,
      dnsRecords: { a: allResolvedIps, cname: cnameRecords },
      httpStatus,
      checkedAt,
    };
  }
}
