// Balance & turn-cost pill for the composer statistics strip.
//
// One extra `conversation.composer.dock` entry beside the shipped `activity`
// and `usage` pills, dressed in the same skin: a compact tertiary-gray pill
// that gains the standard hover background and opens a click-anchored dialog
// portaled to the document body, exactly like the shipped statistics pills.
//
// It shows the account's remaining credit (recharge plus granted balance, read
// through the owner-only `account.getBalance` Remote) and the estimated spend
// of the current turn. The dialog lists the recharge/granted split, the read
// time, the turn and conversation estimates, the model and billing tier, and how
// the amount is estimated. Token counts stay in the neighbouring `usage` pill —
// this entry is money only, so the two never duplicate each other.
//
// The compact/detailed preference is DSH's own performance & usage setting:
// Compact renders one static balance reading (no hover, no dialog), Detailed
// adds the turn estimate and the click dialog, and the estimate basis sits in a
// secondary tooltip behind the dialog's info trigger rather than on the panel.
//
// Cost is a local estimate, never an invoice: token buckets come from the
// session projections and the provider usage the Chat nodes already carry, and
// the rates are DeepSeek's published list prices. Search/fetch calls and file
// parsing are billed per call by the platform and are not part of this figure.
//
// Compatibility: this module targets the DSH 0.4 client contracts while keeping
// the legacy Chat snapshot reader as a fallback for older releases. The account
// Remote, the remote-access service, the standard slot hooks, the locale
// dictionary form and the react-dom portal are all optional at runtime; a
// release that omits them still gets the pill with the readings it can support
// (see README).
window.__ModuleLoader__.load({
  id: 'dsh-balance-cost',
  factory(require) {
    const React = require('react');
    // react-dom is a shell seed on every DSH release that ships a Web GUI; keep
    // the entry alive if a build omits it by falling back to a plain reading.
    let createPortal = null;
    try {
      const reactDom = require('react-dom');
      if (reactDom !== null && typeof reactDom === 'object' && typeof reactDom.createPortal === 'function') {
        createPortal = reactDom.createPortal;
      }
    } catch {
      createPortal = null;
    }
    const reactUseId = typeof React.useId === 'function' ? React.useId : null;
    let instanceSeed = 0;
    const h = React.createElement;

    const NS = 'balance.cost';
    /** Balance poll while the page is open; a settled turn also triggers a read. */
    const REFRESH_MS = 120000;
    /** How long to wait for the account Remote before reporting it unsupported. */
    const SUPPORT_PROBE_MS = 8000;
    /** Host settings entry that owns the Performance & usage preference. */
    const CHAT_SETTINGS_ENTRY = 'ui-chat';
    /** Match the shipped pills' default when the preference is not readable. */
    const DEFAULT_PERFORMANCE_MODE = 'detailed';
    const MILLION = 1000000;

    // DeepSeek list prices per 1M tokens: [cache-hit input, cache-miss input, output].
    // Peak is Beijing time Mon-Fri 09:00-12:00 and 14:00-18:00; off-peak is half.
    // Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing
    const PRICES = {
      CNY: {
        'deepseek-flash': { peak: [0.04, 2, 8], offPeak: [0.02, 1, 4] },
        'deepseek-v4-pro': { peak: [0.3, 9, 27], offPeak: [0.15, 4.5, 13.5] },
      },
      USD: {
        'deepseek-flash': { peak: [0.006, 0.3, 1.2], offPeak: [0.003, 0.15, 0.6] },
        'deepseek-v4-pro': { peak: [0.044, 1.32, 3.96], offPeak: [0.022, 0.66, 1.98] },
      },
    };

    const MODEL_NAMES = {
      'deepseek-flash': 'DeepSeek-V4.1-Flash',
      'deepseek-v4-pro': 'DeepSeek-V4-Pro',
    };

    // Same skin as the shipped composer statistics pills and their shared
    // stat dialog, namespaced so it cannot collide with host classes.
    const CSS = {
      anchor: 'balanceCost_anchor',
      pill: 'balanceCost_pill',
      label: 'balanceCost_label',
      sep: 'balanceCost_sep',
      panel: 'balanceCost_panel',
      title: 'balanceCost_title',
      titleRule: 'balanceCost_titleRule',
      titleValue: 'balanceCost_titleValue',
      titleLabel: 'balanceCost_titleLabel',
      details: 'balanceCost_details',
      info: 'balanceCost_info',
      tip: 'balanceCost_tip',
    };
    // Every theme token carries a neutral fallback so a renamed or absent design
    // token degrades the look instead of rendering an unstyled or invisible entry.
    const CSS_TEXT = `
.balanceCost_anchor{display:inline-flex;min-width:0;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px))}
.balanceCost_pill{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;max-width:100%;padding:1px 8px;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,inherit));font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap}
.balanceCost_pill svg{width:14px;height:14px;flex:none}
button.balanceCost_pill{cursor:pointer}
button.balanceCost_pill[aria-expanded='true']{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,rgba(127,127,127,.16)));color:var(--dsw-alias-label-secondary,inherit)}
@media (hover:hover){button.balanceCost_pill:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2,rgba(127,127,127,.16)));color:var(--dsw-alias-label-secondary,inherit)}}
.balanceCost_label{min-width:0;overflow:hidden;text-overflow:ellipsis}
.balanceCost_sep{color:var(--dsw-alias-separator-primary,currentColor);margin:0 6px}
.balanceCost_panel{position:fixed;z-index:1100;box-sizing:border-box;width:min(300px,calc(100vw - 24px));max-width:min(300px,calc(100vw - 24px));padding:16px;border:0;border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1,#fff)));backdrop-filter:var(--dsw-menu-backdrop-filter,none);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(127,127,127,.3));box-shadow:var(--dsw-elevation-prominent,0 10px 30px rgba(0,0,0,.18));font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,inherit);cursor:default;max-height:calc(100dvh - 12px - max(12px,var(--dsh-frame-overlay-top,12px)));overflow-x:hidden;overflow-y:auto;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,var(--dsw-alias-border-l2,rgba(127,127,127,.3)));--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,var(--dsw-alias-border-l2,rgba(127,127,127,.3)));position-area:none;top:max(12px,var(--dsh-frame-overlay-top,12px));bottom:max(12px,calc(anchor(top) + 8px));left:max(12px,anchor(left));right:12px;position-try-fallbacks:--dsh-balance-cost-window,--dsh-balance-cost-opposite,--dsh-balance-cost-wide-opposite,--dsh-balance-cost-tall,--dsh-balance-cost-viewport;align-self:end;justify-self:start;height:fit-content;min-height:0;margin:0}
.balanceCost_title{display:flex;justify-content:space-between;gap:16px;margin-bottom:8px;color:var(--dsw-alias-label-primary,inherit);font-weight:500}
.balanceCost_titleRule{margin-bottom:10px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}
.balanceCost_titleValue{font-variant-numeric:tabular-nums}
.balanceCost_titleLabel{display:inline-flex;align-items:center;gap:6px;min-width:0}
.balanceCost_titleLabel svg{width:14px;height:14px;flex:none}
.balanceCost_details{display:grid;grid-template-columns:minmax(76px,auto) minmax(0,1fr);gap:6px 16px;margin:0;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,inherit))}
.balanceCost_details dt,.balanceCost_details dd{min-width:0;margin:0}
.balanceCost_details dd{color:var(--dsw-alias-label-secondary,inherit);font-variant-numeric:tabular-nums;text-align:right}
.balanceCost_info{display:inline-flex;align-items:center;justify-content:center;flex:none;padding:0;margin:0;border:none;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary,inherit));cursor:pointer;line-height:0}
.balanceCost_info svg{width:14px;height:14px;display:block}
.balanceCost_info:hover,.balanceCost_info[aria-expanded='true']{color:var(--dsw-alias-label-secondary,inherit)}
.balanceCost_info:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,currentColor);outline-offset:2px}
.balanceCost_tip{position:fixed;z-index:1101;box-sizing:border-box;width:max-content;max-width:min(260px,calc(100vw - 24px));padding:8px 10px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-tooltip-bg,var(--dsw-alias-bg-overlay,#2b2b2b));color:var(--dsw-alias-tooltip-label,var(--dsw-alias-label-primary,#fff));font-size:12px;line-height:18px;white-space:pre-line;overflow-wrap:break-word;pointer-events:none;box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.2))}
@position-try --dsh-balance-cost-window{position-area:none;top:max(12px,var(--dsh-frame-overlay-top,12px));bottom:max(12px,calc(anchor(top) + 8px));left:12px;right:12px;margin:0;align-self:safe end;justify-self:safe end}
@position-try --dsh-balance-cost-opposite{top:max(12px,calc(anchor(bottom) + 8px));bottom:12px;align-self:start}
@position-try --dsh-balance-cost-wide-opposite{top:max(12px,calc(anchor(bottom) + 8px));bottom:12px;left:12px;right:12px;align-self:start;justify-self:safe end}
@position-try --dsh-balance-cost-tall{position-area:none;top:max(12px,var(--dsh-frame-overlay-top,12px));bottom:12px;left:max(12px,anchor(left));right:12px;margin:0;align-self:safe start;justify-self:start}
@position-try --dsh-balance-cost-viewport{position-area:none;inset:max(12px,var(--dsh-frame-overlay-top,12px)) 12px 12px;margin:0;align-self:safe start;justify-self:safe end}
`;

    const STRINGS = {
      en: {
        balanceLabel: 'Balance',
        turnLabel: 'Turn',
        unknown: '—',
        'dialog.title': 'Balance and cost',
        'note.label': 'How this is estimated',
        'note.text': 'Balance is read from the DeepSeek account API. Cost is a token estimate at DeepSeek list prices; the conversation total uses the current model and time window; per-call charges such as web search or file parsing are excluded; an in-progress turn counts only settled requests.',
        'row.balance': 'Balance',
        'row.recharge': 'Recharge',
        'row.granted': 'Granted',
        'row.updated': 'Updated',
        'row.turn': 'This turn',
        'row.session': 'Conversation',
        'row.billing': 'Billing',
        'state.ownerOnly': 'visible only to the account owner',
        'state.signedOut': 'signed out of the DeepSeek account',
        'state.failed': 'unavailable right now',
        'state.unsupported': 'balance reading is not available in this DSH version',
        'state.loading': 'loading…',
        'state.stale': 'refresh failed, last reading kept',
        'state.running': 'in progress',
        'state.pending': 'in progress — no settled request yet',
        'tier.peak': 'peak',
        'tier.offPeak': 'off-peak',
      },
      zh: {
        balanceLabel: '余额',
        turnLabel: '本轮',
        unknown: '—',
        'dialog.title': '余额与花费',
        'note.label': '估算说明',
        'note.text': '余额来自 DeepSeek 账户接口；花费按官方单价估算的 Token 费用，会话累计按当前模型与当前时段计算，不含联网搜索、文件解析等按次计费；进行中的轮次只统计已结算的请求，仅供参考。',
        'row.balance': '账户余额',
        'row.recharge': '充值余额',
        'row.granted': '赠送余额',
        'row.updated': '余额更新',
        'row.turn': '本轮花费',
        'row.session': '本次会话累计',
        'row.billing': '本轮计费',
        'state.ownerOnly': '仅账户所有者可见',
        'state.signedOut': '未登录 DeepSeek 账户',
        'state.failed': '暂时无法获取',
        'state.unsupported': '当前 DSH 版本不支持读取余额',
        'state.loading': '读取中…',
        'state.stale': '刷新失败，显示上次结果',
        'state.running': '进行中',
        'state.pending': '进行中，暂无已结算请求',
        'tier.peak': '高峰',
        'tier.offPeak': '空闲',
      },
    };

    const BEIJING_CLOCK = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      hourCycle: 'h23',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    /** @param {unknown} value @returns {number | null} a finite non-negative count. */
    function count(value) {
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    }

    /** @param {number} value @param {number} digits @returns {string} grouped decimal text. */
    function fixed(value, digits) {
      return value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    }

    /** @param {'CNY' | 'USD' | string} currency @returns {string} currency glyph. */
    function currencySymbol(currency) {
      return currency === 'USD' ? '$' : '¥';
    }

    /**
     * Format a credit amount, truncating positive amounts to cents like the
     * shipped account page does (a sub-cent positive balance reads `<¥0.01`).
     * @param {number} value - amount in the wallet currency.
     * @param {'CNY' | 'USD' | string} currency - wallet currency.
     * @returns {string} display text.
     */
    function formatBalance(value, currency) {
      const symbol = currencySymbol(currency);
      if (!Number.isFinite(value)) return `${symbol}?`;
      if (value === 0) return `${symbol}0.00`;
      if (value < 0) return `-${symbol}${fixed(Math.max(0.01, Math.abs(value)), 2)}`;
      if (value < 0.01) return `<${symbol}0.01`;
      const truncated = Math.floor((value + Number.EPSILON) * 100) / 100;
      return `${symbol}${fixed(truncated, 2)}`;
    }

    /** @param {string} text - decimal text. @param {number} minDecimals - decimals never trimmed. @returns {string} trimmed text. */
    function trimZeros(text, minDecimals) {
      const [whole, fraction = ''] = text.split('.');
      let trimmed = fraction;
      while (trimmed.length > minDecimals && trimmed.endsWith('0')) trimmed = trimmed.slice(0, -1);
      return `${whole}.${trimmed}`;
    }

    /**
     * Format an estimated cost with the precision it deserves.
     * @param {number} amount - amount in the wallet currency.
     * @param {'CNY' | 'USD' | string} currency - wallet currency.
     * @returns {string} display text without the estimate marker.
     */
    function formatCost(amount, currency) {
      const symbol = currencySymbol(currency);
      if (!Number.isFinite(amount) || amount <= 0) return `${symbol}0`;
      if (amount >= 1) return `${symbol}${trimZeros(amount.toFixed(2), 2)}`;
      if (amount >= 0.01) return `${symbol}${trimZeros(amount.toFixed(3), 2)}`;
      if (amount >= 0.001) return `${symbol}${trimZeros(amount.toFixed(4), 2)}`;
      if (amount >= 0.0001) return `${symbol}${trimZeros(amount.toFixed(5), 2)}`;
      return `<${symbol}0.0001`;
    }

    /**
     * One estimated money reading, marked as an approximation.
     * @param {number} amount - amount in the wallet currency.
     * @param {'CNY' | 'USD' | string} currency - wallet currency.
     * @returns {string} `≈`-marked display text.
     */
    function estimateText(amount, currency) {
      if (!Number.isFinite(amount) || amount <= 0) return `${currencySymbol(currency)}0`;
      if (amount < 0.0001) return `<${currencySymbol(currency)}0.0001`;
      return `≈${formatCost(amount, currency)}`;
    }

    /** @param {number} timeMs - local epoch ms. @returns {string} HH:MM. */
    function formatClock(timeMs) {
      const date = new Date(timeMs);
      const hour = String(date.getHours()).padStart(2, '0');
      const minute = String(date.getMinutes()).padStart(2, '0');
      return `${hour}:${minute}`;
    }

    /**
     * Whether one instant falls in DeepSeek's peak billing window.
     * Chinese statutory holidays are not distinguished; a holiday inside the
     * window is priced as peak, which can only overestimate the cost.
     * @param {number} timeMs - instant to classify.
     * @returns {boolean} true for the peak rate.
     */
    function peakAt(timeMs) {
      let weekday = '';
      let hour = 0;
      let minute = 0;
      try {
        for (const part of BEIJING_CLOCK.formatToParts(new Date(timeMs))) {
          if (part.type === 'weekday') weekday = part.value;
          else if (part.type === 'hour') hour = Number(part.value);
          else if (part.type === 'minute') minute = Number(part.value);
        }
      } catch {
        return true;
      }
      if (weekday === 'Sat' || weekday === 'Sun') return false;
      const minutes = hour * 60 + minute;
      return (minutes >= 540 && minutes < 720) || (minutes >= 840 && minutes < 1080);
    }

    /**
     * Normalize a model id onto the two priced DeepSeek families.
     * @param {unknown} modelId - provider model id.
     * @returns {'deepseek-flash' | 'deepseek-v4-pro' | null} priced family.
     */
    function modelFamily(modelId) {
      if (typeof modelId !== 'string' || modelId === '') return null;
      const id = modelId.toLowerCase();
      if (id.includes('v4-pro')) return 'deepseek-v4-pro';
      if (id.includes('flash') || id.includes('chat') || id.includes('reasoner') || id.includes('v3')) {
        return 'deepseek-flash';
      }
      return null;
    }

    /**
     * Resolve the rate card for one route. Only a DeepSeek route is priced; an
     * unknown DeepSeek model falls back to the standard model's card.
     * @param {string | null} modelId - selected model id.
     * @param {string | null} provider - selected provider id.
     * @param {'CNY' | 'USD' | string} currency - wallet currency.
     * @returns {{ peak: number[], offPeak: number[] } | null} rate card.
     */
    function rateCard(modelId, provider, currency) {
      const table = PRICES[currency];
      if (table === undefined) return null;
      if (provider !== null && provider !== '' && !/deepseek/i.test(String(provider))) return null;
      const family = modelFamily(modelId);
      return family !== null ? table[family] : table['deepseek-flash'];
    }

    /**
     * Read one provider usage record into billing buckets.
     * @param {unknown} usage - provider-reported usage.
     * @returns {{ input: number, cacheRead: number, cacheWrite: number, output: number } | null} buckets.
     */
    function usageBuckets(usage) {
      if (typeof usage !== 'object' || usage === null) return null;
      const input = count(usage.inputTokens);
      const output = count(usage.outputTokens);
      if (input === null || output === null) return null;
      return {
        input,
        output,
        cacheRead: count(usage.cacheReadTokens) ?? 0,
        cacheWrite: count(usage.cacheWriteTokens) ?? 0,
      };
    }

    /**
     * Sum one loaded window's assistant usage for a single turn.
     * @param {readonly unknown[] | undefined} nodes - legacy conversation nodes.
     * @param {number | null} turn - turn to sum.
     * @returns {{ input: number, cacheRead: number, cacheWrite: number, output: number, lastTime: number } | null} buckets.
     */
    function turnBuckets(nodes, turn) {
      if (!Array.isArray(nodes) || turn === null) return null;
      let total = null;
      for (const node of nodes) {
        if (typeof node !== 'object' || node === null) continue;
        if (node.kind !== 'assistant' || node.turn !== turn) continue;
        const buckets = usageBuckets(node.usage);
        if (buckets === null) continue;
        total ??= { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, lastTime: 0 };
        total.input += buckets.input;
        total.cacheRead += buckets.cacheRead;
        total.cacheWrite += buckets.cacheWrite;
        total.output += buckets.output;
        if (typeof node.time === 'number') total.lastTime = Math.max(total.lastTime, node.time);
      }
      return total;
    }

    /**
     * Normalize the exact per-Turn token accounting carried by `turn-tail`.
     * @param {unknown} usage - `turn-tail` tokenUsage value.
     * @returns {{ input: number, cacheRead: number, cacheWrite: number, output: number } | null} buckets.
     */
    function turnUsageBuckets(usage) {
      if (typeof usage !== 'object' || usage === null) return null;
      const input = count(usage.uncachedInputTokens);
      const output = count(usage.outputTokens);
      if (input === null || output === null) return null;
      return {
        input,
        output,
        cacheRead: count(usage.cacheReadTokens) ?? 0,
        cacheWrite: count(usage.cacheWriteTokens) ?? 0,
      };
    }

    /**
     * Read the latest loaded Turn from the keyed Chat snapshot. Returns
     * undefined when the release predates the timeline API, so the legacy
     * reader remains the fallback for older DSH versions.
     * @param {unknown} snapshot - ChatSnapshot.
     * @returns {{ turn: number | null, running: boolean, buckets: object | null } | undefined} latest-turn view.
     */
    function chatTurn(snapshot) {
      if (snapshot === null || typeof snapshot !== 'object') return undefined;
      const timeline = snapshot.timeline;
      if (timeline === null || typeof timeline !== 'object') return undefined;
      const turns = timeline.turns;
      if (turns === null || typeof turns !== 'object' || typeof turns.get !== 'function') {
        return { turn: null, running: false, buckets: null };
      }
      const order = Array.isArray(timeline.turnOrder) ? timeline.turnOrder : [];
      for (let index = order.length - 1; index >= 0; index -= 1) {
        const id = order[index];
        const location = turns.get(id);
        if (location === null || typeof location !== 'object') continue;
        const turn = typeof location.turn === 'number'
          ? location.turn
          : (typeof id === 'number' ? id : null);
        if (turn === null) continue;
        let buckets = null;
        let lastTime = 0;
        let tail;
        try {
          tail = typeof location.data?.get === 'function' ? location.data.get('turn-tail') : undefined;
        } catch {
          tail = undefined;
        }
        const exact = tail !== null && typeof tail === 'object' ? turnUsageBuckets(tail.tokenUsage) : null;
        if (exact !== null) {
          buckets = exact;
          if (typeof location.end?.time === 'number') lastTime = location.end.time;
          else if (typeof tail.time === 'number') lastTime = tail.time;
        } else if (Array.isArray(location.steps)) {
          let total = null;
          let latestTime = 0;
          for (const step of location.steps) {
            let data;
            try {
              data = step !== null && typeof step === 'object' && typeof step.data?.get === 'function'
                ? step.data.get('assistant-step')
                : undefined;
            } catch {
              data = undefined;
            }
            const part = data !== null && typeof data === 'object' ? usageBuckets(data.usage) : null;
            if (part === null) continue;
            total ??= { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
            total.input += part.input;
            total.cacheRead += part.cacheRead;
            total.cacheWrite += part.cacheWrite;
            total.output += part.output;
            if (typeof data.time === 'number' && data.time > latestTime) latestTime = data.time;
          }
          if (total !== null) {
            buckets = total;
            lastTime = typeof location.end?.time === 'number' ? location.end.time : latestTime;
          }
        }
        return {
          turn,
          running: location.status === 'open',
          buckets: buckets === null ? null : { ...buckets, lastTime },
        };
      }
      return { turn: null, running: false, buckets: null };
    }

    /**
     * Keep selector re-renders to actual reading changes when the host
     * supports the selector's equality argument.
     * @param {object | null | undefined} left - previous view.
     * @param {object | null | undefined} right - next view.
     * @returns {boolean} whether both views carry the same reading.
     */
    function sameChatTurn(left, right) {
      if (left === right) return true;
      if (left === null || left === undefined || right === null || right === undefined) return false;
      if (left.turn !== right.turn || left.running !== right.running) return false;
      const a = left.buckets;
      const b = right.buckets;
      if (a === b) return true;
      if (a === null || b === null) return false;
      return a.input === b.input && a.cacheRead === b.cacheRead && a.cacheWrite === b.cacheWrite
        && a.output === b.output && a.lastTime === b.lastTime;
    }

    /**
     * Turn the session's durable token-usage projection into billing buckets.
     * @param {unknown} usage - `tokenUsage` projection value.
     * @returns {{ input: number, cacheRead: number, cacheWrite: number, output: number } | null} buckets.
     */
    function projectionBuckets(usage) {
      if (typeof usage !== 'object' || usage === null) return null;
      return {
        input: count(usage.uncachedInputTokens) ?? 0,
        cacheRead: count(usage.cacheReadTokens) ?? 0,
        cacheWrite: count(usage.cacheWriteTokens) ?? 0,
        output: count(usage.outputTokens) ?? 0,
      };
    }

    /**
     * Price one bucket total under a rate card.
     * @param {{ input: number, cacheRead: number, cacheWrite: number, output: number } | null} buckets - billing buckets.
     * @param {{ peak: number[], offPeak: number[] } | null} card - rate card.
     * @param {boolean} peak - whether the instant is billed at the peak rate.
     * @returns {number | null} cost in the wallet currency.
     */
    function costOf(buckets, card, peak) {
      if (buckets === null || card === null) return null;
      const rates = peak ? card.peak : card.offPeak;
      const total = buckets.cacheRead * rates[0]
        + (buckets.input + buckets.cacheWrite) * rates[1]
        + buckets.output * rates[2];
      return total / MILLION;
    }

    /**
     * Latest turn identity, preferring the loaded window's real turn numbers and
     * falling back to the whole-log count when the window is empty.
     * @param {Map<number, { startTime: number, endTime?: number }> | undefined} timings - loaded turn timings.
     * @param {unknown} stats - `sessionStats` projection value.
     * @param {readonly unknown[] | undefined} nodes - legacy conversation nodes.
     * @returns {{ turn: number | null, running: boolean }} latest turn and whether it is still open.
     */
    function resolveTurn(timings, stats, nodes) {
      let loaded = null;
      let loadedRunning = false;
      if (timings !== undefined && timings !== null && typeof timings.forEach === 'function') {
        timings.forEach((value, key) => {
          if (typeof key !== 'number') return;
          if (loaded === null || key > loaded) {
            loaded = key;
            loadedRunning = value === null || typeof value !== 'object' || value.endTime === undefined;
          }
        });
      }
      const counted = typeof stats === 'object' && stats !== null && count(stats.turns) !== null && stats.turns > 0
        ? stats.turns
        : null;
      if (loaded !== null && counted !== null) {
        return { turn: Math.max(loaded, counted), running: counted <= loaded && loadedRunning };
      }
      if (loaded !== null) return { turn: loaded, running: loadedRunning };
      if (counted !== null) return { turn: counted, running: false };
      let max = 0;
      if (Array.isArray(nodes)) {
        for (const node of nodes) {
          if (typeof node !== 'object' || node === null || node.kind !== 'assistant') continue;
          if (typeof node.turn === 'number' && node.turn > max) max = node.turn;
        }
      }
      return { turn: max > 0 ? max : null, running: false };
    }

    /** @param {unknown} selection - `modelSelection` projection value. @returns {{ provider: string | null, model: string | null }} chosen route. */
    function selectedRoute(selection) {
      const chosen = typeof selection === 'object' && selection !== null
        ? selection.lastUsed ?? selection.next
        : undefined;
      if (typeof chosen !== 'object' || chosen === null) return { provider: null, model: null };
      return {
        provider: typeof chosen.provider === 'string' ? chosen.provider : null,
        model: typeof chosen.model === 'string' ? chosen.model : null,
      };
    }

    /**
     * Remaining credit as the platform spends it: recharge plus granted balance
     * in one currency. Bonus credit is separate but spent first, so a
     * recharge-only reading would understate a funded account.
     * @param {object} account - account store value.
     * @returns {{ currency: 'CNY' | 'USD', recharge: number, granted: number, total: number } | null} summary.
     */
    function walletSummary(account) {
      const normal = Array.isArray(account.wallets)
        ? account.wallets.filter(wallet => wallet !== null && typeof wallet === 'object')
        : [];
      const bonus = Array.isArray(account.bonusWallets)
        ? account.bonusWallets.filter(wallet => wallet !== null && typeof wallet === 'object')
        : [];
      const preferred = normal.find(wallet => wallet.currency === 'CNY')
        ?? normal[0]
        ?? bonus.find(wallet => wallet.currency === 'CNY')
        ?? bonus[0]
        ?? null;
      if (preferred === null) return null;
      const currency = preferred.currency === 'USD' ? 'USD' : 'CNY';
      const sum = list => list.reduce((total, wallet) => (
        wallet.currency === currency ? total + (Number(wallet.balance) || 0) : total
      ), 0);
      const recharge = sum(normal);
      const granted = sum(bonus);
      return { currency, recharge, granted, total: recharge + granted };
    }

    /**
     * Read an optional Cordis service by registry or property. Associated
     * service keys use `:` on DSH 0.4 (`remote:<namespace>`) and used `.` on
     * older releases; both spellings are registry services.
     * @param {object} context - Cordis context.
     * @param {string} name - service key.
     * @returns {any} the service, or undefined.
     */
    function serviceOf(context, name) {
      if (context === null || typeof context !== 'object') return undefined;
      const fromRegistry = () => {
        try {
          return typeof context.get === 'function' ? context.get(name) : undefined;
        } catch {
          return undefined;
        }
      };
      if (name.includes('.') || name.includes(':')) return fromRegistry();
      try {
        const direct = context[name];
        if (direct !== undefined && direct !== null) return direct;
      } catch {
        // Undeclared service properties may throw on some Cordis versions.
      }
      return fromRegistry();
    }

    /** @param {object} initial - first snapshot value. @returns {object} observable store. */
    function createStore(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener);
          return () => { listeners.delete(listener); };
        },
        set(next) {
          value = next;
          for (const listener of listeners) listener();
        },
      };
    }

    // Stand-ins used when a release does not offer a slot hook or the injected
    // account store. They are plain functions returning a constant, so calling
    // them in the same order on every render cannot break hook identity.
    const EMPTY_LIST = Object.freeze([]);
    const UNSUPPORTED_ACCOUNT = Object.freeze({
      access: false,
      status: 'unsupported',
      wallets: EMPTY_LIST,
      bonusWallets: EMPTY_LIST,
      updatedAt: 0,
    });
    const noRefresh = () => Promise.resolve();
    function useEmptyBalance() { return UNSUPPORTED_ACCOUNT; }
    function useNoProjection() { return undefined; }
    function useNoChat() { return undefined; }
    function useNoPerformanceUsage() { return DEFAULT_PERFORMANCE_MODE; }

    /**
     * Embedded English/Chinese fallback for releases whose renderer does not
     * accept the `locale`/`inject` registration options; the widget stays
     * readable instead of showing raw dictionary keys.
     * @returns {(key: string, params?: Record<string, unknown>) => string} translate.
     */
    function makeFallbackTranslate() {
      let language = 'en';
      try {
        const nav = typeof navigator === 'object' && navigator !== null ? navigator : undefined;
        if (nav !== undefined && typeof nav.language === 'string' && /^zh/i.test(nav.language)) language = 'zh';
      } catch {
        language = 'en';
      }
      const dict = STRINGS[language] !== undefined ? STRINGS[language] : STRINGS.en;
      return (key, params) => {
        const template = typeof dict[key] === 'string' ? dict[key] : key;
        if (params === undefined) return template;
        return template.replace(/\{(\w+)\}/g, (match, name) => (
          Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
        ));
      };
    }

    /** Wallet glyph shared by the pill and the dialog heading. @returns {import('react').ReactElement} icon. */
    function CoinIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('rect', { x: 1.5, y: 3.5, width: 13, height: 9.5, rx: 2.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('circle', { cx: 11.2, cy: 8.3, r: 1.25, fill: 'currentColor' }),
      );
    }

    /** Info glyph for the secondary explanation trigger. @returns {import('react').ReactElement} icon. */
    function InfoIcon() {
      return h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 6.25, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M8 7.2 V11', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('circle', { cx: 8, cy: 4.9, r: 0.85, fill: 'currentColor' }),
      );
    }

    /**
     * Dialog rows for the current reading. Only proven values appear; the
     * balance state replaces the credit rows while the reading is unavailable.
     * @returns {Array<[string, string | import('react').ReactElement]>} label/value pairs.
     */
    function dialogRows(translate, account, wallet, turnCost, sessionCost, currency, route, turnPeak, running) {
      const rows = [];
      if (account.status === 'unsupported') {
        rows.push([translate('row.balance'), translate('state.unsupported')]);
      } else if (!account.access) {
        rows.push([translate('row.balance'), translate('state.ownerOnly')]);
      } else if (wallet !== null) {
        rows.push([translate('row.recharge'), formatBalance(wallet.recharge, wallet.currency)]);
        if (wallet.granted > 0) rows.push([translate('row.granted'), formatBalance(wallet.granted, wallet.currency)]);
        if (account.updatedAt > 0) {
          const stamp = formatClock(account.updatedAt);
          rows.push([translate('row.updated'), account.status === 'stale'
            ? `${stamp} · ${translate('state.stale')}`
            : stamp]);
        }
      } else if (account.status === 'signedOut') {
        rows.push([translate('row.balance'), translate('state.signedOut')]);
      } else if (account.status === 'failed') {
        rows.push([translate('row.balance'), translate('state.failed')]);
      } else {
        rows.push([translate('row.balance'), translate('state.loading')]);
      }

      if (turnCost !== null) {
        rows.push([translate('row.turn'), running
          ? `${estimateText(turnCost, currency)} · ${translate('state.running')}`
          : estimateText(turnCost, currency)]);
      } else if (running) {
        rows.push([translate('row.turn'), translate('state.pending')]);
      }
      if (sessionCost !== null) rows.push([translate('row.session'), estimateText(sessionCost, currency)]);
      if (turnCost !== null) {
        const family = modelFamily(route.model);
        const modelName = family !== null && MODEL_NAMES[family] !== undefined
          ? MODEL_NAMES[family]
          : (route.model ?? translate('unknown'));
        rows.push([translate('row.billing'), `${modelName} · ${translate(turnPeak ? 'tier.peak' : 'tier.offPeak')}`]);
      }
      return rows;
    }

    /** @param {object} props - slot props. @returns {import('react').ReactElement} the pill. */
    function BalanceCostPill(props) {
      // Slot hooks and inject faces are optional: a release that omits one still
      // renders the readings the others support instead of crashing the entry.
      const useAccountBalance = typeof props.useAccountBalance === 'function' ? props.useAccountBalance : useEmptyBalance;
      const useProjection = typeof props.useProjection === 'function' ? props.useProjection : useNoProjection;
      const useChat = typeof props.useChat === 'function' ? props.useChat : useNoChat;
      const usePerformanceUsage = typeof props.usePerformanceUsage === 'function'
        ? props.usePerformanceUsage
        : useNoPerformanceUsage;
      const account = useAccountBalance(value => value);
      const performanceMode = usePerformanceUsage(value => value);
      const detailed = performanceMode !== 'compact';
      const usage = useProjection('tokenUsage');
      const stats = useProjection('sessionStats');
      const selection = useProjection('modelSelection');
      const nodes = useChat(snapshot => (snapshot && snapshot.legacy ? snapshot.legacy.nodes : undefined));
      const timings = useChat(snapshot => (snapshot && snapshot.legacy ? snapshot.legacy.turnTimings : undefined));
      const modernTurn = useChat(chatTurn, sameChatTurn);
      const refresh = typeof props.refreshAccountBalance === 'function' ? props.refreshAccountBalance : noRefresh;
      // The injected dictionary binding is the primary seat; the slot's locale
      // option is a secondary source; an embedded dictionary is the last resort.
      const injectedTranslate = props.translate;
      const slotTranslate = props.t;
      const embeddedTranslate = React.useMemo(() => makeFallbackTranslate(), []);
      const translate = React.useMemo(() => {
        const fn = typeof injectedTranslate === 'function'
          ? injectedTranslate
          : typeof slotTranslate === 'function' ? slotTranslate : null;
        return fn === null ? embeddedTranslate : ((key, params) => fn(key, params));
      }, [injectedTranslate, slotTranslate, embeddedTranslate]);

      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const fallbackId = React.useRef(null);
      if (fallbackId.current === null) {
        instanceSeed += 1;
        fallbackId.current = `i${instanceSeed}`;
      }
      const idToken = reactUseId === null ? fallbackId.current : reactUseId();
      const anchorName = `--dsh-balance-cost-${String(idToken).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const canOpen = createPortal !== null;
      const [tipOpen, setTipOpen] = React.useState(false);
      const [tipPinned, setTipPinned] = React.useState(false);
      const [tipPos, setTipPos] = React.useState(null);
      const infoRef = React.useRef(null);
      const tipId = `${anchorName}-note`;
      const tipVisible = open && tipOpen;

      // Same dismissal contract as the shipped statistics dialog: Escape,
      // outside pointerdown, and an outside click (keyboard activation of a
      // sibling trigger fires click without pointerdown).
      React.useEffect(() => {
        if (!open) return undefined;
        const inside = target => {
          if (!(target instanceof Node)) return false;
          return rootRef.current?.contains(target) === true || panelRef.current?.contains(target) === true;
        };
        const onKeyDown = event => { if (event.key === 'Escape') setOpen(false); };
        const onPointerDown = event => { if (!inside(event.target)) setOpen(false); };
        const onClick = event => { if (!inside(event.target)) setOpen(false); };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('click', onClick, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown);
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('click', onClick, true);
        };
      }, [open]);

      // Closing the dialog also withdraws its secondary explanation.
      React.useEffect(() => {
        if (open) return;
        setTipOpen(false);
        setTipPinned(false);
        setTipPos(null);
      }, [open]);

      // Place the explanation above the info trigger, clamped inside the viewport.
      React.useEffect(() => {
        if (!tipVisible) return undefined;
        const place = () => {
          const el = infoRef.current;
          if (el === null || typeof el.getBoundingClientRect !== 'function') return;
          const rect = el.getBoundingClientRect();
          const viewportWidth = window.innerWidth || 1024;
          const viewportHeight = window.innerHeight || 768;
          const maxWidth = Math.min(260, viewportWidth - 24);
          const left = Math.min(Math.max(12, rect.left - 6), Math.max(12, viewportWidth - 12 - maxWidth));
          setTipPos({ left, bottom: Math.max(12, viewportHeight - rect.top + 8) });
        };
        place();
        window.addEventListener('resize', place);
        return () => { window.removeEventListener('resize', place); };
      }, [tipVisible]);

      // Escape closes the explanation first (the dialog stays open); an outside
      // pointerdown dismisses a pinned one, matching the shipped tooltip contract.
      React.useEffect(() => {
        if (!tipVisible) return undefined;
        const onKeyDown = event => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          setTipPinned(false);
          setTipOpen(false);
        };
        const onPointerDown = event => {
          if (!tipPinned) return;
          const target = event.target;
          if (target instanceof Node && infoRef.current?.contains(target) === true) return;
          setTipPinned(false);
          setTipOpen(false);
        };
        document.addEventListener('keydown', onKeyDown, true);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown, true);
          document.removeEventListener('pointerdown', onPointerDown, true);
        };
      }, [tipVisible, tipPinned]);

      const legacy = resolveTurn(timings, stats, nodes);
      const modern = modernTurn !== null && modernTurn !== undefined ? modernTurn : null;
      const turn = modernTurn !== undefined
        ? (modern !== null ? modern.turn : null)
        : legacy.turn;
      const running = modernTurn !== undefined
        ? (modern !== null && modern.running === true)
        : legacy.running;
      const buckets = modernTurn !== undefined
        ? (modern !== null ? modern.buckets : null)
        : turnBuckets(nodes, turn);
      const route = selectedRoute(selection);
      const wallet = walletSummary(account);
      const currency = wallet !== null ? wallet.currency : 'CNY';
      const card = rateCard(route.model, route.provider, currency);
      const turnAt = buckets !== null && buckets.lastTime > 0 ? buckets.lastTime : Date.now();
      const turnPeak = peakAt(turnAt);
      const turnCost = costOf(buckets, card, turnPeak);
      const sessionCost = costOf(projectionBuckets(usage), card, peakAt(Date.now()));

      // A settled turn changes the balance; a running one has nothing new to read.
      React.useEffect(() => {
        if (turn === null || running || typeof refresh !== 'function') return undefined;
        void refresh();
        const timer = window.setTimeout(() => { void refresh(); }, 2500);
        return () => { window.clearTimeout(timer); };
      }, [turn, running, refresh]);

      const balanceText = wallet !== null ? formatBalance(wallet.total, wallet.currency) : translate('unknown');
      const turnText = turnCost === null ? translate('unknown') : estimateText(turnCost, currency);
      const pillReading = turn === null
        ? `${translate('balanceLabel')} ${balanceText}`
        : `${translate('balanceLabel')} ${balanceText} · ${translate('turnLabel')} ${turnText}`;
      const labelChildren = [`${translate('balanceLabel')} ${balanceText}`];
      if (turn !== null) {
        labelChildren.push(h('span', { key: 'sep', className: CSS.sep, 'aria-hidden': true }, '·'));
        labelChildren.push(`${translate('turnLabel')} ${turnText}`);
      }

      // Compact follows the shipped pills: one static reading, no hover
      // background and no dialog; the full reading stays in the hover title.
      if (!detailed) {
        return h('span', {
          className: CSS.anchor,
          'data-composer-stat': 'balance-cost',
          'data-performance-usage': 'compact',
        },
          h('span', { className: CSS.pill, title: pillReading, 'aria-label': pillReading },
            h(CoinIcon),
            h('span', { className: CSS.label }, `${translate('balanceLabel')} ${balanceText}`),
          ),
        );
      }

      const rows = dialogRows(translate, account, wallet, turnCost, sessionCost, currency, route, turnPeak, running);
      const dialogTitle = translate('dialog.title');
      // Used by the no-portal fallback: the same readings as a plain hover text.
      const readingText = rows.map(([label, value]) => `${label}: ${value}`).join('\n');

      if (!canOpen) {
        return h('span', { className: CSS.anchor, 'data-composer-stat': 'balance-cost' },
          h('span', { className: CSS.pill, title: readingText, 'aria-label': pillReading },
            h(CoinIcon),
            h('span', { className: CSS.label }, ...labelChildren),
          ),
        );
      }

      const toggleTip = () => {
        const next = !tipPinned;
        setTipPinned(next);
        setTipOpen(next);
      };

      const tip = tipVisible
        ? createPortal(
          h('div', {
            id: tipId,
            className: CSS.tip,
            role: 'tooltip',
            style: tipPos === null
              ? { left: '12px', bottom: '12px', visibility: 'hidden' }
              : { left: `${tipPos.left}px`, bottom: `${tipPos.bottom}px` },
          }, translate('note.text')),
          document.body,
        )
        : null;

      const panel = open
        ? createPortal(
          h('div', {
            ref: panelRef,
            className: CSS.panel,
            role: 'dialog',
            'aria-label': dialogTitle,
            style: { positionAnchor: anchorName },
          },
            h('div', { className: CSS.title },
              h('span', { className: CSS.titleLabel },
                h(CoinIcon),
                dialogTitle,
                h('button', {
                  ref: infoRef,
                  type: 'button',
                  className: CSS.info,
                  'aria-label': translate('note.label'),
                  'aria-expanded': tipPinned,
                  'aria-describedby': tipVisible ? tipId : undefined,
                  onPointerEnter: () => { setTipOpen(true); },
                  onPointerLeave: () => { if (!tipPinned) setTipOpen(false); },
                  onFocus: () => { setTipOpen(true); },
                  onBlur: () => { if (!tipPinned) setTipOpen(false); },
                  onClick: toggleTip,
                }, h(InfoIcon)),
              ),
              h('span', { className: CSS.titleValue }, balanceText),
            ),
            h('div', { className: CSS.titleRule, 'aria-hidden': true }),
            h('dl', { className: CSS.details },
              ...rows
                .map(([label, value], index) => [
                  h('dt', { key: `dt-${index}` }, label),
                  h('dd', { key: `dd-${index}` }, value),
                ])
                .flat(),
            ),
          ),
          document.body,
        )
        : null;

      return h(React.Fragment, null,
        h('span', {
          ref: rootRef,
          style: { anchorName },
          className: CSS.anchor,
          'data-composer-stat': 'balance-cost',
          'data-performance-usage': 'detailed',
        },
          h('button', {
            type: 'button',
            className: CSS.pill,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-label': pillReading,
            onClick: () => { setOpen(!open); },
          },
            h(CoinIcon),
            h('span', { className: CSS.label }, ...labelChildren),
          ),
          panel,
        ),
        tip,
      );
    }

    return {
      // Only the slot registry and the locale service are hard requirements.
      // Everything account-facing resolves optionally and is installed only after
      // the pill registration, so a release that omits a contract still renders
      // the readings it can support instead of leaving the dock entry blank.
      inject: ['slots', 'locale'],
      apply(ctx) {
        /** Run one optional compatibility step without aborting the entry. */
        const safely = (label, operation) => {
          try {
            return operation();
          } catch (error) {
            console.error(`[balance-cost] ${label} failed`, error);
            return undefined;
          }
        };

        // Dictionaries tolerate a duplicate registration left by a previous
        // generation, and an older locale service that only has the per-locale form.
        safely('dictionary registration', () => ctx.effect(() => {
          const disposers = [];
          try {
            disposers.push(ctx.locale.register(NS, { en: STRINGS.en, zh: STRINGS.zh }));
          } catch {
            for (const [locale, dict] of Object.entries({ en: STRINGS.en, zh: STRINGS.zh })) {
              try {
                disposers.push(ctx.locale.register(NS, locale, dict));
              } catch {
                // Already registered by an earlier generation still mounted.
              }
            }
          }
          return () => {
            for (const dispose of disposers.reverse()) {
              try { dispose(); } catch { /* already withdrawn */ }
            }
          };
        }, 'balance-cost: dictionaries'));

        safely('style injection', () => ctx.effect(() => {
          if (typeof document === 'undefined') return () => {};
          const tag = document.createElement('style');
          tag.setAttribute('data-balance-cost-css', '');
          tag.textContent = CSS_TEXT;
          document.head.appendChild(tag);
          return () => { tag.remove(); };
        }, 'balance-cost: styles'));

        const translate = safely('translation binding', () => (
          typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : undefined
        )) ?? makeFallbackTranslate();

        const store = createStore({
          access: false,
          status: 'loading',
          wallets: [],
          bonusWallets: [],
          updatedAt: 0,
        });
        let inFlight = null;
        let callBalance = null;
        let remoteBound = false;

        const clientMetadata = () => {
          const boot = typeof globalThis === 'object' && globalThis !== null ? globalThis.__DSH_BOOT__ : undefined;
          const release = boot !== null && typeof boot === 'object' ? boot.release : undefined;
          const version = release !== null && typeof release === 'object'
            && typeof release.version === 'string' && release.version !== ''
            ? release.version
            : '0.0.0';
          let locale = 'en';
          try {
            const snapshot = typeof ctx.locale.getSnapshot === 'function' ? ctx.locale.getSnapshot() : undefined;
            if (snapshot !== null && typeof snapshot === 'object'
              && typeof snapshot.active === 'string' && snapshot.active !== '') locale = snapshot.active;
          } catch {
            locale = 'en';
          }
          return { version, locale, timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60 };
        };

        const readBalance = async () => {
          if (callBalance === null) return { status: 'unsupported' };
          let result;
          try {
            result = await callBalance(clientMetadata());
          } catch {
            return { status: 'failed' };
          }
          if (result === null || typeof result !== 'object' || result.ok !== true) return { status: 'failed' };
          const value = result.value;
          if (value === null || value === undefined) return { status: 'signedOut' };
          if (value.status !== 'ready') return { status: 'failed' };
          return {
            status: 'ready',
            wallets: Array.isArray(value.value) ? value.value : [],
            bonusWallets: Array.isArray(value.bonusWallets) ? value.bonusWallets : [],
          };
        };

        const refreshBalance = () => {
          if (inFlight !== null) return inFlight;
          if (!store.getSnapshot().access) return Promise.resolve();
          store.set({ ...store.getSnapshot(), status: 'loading' });
          const pending = (async () => {
            const next = await readBalance();
            const current = store.getSnapshot();
            if (!current.access) return;
            const keepLast = next.status === 'failed'
              && (current.wallets.length > 0 || current.bonusWallets.length > 0);
            store.set({
              ...current,
              status: keepLast ? 'stale' : next.status,
              wallets: keepLast ? current.wallets : (next.wallets ?? []),
              bonusWallets: keepLast ? current.bonusWallets : (next.bonusWallets ?? []),
              updatedAt: next.status === 'ready' ? Date.now() : current.updatedAt,
            });
          })();
          inFlight = pending;
          void pending.finally(() => { if (inFlight === pending) inFlight = null; });
          return pending;
        };

        const startPolling = () => {
          if (callBalance === null) return undefined;
          store.set({ ...store.getSnapshot(), access: true });
          void refreshBalance();
          const timer = window.setInterval(() => { void refreshBalance(); }, REFRESH_MS);
          return () => {
            window.clearInterval(timer);
            inFlight = null;
            store.set({ access: false, status: 'idle', wallets: [], bonusWallets: [], updatedAt: 0 });
          };
        };

        // The account Remote is an associated service (`remote:account` on
        // DSH 0.4, `remote.account` on older releases), not a property of a
        // plain service object. Look the registry key up with both spellings,
        // and retry briefly so a namespace that mounts late still binds.
        let bindTimer = null;
        const readAccountRemote = () => serviceOf(ctx, 'remote:account') ?? serviceOf(ctx, 'remote.account');
        const wireAccountRemote = (accountRemote) => {
          try {
            if (remoteBound) return true;
            if (accountRemote === null || typeof accountRemote !== 'object'
              || typeof accountRemote.getBalance !== 'function') return false;
            remoteBound = true;
            callBalance = client => accountRemote.getBalance(client);
            if (bindTimer !== null) {
              window.clearInterval(bindTimer);
              bindTimer = null;
            }
            const remoteAccess = serviceOf(ctx, 'remoteAccess');
            if (remoteAccess !== null && typeof remoteAccess === 'object'
              && typeof remoteAccess.whenAccess === 'function') {
              remoteAccess.whenAccess('account/watch', () => startPolling());
            } else {
              // No access gate in this release: read directly; a refused call still
              // degrades to the failure state, never to an invented balance.
              startPolling();
            }
            return true;
          } catch (error) {
            console.error('[balance-cost] account remote binding failed', error);
            remoteBound = false;
            return false;
          }
        };

        // DSH's own "performance & usage" preference (Settings → General →
        // display): Compact keeps only a static single reading, Detailed opens the
        // dialog. Read it from the same ui-chat settings form the shipped pills use.
        const performanceUsage = createStore(DEFAULT_PERFORMANCE_MODE);
        let performanceBound = false;
        let performanceTimer = null;
        const bindPerformanceMode = (configForms) => {
          try {
            if (performanceBound) return true;
            if (configForms === null || typeof configForms !== 'object' || typeof configForms.get !== 'function') {
              return false;
            }
            const form = configForms.get(CHAT_SETTINGS_ENTRY);
            if (form === null || typeof form !== 'object' || typeof form.getSnapshot !== 'function') return false;
            performanceBound = true;
            if (performanceTimer !== null) {
              window.clearInterval(performanceTimer);
              performanceTimer = null;
            }
            const adopt = () => {
              let mode = DEFAULT_PERFORMANCE_MODE;
              try {
                const value = form.getSnapshot().value;
                if (value !== null && typeof value === 'object'
                  && (value.performanceUsage === 'compact' || value.performanceUsage === 'detailed')) {
                  mode = value.performanceUsage;
                }
              } catch {
                mode = DEFAULT_PERFORMANCE_MODE;
              }
              performanceUsage.set(mode);
            };
            if (typeof form.subscribe === 'function') {
              const unsubscribe = form.subscribe(adopt);
              safely('performance mode subscription', () => ctx.effect(() => () => {
                try { unsubscribe(); } catch { /* already withdrawn */ }
              }, 'balance-cost: performance mode subscription'));
            }
            adopt();
            return true;
          } catch (error) {
            console.error('[balance-cost] performance mode binding failed', error);
            performanceBound = false;
            return false;
          }
        };

        // Register the pill before any optional wiring: the dock entry must exist
        // even when a later compatibility step fails on an unusual release.
        const pillInject = () => ({
          hooks: { accountBalance: store, performanceUsage },
          refreshAccountBalance: refreshBalance,
          translate,
        });
        const registerPill = () => {
          try {
            return ctx.slots.register({
              name: 'conversation.composer.dock',
              id: 'balance-cost',
              order: 2,
              locale: NS,
              inject: pillInject,
            }, BalanceCostPill);
          } catch (error) {
            console.error('[balance-cost] locale/inject registration rejected, retrying minimal', error);
            return ctx.slots.register({ name: 'conversation.composer.dock', id: 'balance-cost', order: 2 }, BalanceCostPill);
          }
        };
        safely('composer pill registration', () => ctx.effect(
          () => ctx.slots.inject('conversation.composer.dock', registerPill),
          'balance-cost: composer pill',
        ));

        // The canonical wait for a Remote namespace: depend on the associated
        // service so the child fiber activates exactly when it is mounted.
        safely('account remote injection', () => ctx.inject(['remote', 'remote:account'], (childCtx) => {
          let injected;
          try {
            const remote = childCtx !== null && typeof childCtx === 'object' ? childCtx.remote : undefined;
            injected = remote !== null && typeof remote === 'object' ? remote.account : undefined;
          } catch {
            injected = undefined;
          }
          wireAccountRemote(injected ?? readAccountRemote());
        }));
        // Older Cordis releases use the dotted associated-service key.
        safely('legacy account remote injection', () => ctx.inject(['remote.account'], (childCtx) => {
          let injected;
          try {
            injected = childCtx !== null && typeof childCtx === 'object' ? childCtx['remote.account'] : undefined;
          } catch {
            injected = undefined;
          }
          wireAccountRemote(injected ?? readAccountRemote());
        }));

        // Releases whose dotted inject never fires (or whose namespace mounts
        // without notifying) still bind through the registry read plus retry.
        safely('account remote binding', () => ctx.effect(() => {
          if (wireAccountRemote(readAccountRemote())) return () => {};
          bindTimer = window.setInterval(() => {
            safely('account remote retry', () => { wireAccountRemote(readAccountRemote()); });
          }, 750);
          return () => {
            if (bindTimer !== null) {
              window.clearInterval(bindTimer);
              bindTimer = null;
            }
          };
        }, 'balance-cost: account remote binding'));

        // A release without the account Remote (or with a different namespace)
        // keeps rendering cost but reports the balance as unsupported after a
        // short probe instead of staying on the loading state forever.
        safely('balance support probe', () => ctx.effect(() => {
          const timer = window.setTimeout(() => {
            if (remoteBound) return;
            const current = store.getSnapshot();
            if (current.wallets.length > 0 || current.access) return;
            store.set({ ...current, status: 'unsupported' });
          }, SUPPORT_PROBE_MS);
          return () => { window.clearTimeout(timer); };
        }, 'balance-cost: balance support probe'));

        // The account owner plugin publishes credential changes (sign-in,
        // sign-out, token expiry); the next read follows them when that event
        // exists. Unknown events are inert listeners on the Cordis root.
        safely('account change subscription', () => ctx.effect(
          () => ctx.on('account-ui/change', () => { void refreshBalance(); }),
          'balance-cost: account changes',
        ));

        // Follow the existing Settings preference; a release without configForms
        // keeps the shipped Detailed default instead of inventing a new control.
        safely('performance mode injection', () => ctx.inject(['configForms'], (childCtx) => {
          let injected;
          try {
            injected = childCtx !== null && typeof childCtx === 'object' ? childCtx['configForms'] : undefined;
          } catch {
            injected = undefined;
          }
          bindPerformanceMode(injected ?? serviceOf(ctx, 'configForms'));
        }));
        safely('performance mode binding', () => ctx.effect(() => {
          if (bindPerformanceMode(serviceOf(ctx, 'configForms'))) return () => {};
          performanceTimer = window.setInterval(() => {
            safely('performance mode retry', () => { bindPerformanceMode(serviceOf(ctx, 'configForms')); });
          }, 750);
          return () => {
            if (performanceTimer !== null) {
              window.clearInterval(performanceTimer);
              performanceTimer = null;
            }
          };
        }, 'balance-cost: performance mode binding'));
      },
    };
  },
});
