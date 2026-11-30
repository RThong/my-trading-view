// Telegram 推送(ROADMAP L4-2 的渠道):Bot API 一条 POST,零依赖;本机和 GitHub Actions 都能发。
// 凭证在 .env:TELEGRAM_BOT_TOKEN(@BotFather 发的)+ TELEGRAM_CHAT_ID(你和机器人的私聊 id)。
// 失败不在这里重试:每日扫描按存档里的「已推」标记,没推成的下一个触发点自动重发(L4-1 落实)。
// 命令行:
//   bun run src/server/notify/telegram.ts --chat-id   先给机器人发一句话,再跑这个查 chat_id
//   bun run src/server/notify/telegram.ts [文字]       发一条测试消息
import { fetchWithTimeout } from '../fetchers/http';

const API = 'https://api.telegram.org';
/** sendMessage 单条上限(字符);超了 Telegram 回 400 整条不发 */
export const MAX_TEXT = 4096;
const CUT_MARK = '\n…(超长已截断)';

export type TelegramConfig = { token: string; chatId: string };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type TgBody<T> = { ok?: boolean; description?: string; result?: T };

/** 从环境变量读凭证;缺任一 → undefined(调用方据此跳过推送,不算失败) */
export function telegramConfig(env: Record<string, string | undefined> = process.env): TelegramConfig | undefined {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;

  return token && chatId ? { token, chatId } : undefined;
}

/** 超长就截断并注明,不让最该报的那天整条发不出去 */
export function fitText(text: string): string {
  return text.length <= MAX_TEXT ? text : text.slice(0, MAX_TEXT - CUT_MARK.length) + CUT_MARK;
}

/**
 * 调一个 Bot API 方法。token 在 URL 路径里,网络层的错误对象会带完整 URL,
 * 调用方一 console.error 就把 token 打进日志(Actions 日志公开可见)→ 这里统一换成不含 URL 的错误
 */
async function call<T>(token: string, method: string, init: RequestInit | undefined, fetchFn: Fetch): Promise<T> {
  const res = await fetchFn(`${API}/bot${token}/${method}`, init).catch((e: unknown) => {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    throw new Error(`Telegram ${method} 网络错误: ${msg.replaceAll(token, '***')}`);
  });
  // 边缘节点出错时回 HTML(502 / 504),不是 JSON
  const body = (await res.json().catch(() => ({}))) as TgBody<T>;

  if (!res.ok || !body.ok) throw new Error(`Telegram ${method} 失败 ${res.status}: ${body.description ?? '无说明'}`);
  return body.result as T;
}

/** 发一条纯文本消息 */
export async function sendTelegram(
  cfg: TelegramConfig,
  text: string,
  fetchFn: Fetch = fetchWithTimeout,
): Promise<void> {
  await call(
    cfg.token,
    'sendMessage',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: cfg.chatId, text: fitText(text) }),
    },
    fetchFn,
  );
}

type Update = { message?: { chat: { id: number; first_name?: string; username?: string } } };

/** 最近给机器人发过消息的私聊:chat_id + 对方名字(只用来查自己的 chat_id;频道 / 群组用不上,不认) */
export async function recentChats(
  token: string,
  fetchFn: Fetch = fetchWithTimeout,
): Promise<{ id: number; name: string }[]> {
  const updates = await call<Update[]>(token, 'getUpdates', undefined, fetchFn);
  const chats = updates.flatMap((u) => (u.message ? [u.message.chat] : []));

  return [...new Map(chats.map((c) => [c.id, { id: c.id, name: c.first_name ?? c.username ?? '' }])).values()];
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('.env 里没有 TELEGRAM_BOT_TOKEN');

  if (args[0] === '--chat-id') {
    const chats = await recentChats(token);
    console.log(chats.length ? chats : '没有消息:先在 Telegram 里给机器人发一句话再跑');
  } else {
    const cfg = telegramConfig();
    if (!cfg) throw new Error('.env 里没有 TELEGRAM_CHAT_ID:先跑 --chat-id 查');

    // 不加引号的多个词也整句发;空的就发默认文字(Telegram 拒收空消息)
    await sendTelegram(cfg, args.join(' ') || '✅ my-trading-view 推送测试');
    console.log('已发送');
  }
}
