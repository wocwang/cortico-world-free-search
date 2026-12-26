import { ProxyAgent, fetch as undiciFetch } from 'undici';
import type { EngineFamily } from '../config.ts';
import { EngineFailure } from './types.ts';

const proxyAgents = new Map<string, ProxyAgent>();

function agentFor(proxyUrl: string): ProxyAgent {
  let agent = proxyAgents.get(proxyUrl);
  if (!agent) {
    agent = new ProxyAgent(proxyUrl);
    proxyAgents.set(proxyUrl, agent);
  }
  return agent;
}

const STATUS_LABEL: Record<number, string> = {
  400: '请求被拒绝',
  401: '鉴权失败',
  402: '额度用尽',
  403: '被拒绝',
  404: '端点不存在',
  429: '限流',
};

function statusClass(status: number, family: EngineFamily): 'quota' | 'auth' | 'bot-wall' | 'transient' {
  if (status === 402 || status === 429) {
    return family === 'structured' || family === 'instance' ? 'quota' : 'bot-wall';
  }
  if (status === 401) return 'auth';
  if (status === 403) return family === 'structured' || family === 'instance' ? 'auth' : 'bot-wall';
  return 'transient';
}

function mergeSignals(timeoutMs: number, outer?: AbortSignal): { signal: AbortSignal; dispose: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('timeout'));
  }, timeoutMs);
  const onAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
    timedOut: () => timedOut,
  };
}

async function request(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outer: AbortSignal | undefined,
  family: EngineFamily,
  proxyUrl?: string,
): Promise<Response> {
  const merged = mergeSignals(timeoutMs, outer);
  let response: Response;
  try {
    response = proxyUrl
      ? await undiciFetch(url, {
          ...init,
          signal: merged.signal,
          dispatcher: agentFor(proxyUrl),
        } as unknown as Parameters<typeof undiciFetch>[1]) as unknown as Response
      : await fetch(url, { ...init, signal: merged.signal });
  } catch (error) {
    if (outer?.aborted) throw error;
    const message = merged.timedOut() ? `超时（${timeoutMs}ms）` : `连接失败：${error instanceof Error ? error.message : String(error)}`;
    throw new EngineFailure(message, 'transient');
  } finally {
    merged.dispose();
  }
  if (!response.ok) {
    const label = STATUS_LABEL[response.status] ?? `HTTP ${response.status}`;
    throw new EngineFailure(`${label}（HTTP ${response.status}）`, statusClass(response.status, family));
  }
  return response;
}

export async function requestText(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  family: EngineFamily,
  proxyUrl?: string,
): Promise<string> {
  const response = await request(url, init, timeoutMs, signal, family, proxyUrl);
  return response.text();
}

export async function requestJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  family: EngineFamily,
  proxyUrl?: string,
): Promise<unknown> {
  const response = await request(url, init, timeoutMs, signal, family, proxyUrl);
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new EngineFailure('响应不是 JSON', 'parse');
  }
}

export function browserHeaders(language: 'zh' | 'en'): Record<string, string> {
  return {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'accept-language': language === 'zh' ? 'zh-CN,zh;q=0.9,en;q=0.8' : 'en-US,en;q=0.9',
    'cache-control': 'no-cache',
  };
}
