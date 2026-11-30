import { describe, expect, test } from 'bun:test';
import { fitText, MAX_TEXT, recentChats, sendTelegram, telegramConfig } from './telegram';

const cfg = { token: 'T', chatId: '42' };

describe('telegram', () => {
  test('缺任一凭证就不推送', () => {
    expect(telegramConfig({ TELEGRAM_BOT_TOKEN: 'T' })).toBeUndefined();
    expect(telegramConfig({ TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_ID: '42' })).toEqual(cfg);
  });

  test('发到对的地址、带 chat_id 和正文', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    await sendTelegram(cfg, '你好', async (url, init) => {
      calls.push([url, init]);
      return Response.json({ ok: true });
    });

    expect(calls[0][0]).toBe('https://api.telegram.org/botT/sendMessage');
    expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ chat_id: '42', text: '你好' });
  });

  test('Telegram 回 ok: false 时抛出它的说明', async () => {
    const fail = async () => Response.json({ ok: false, description: 'Bad Request: chat not found' }, { status: 400 });

    await expect(sendTelegram(cfg, 'x', fail)).rejects.toThrow(/chat not found/);
  });

  test('超长消息截断到上限并注明', () => {
    const cut = fitText('字'.repeat(MAX_TEXT + 10));

    expect(cut.length).toBe(MAX_TEXT);
    expect(cut.endsWith('(超长已截断)')).toBe(true);
    expect(fitText('短')).toBe('短');
  });

  test('网络错误不带出 token', async () => {
    const boom = async (url: string) => {
      throw new TypeError(`Unable to connect: ${url}`);
    };
    const err = await sendTelegram({ token: 'SECRET123', chatId: '42' }, 'x', boom).catch((e: Error) => e);

    expect(String(err)).toContain('网络错误');
    expect(String(err)).not.toContain('SECRET123');
  });

  test('回 HTML 错误页时报 HTTP 状态,不是 SyntaxError', async () => {
    const html = async () => new Response('<html>502</html>', { status: 502 });

    await expect(recentChats('T', html)).rejects.toThrow(/getUpdates 失败 502/);
  });

  test('getUpdates 按会话去重', async () => {
    const msg = (id: number, first_name: string) => ({ message: { chat: { id, first_name } } });
    const chats = await recentChats('T', async () =>
      Response.json({ ok: true, result: [msg(1, 'A'), msg(1, 'A'), msg(2, 'B'), {}] }),
    );

    expect(chats).toEqual([
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
    ]);
  });
});
