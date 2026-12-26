import type { RepoReport } from './contracts.ts';

// 仅对分享副本做尽力遮盖。保留私有报告和本机快照以供逐字比对。
// 普通字符串、业务标识与特殊格式凭据不能可靠辨认。不能替代分享前审查。
export function maskText(text: string): string {
  return text
    .replace(/(\b(?:[a-z\d]+_)*(?:api[_-]?key|access[_-]?token|token|auth[_-]?token|secret|password|passwd|authorization)\b["']?\s*[:=]\s*)(["'])([^"'\r\n]+)\2/gi, '$1$2[redacted]$2')
    .replace(/(\b(?:[A-Z\d]+_)*(?:API_KEY|ACCESS_TOKEN|TOKEN|SECRET|PASSWORD)\s*=\s*)[a-zA-Z0-9_+./=-]{6,}/g, '$1[redacted]')
    .replace(/\b(Bearer|Basic)\s+[-.a-zA-Z0-9+/=_]{8,}/gi, '$1 [redacted]')
    .replace(/\b(?:sk-[\w-]{15,}|gh[pousr]_[\w]{18,}|github_pat_[\w]{18,})\b/g, '[redacted]')
    .replace(/(https?:\/\/)[^/\s"'@]+:[^/\s"'@]+@/gi, '$1[redacted]@')
    .replace(/(^|[\s("'=])\/(?:Users|home)\/[^/\s"']+\//g, '$1~/');
}

export function shareable(report: RepoReport): RepoReport {
  return JSON.parse(JSON.stringify({ ...report, repo: { ...report.repo, path: undefined } },
    (_key, value) => typeof value === 'string' ? maskText(value) : value)) as RepoReport;
}
