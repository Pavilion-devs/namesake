import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { CFG, ROOT } from "./config.js";
import { isoNow, sha256, sleep } from "./util.js";

export class BudgetExceeded extends Error {
  constructor(public used: number, public limit: number) {
    super(`credit budget exceeded: ${used}/${limit}`);
  }
}

export class ApiError extends Error {
  constructor(public status: number, public path: string, public body: string) {
    super(`HTTP ${status} ${path}: ${body.slice(0, 200)}`);
  }
}

type Params = Record<string, string | number | boolean | undefined>;

export interface ClientOptions {
  key?: string;
  budget?: number;
  /** Save every response to this dir (keyed by request). */
  recordDir?: string;
  /** Serve responses from this dir; never touch the network. */
  replayDir?: string;
  logFile?: string;
  rpm?: number;
  concurrency?: number;
}

/**
 * CoinGecko Pro API client.
 * - global request spacing (rpm) + max concurrency
 * - retry with exponential backoff on 429/5xx/network errors
 * - call log without headers (the key is never written anywhere)
 * - credit counter with a hard budget
 * - record/replay for tests and keyless demos
 */
export class CoinGecko {
  credits = 0;
  private nextSlot = 0;
  private active = 0;
  private waiters: (() => void)[] = [];
  private readonly key?: string;
  private readonly budget: number;
  private readonly spacing: number;
  private readonly concurrency: number;
  private readonly logFile: string;

  constructor(private opts: ClientOptions = {}) {
    this.key = opts.key ?? process.env.COINGECKO_API_KEY;
    this.budget = opts.budget ?? Infinity;
    this.spacing = 60_000 / (opts.rpm ?? CFG.api.rpm);
    this.concurrency = opts.concurrency ?? CFG.api.concurrency;
    this.logFile = opts.logFile ?? join(ROOT, "logs", `calls-${isoNow().slice(0, 10)}.log`);
    if (!this.key && !opts.replayDir) throw new Error("COINGECKO_API_KEY is not set (or pass replayDir)");
    if (!opts.replayDir || opts.logFile) mkdirSync(resolve(this.logFile, ".."), { recursive: true });
  }

  static requestId(path: string, params: Params = {}): string {
    const qs = Object.keys(params).sort().filter((k) => params[k] !== undefined).map((k) => `${k}=${params[k]}`).join("&");
    return sha256(`${path}?${qs}`).slice(0, 24);
  }

  private async acquire(): Promise<void> {
    while (this.active >= this.concurrency) await new Promise<void>((r) => this.waiters.push(r));
    this.active++;
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.spacing;
    if (slot > now) await sleep(slot - now);
  }

  private release(): void {
    this.active--;
    this.waiters.shift()?.();
  }

  async get<T = any>(path: string, params: Params = {}): Promise<T> {
    const id = CoinGecko.requestId(path, params);
    if (this.opts.replayDir) {
      const f = join(this.opts.replayDir, `${id}.json`);
      if (!existsSync(f)) throw new ApiError(404, path, `no recorded response (${id})`);
      return JSON.parse(readFileSync(f, "utf8")).body as T;
    }
    if (this.credits >= this.budget) throw new BudgetExceeded(this.credits, this.budget);

    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]),
    ).toString();
    const url = `${CFG.api.base}${path}${qs ? `?${qs}` : ""}`;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= CFG.api.maxRetries; attempt++) {
      if (this.credits >= this.budget) throw new BudgetExceeded(this.credits, this.budget);
      await this.acquire();
      let status = 0;
      let text = "";
      const t0 = Date.now();
      try {
        const res = await fetch(url, {
          headers: { "x-cg-pro-api-key": this.key!, accept: "application/json" },
          signal: AbortSignal.timeout(45_000),
        });
        status = res.status;
        text = await res.text();
      } catch (e) {
        lastErr = e;
      } finally {
        this.release();
      }
      this.credits++; // every request counts, including errors
      appendFileSync(this.logFile, `${isoNow()}\t${status}\t${Date.now() - t0}ms\t${path}${qs ? `?${qs}` : ""}\n`);
      if (status === 200) {
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch (e) {
          lastErr = new ApiError(status, path, `invalid JSON: ${(e as Error).message}`);
          await sleep(Math.min(30_000, 1000 * 2 ** attempt));
          continue;
        }
        if (this.opts.recordDir) {
          mkdirSync(this.opts.recordDir, { recursive: true });
          writeFileSync(join(this.opts.recordDir, `${id}.json`), JSON.stringify({ path, params, body }));
        }
        return body as T;
      }
      if (status === 429 || status >= 500 || status === 0) {
        lastErr = new ApiError(status, path, text);
        await sleep(Math.min(30_000, 1000 * 2 ** attempt));
        continue;
      }
      throw new ApiError(status, path, text);
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }
}
