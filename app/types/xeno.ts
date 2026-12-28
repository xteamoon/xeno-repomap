import type { AiAppLike, AiRuntime, JsonSchema } from '@xteamoon/xeno';
import type { Middleware } from 'koa';

// 1.0.1 的公开声明覆盖 AI。这里仅描述 RepoMap 在 Koa 装载后使用的字段。
export interface XenoApp extends AiAppLike {
  ai: AiRuntime;
  controller: Record<string, unknown>;
  middleware: Middleware[];
}

export interface XenoOptions {
  name: string;
  homePage: string;
}

type RouteSchema = Partial<Record<'headers' | 'query' | 'body', JsonSchema>>;
export type RouterSchemaMap = Record<string, Record<string, RouteSchema>>;
