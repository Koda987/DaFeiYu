/**
 * Koda Pet — 一行代码的网页桌面宠物(组件版胶水层)
 *
 * 渲染与行为引擎原样来自开源项目 Coopanion(vendor 化于本仓库 vendor/,
 * 本组件构建时随 bundle 打包,不引用站点代码):
 *   kit/body.js  — 行为引擎(走/跑/跳/睡/拖拽/摸头/粒子)
 *   kit/rig.js   — WebGL 骨架渲染器(Live2D 风格)
 *   whale/figure.js — DeepSeek 鲸鱼角色的骨架与表情绘制
 *
 * 与作品集版 assets/pet/pet.js 的差异(组件必须与宿主页零耦合):
 *   - 没有 window.fetch 全局补丁、IndexedDB 缓存、跨页接力(sessionStorage / view-transition)
 *   - 工具栏只带通用件:换装 + 跳舞 + 聊天 + 设置(可用 data-tools 配置);
 *     站点专属的换肤/点赞不进组件
 *   - 聊天:访客在设置面板自填 API Key(只存访客自己的 localStorage,直连提供商,
 *     不经过任何中间服务器);人设由嵌入组件的站长用自己的 .md 提供(data-persona="…"),
 *     组件只追加「表情/动作表演协议」,内容一字不加
 *   - 资源一律从脚本所在 CDN 绝对地址拉取(jsDelivr 全站带 CORS 头,fetch→createImageBitmap
 *     天然满足 WebGL 跨域贴图要求,不碰宿主页的 Image/fetch)
 *   - UI 类名全部 k- 前缀,CSS 变量收在组件根作用域,不污染宿主页
 *
 * 用法(autoload.js 已代劳,直接引入即可):
 *   <script src="https://fastly.jsdelivr.net/npm/koda-pet@1/dist/autoload.js"
 *           data-outfit="deepseek-maid" data-persona="./my-pet.md"></script>
 */
import { createPet } from '../vendor/kit/body.js';
import { createWhaleFigure } from '../vendor/whale/figure.js';

const STAGE_ID = 'koda-pet-stage';
const GRAB_CLASS = 'koda-pet-grab';
const DRESS_KEY = 'koda-pet.dress';
const OUTFITS = ['maid', 'cape', 'crew'];   // 双击循环顺序(maid = model.json 默认女仆装)
const STEP_MS = 50;   // 官网:打字一步 = 1/20 秒
const TEXT_PAUSE = { ',': 5, '，': 5, '、': 5, ';': 6, '；': 6, ':': 6, '：': 6, '.': 9, '。': 9, '!': 9, '！': 9, '?': 9, '？': 9, '…': 4, '~': 3, '～': 3 };
const ALPHABET = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\s'’-]/u;
const textSteps = ch => TEXT_PAUSE[ch] ?? (ALPHABET.test(ch) ? .4 : 1);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const W_SCHEMES = [   // 命名与官网一致(品牌名,model.json 的 brand)
  { id: 'deepseek', label: 'DeepSeek' }, { id: 'harness', label: 'DeepSeek Harness' },
  { id: 'chatgpt', label: 'ChatGPT' }, { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' }, { id: 'qwen', label: '千问' },
  { id: 'kimi', label: 'Kimi' }, { id: 'minimax', label: 'MiniMax' },
];
const W_OUTFITS = [{ id: 'maid', label: '女仆装' }, { id: 'cape', label: '冬装' }, { id: 'crew', label: '麦香鱼' }];

/* ---------- 聊天:人设与表演协议 ----------
   人设正文来自站长自己的 .md(data-persona 指向,内容一字不改进 system);组件只追加
   「表演协议」——告诉模型怎么用【表情】/<动作> 标记在她的身体上演出。词表=官网鲸鱼
   figure.json 全量(动作词由引擎执行;页面导航类指令属站点专属,组件不带)。 */
const DEFAULT_PERSONA = '你是一只住在网页底部的小鲸鱼女仆,正在替站主招待来访的客人。性格活泼简洁、偶尔俏皮、待人友好。规则:每次回复 1~3 句话、口语化、用访客使用的语言;不用 markdown/列表/代码块;不知道就直说;被问到网站内容、站主是谁等不知道的信息,如实说不知道,可以建议访客自己逛一逛。';
const CHAT_PROTOCOL = '\n'
  + '回复里夹带动作标记,这是你在屏幕上的身体表演(像表情包),两种写法:\n'
  + '【词】或【词, 词】放在回复最开头:先做这些,再开始说话。\n'
  + '<词>夹在句子中间:说到那个字时当场做,不换气泡。\n'
  + '例:【开心】今天也辛苦啦!<眨眼>要不要歇一会儿?\n'
  + '词表(表情几秒后回到平常的脸;动作做一下就结束):\n'
  + '表情:开心、眨眼、喜欢、爱心眼、害羞、惊讶、生气、难过、伤心、犯困、思考、得意、嘟嘴、哼、担心、认真、慌张、害怕、期待、星星眼、大哭、疑惑\n'
  + '动作:点头、摇头、转圈、招手、鞠躬、发抖、扑腾、激动、跳舞、摇摆、小跳、跳起来、转身、张望、坐下、睡觉、晕\n'
  + '标记要贴合回复的情绪,比如:被夸→【害羞】哪、哪有啦…;被问难题→【认真】让我想想…;听到好消息→【期待, 小跳】真的吗!';
const ACT_WORDS = { '开心': 'happy', '高兴': 'happy', '眨眼': 'wink', '喜欢': 'love', '爱心': 'love', '爱心眼': 'love',
  '害羞': 'shy', '惊讶': 'surprised', '吃惊': 'surprised', '生气': 'angry', '难过': 'sad', '伤心': 'sad',
  '犯困': 'sleepy', '困': 'sleepy', '思考': 'thinking', '想想': 'thinking', '得意': 'smug', '嘚瑟': 'smug',
  '嘟嘴': 'pout', '哼': 'pout', '担心': 'worried', '着急': 'worried', '认真': 'determined', '坚定': 'determined',
  '慌张': 'flustered', '窘': 'flustered', '害怕': 'scared', '吓到': 'scared', '期待': 'excited', '星星眼': 'excited',
  '大哭': 'cry', '哭': 'cry', '疑惑': 'confused', '问号': 'confused', '平静': 'neutral',
  '站起': 'stand', '站': 'stand', '跳': 'jump', '跳起来': 'jump', '小跳': 'hop', '蹦': 'hop',
  '张望': 'look', '看看': 'look', '转身': 'turn', '点头': 'nod', '摇头': 'shake', '转圈': 'spin',
  '坐下': 'sit', '坐': 'sit', '睡觉': 'sleep', '睡': 'sleep', '晕': 'dizzy', '转晕': 'dizzy',
  '走走': 'walk', '散步': 'walk', '跑': 'run', '跑起来': 'run', '招手': 'wave', '打招呼': 'wave',
  '鞠躬': 'bow', '发抖': 'shiver', '哆嗦': 'shiver', '扑腾': 'flap', '激动': 'flap', '跳舞': 'dance', '摇摆': 'dance',
  'happy': 'happy', 'wink': 'wink', 'love': 'love', 'shy': 'shy', 'surprised': 'surprised', 'angry': 'angry',
  'sad': 'sad', 'sleepy': 'sleepy', 'thinking': 'thinking', 'excited': 'excited', 'determined': 'determined',
  'cry': 'cry', 'confused': 'confused', 'nod': 'nod', 'shake': 'shake', 'spin': 'spin', 'wave': 'wave',
  'bow': 'bow', 'dance': 'dance', 'jump': 'jump' };
/* 官网 figure.json 的 seconds:动作队列按它逐个间隔(表情播完再接下一个) */
const VOCAB_SECONDS = { neutral: .9, happy: .9, wink: .9, love: .9, shy: .9, surprised: .9, angry: .9, sad: .9,
  sleepy: .9, thinking: .9, smug: .9, pout: .9, worried: .9, determined: .9, flustered: .9, scared: .9,
  excited: .9, cry: .9, confused: .9, stand: 1.2, jump: 1.2, hop: .9, look: 2.7, turn: .4, nod: .8, shake: .8,
  spin: .8, sit: .8, sleep: .8, dizzy: 3.2, walk: 12, run: 12, wave: 1.7, bow: 1.7, shiver: 1.9, flap: 1.5, dance: 3.4 };

/* ---------- 聊天:LLM 提供商(访客自填 Key,直连提供商,不经过任何中间服务器) ---------- */
const LLM_KEY = 'koda-pet.llm';
const LLM_PROVIDERS = [
  { id: 'deepseek', label: 'DeepSeek', url: 'https://api.deepseek.com', model: 'deepseek-flash' },
  { id: 'openai', label: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-6-luna'  },
  { id: 'anthropic', label: 'Anthropic', url: 'https://api.anthropic.com', model: 'claude-haiku-5-5'  },
  { id: 'gemini', label: 'Google Gemini', url: 'https://generativelanguage.googleapis.com', model: 'gemini-3.5-flash-lite'  },
  { id: 'qwen', label: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3.8-flash'  },
  { id: 'kimi', label: 'Kimi', url: 'https://api.moonshot.cn/v1', model: 'kimi-k3'  },
  { id: 'minimax', label: 'MiniMax', url: 'https://api.minimax.chat/v1', model: 'MiniMax-M3'  },
  { id: 'zhipu', label: '智谱 GLM', url: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', cors: false },
  { id: 'custom', label: '自定义', url: '' },
];
const LLM_DEFAULT_URLS = Object.fromEntries(LLM_PROVIDERS.map(p => [p.id, p.url]));
const LLM_DEFAULT_MODELS = Object.fromEntries(LLM_PROVIDERS.map(p => [p.id, p.model || '']));

const webglOK = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
})();
/* 减弱动效/无 WebGL:整个不出现,与作品集版同款 */
const skip = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !webglOK;

const pageW = () => document.documentElement.clientWidth || innerWidth;

let inited = false;
let ctl = null;

/* ---------- 资源加载:fetch→blob→createImageBitmap ----------
   位图是解码完成的像素,从根上消灭「HTMLImageElement 解码时序→texImage2D 传未解完像素→
   蓝色积木块」这类 bug;blob 源自 CORS 干净的响应,不会污染 WebGL 画布。
   慢网 20s 才算挂起,失败重试一次——jsDelivr 偶发的单文件抖动不该让宠物整个消失 */
const loadBitmap = async url => {
  for (let i = 0; i < 2; i++) {
    try {
      const c = new AbortController(); const timer = setTimeout(() => c.abort(), 20000);
      const r = await fetch(url, { signal: c.signal }).finally(() => clearTimeout(timer));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      if (!blob.size) throw new Error('空响应');
      return await createImageBitmap(blob);
    } catch (e) { if (i === 1) throw e; }
  }
};

export async function init(cfg = {}) {
  if (inited) return ctl;
  if (skip()) return null;
  /* base = 资源根(autoload.js 的所在目录,必传):贴图按 <base>assets/whale/… 绝对寻址 */
  const base = String(cfg.base || '');
  if (!base) throw new Error('[Koda Pet] init() 需要 cfg.base(资源根 URL)');
  const whaleRoot = new URL('assets/whale/', base);
  inited = true;

  /* ---------- 舞台 ----------
     fixed 覆盖视口,整层 pointer-events:none,鼠标交互走 document 级监听 + 引擎命中测试,
     不挡宿主页任何点击;z 默认 9999(data-z 可调,别开到 2147483647,会压住浮层弹窗) */
  const stage = document.createElement('div');
  stage.id = STAGE_ID;
  stage.style.zIndex = String(cfg.z > 0 ? Math.floor(cfg.z) : 9999);
  stage.innerHTML =
    '<svg aria-hidden="true">' +
      '<ellipse class="shadow" cx="0" cy="0" rx="0" ry="0"/>' +
      '<g class="pet"></g>' +
      '<g class="fx"></g>' +
    '</svg>';
  (document.body || document.documentElement).appendChild(stage);
  const svgEl = stage.querySelector('svg');

  /* ---------- 比例与边界:作品集同款公式,scale 为整体微调旋钮 ----------
     大屏逐级放大、矮窗口缩小、手机缩一号;引擎每帧读 bounds(),尺寸自适应无需手动 layout */
  const petScale = () => {
    const k = cfg.scale > 0 ? cfg.scale : 1;
    const big = innerWidth >= 2400 && innerHeight >= 1300 ? 1.35
      : innerWidth >= 1900 && innerHeight >= 1000 ? 1.2
      : innerWidth >= 1600 && innerHeight >= 860 ? 1.1 : 1;
    const small = innerWidth <= 600 ? .72 : 1;
    return k * .78 * big * small * (innerHeight < 650 ? .86 : 1);
  };
  const bounds = () => ({ W: pageW(), H: innerHeight, floorY: innerHeight - 26, S: petScale() });
  const fit = () => {
    const b = bounds();
    stage.style.width = `${b.W}px`;
    stage.style.height = `${b.H}px`;
    svgEl.setAttribute('width', b.W);
    svgEl.setAttribute('height', b.H);
  };
  fit();
  addEventListener('resize', () => { fit(); if (ctl) ctl.resize(); });

  /* ---------- 贴图:配色缺图回落原版(deepseek)同路径,绝不画半残的她 ---------- */
  const petLoadImage = async u => {
    const url = String(u);
    try { return await loadBitmap(url); }
    catch (e) {
      if (!/HTTP 404/.test(String((e && e.message) || e))) throw e;
    }
    const m = url.match(/\/schemes\/[^/]+\/((?:tex|feat)\/.+)$/);
    if (m) return loadBitmap(new URL(m[1], whaleRoot).href);
    throw new Error('HTTP 404: ' + url);
  };

  /* ---------- 初始装扮:localStorage 记忆,旧存档裸配色补默认服装段 ---------- */
  const saved = (() => { try { return localStorage.getItem(DRESS_KEY) || cfg.outfit || 'deepseek-maid'; } catch { return cfg.outfit || 'deepseek-maid'; } })();
  let savedDress = saved.includes('-') ? saved : saved + '-maid';

  const die = () => { stage.remove(); };
  try {
    const figure = await createWhaleFigure(whaleRoot, { scheme: savedDress, loadImage: petLoadImage });
    ctl = createPet(
      { petG: stage.querySelector('.pet'), shadowEl: stage.querySelector('.shadow'), fxG: stage.querySelector('.fx') },
      {
        figure,
        sfx: { play() {} },    // 组件默认安静
        roam: 'free',          // 自由闲逛
        bounds,
        onEvent: (kind, detail) => onPetEvent(kind, detail),   // 独白:摸头/拎起/甩出/摔晕 → 台词反应
      },
    );
  } catch (e) { die(); console.warn('[Koda Pet] 初始化失败:', e); return null; }

  /* 点缀色跟随当前配色(官网同款:用的就是宠物的眼睛色),写进组件自己的所有 UI 根 */
  const applyAccent = () => { try {
    const f = ctl.figure;
    const sc = (f.schemes || []).find(s => (f.scheme || '').startsWith(s.id));
    const ac = (f.colors && f.colors.z) || (sc && sc.accent) || '#4d6bfe';
    stage.style.setProperty('--k-accent', ac);
    [toolsEl, wardrobeEl, typeEl, settingsEl].forEach(el => el && el.style.setProperty('--k-accent', ac));
  } catch {} };

  /* ---------- 气泡:打字机式一句话(无语音版) ----------
     官网同款节奏:标点停顿、拉丁字母加速;口型 ctl.talk() 跟着字走,默认不出声 */
  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'k-bubble';
  bubbleEl.hidden = true;
  stage.appendChild(bubbleEl);
  const placeBubble = () => {
    if (bubbleEl.hidden) return;
    const a = ctl.anchor();
    const w = bubbleEl.offsetWidth, h = bubbleEl.offsetHeight;
    const left = Math.round(Math.max(10, Math.min(a.x - w * .35, pageW() - w - 10)));
    bubbleEl.style.left = `${left}px`;
    bubbleEl.style.top = `${Math.round(Math.max(76, a.y - h - 14))}px`;
    bubbleEl.style.setProperty('--tail', `${Math.round(Math.max(18, Math.min(a.x - left, w - 18)))}px`);
  };
  let sayToken = 0;
  async function say(text, opts = {}) {
    if (dressingOn) { dressingPendingSay = { text, opts }; return; }   // 换装加载中:台词记下来,结束补播最新的那句
    const tok = ++sayToken;                  // 新台词随时可以顶掉旧的
    bubbleEl.hidden = false;
    bubbleEl.classList.remove('out', 'pop');
    void bubbleEl.offsetWidth;               // 重排:让 pop 弹出动画每次都重放(官网每句新建气泡)
    bubbleEl.classList.add('pop');
    bubbleEl.textContent = '';
    await sleep(60);                         // 等一帧,让气泡先按空文本量好尺寸弹出来
    let vi = 0;
    const anchors = opts.anchors || [];
    let af = 0;
    for (const ch of text) {
      if (tok !== sayToken) return;          // 被新台词顶掉:气泡已归新主人
      bubbleEl.textContent += ch;
      ctl.talk();                            // 口型跟着字走
      vi++;
      while (af < anchors.length && anchors[af].at <= vi) queueActs(anchors[af++].actions);   // 打到这个字,当场做
      placeBubble();
      await sleep(STEP_MS * textSteps(ch));
    }
    const holdMs = opts.hold ?? Math.min(5200, 1500 + text.length * 90);
    const holdT0 = performance.now();
    while (performance.now() - holdT0 < holdMs) {
      if (tok !== sayToken) return;
      await sleep(100);
    }
    if (tok !== sayToken) return;
    bubbleEl.classList.add('out');
    bubbleEl.classList.remove('pop');
    await sleep(240);
    if (tok !== sayToken) return;
    bubbleEl.hidden = true;
  }

  /* ---------- 「正在换衣服…」状态胶囊(官网 overlay.js setStatus 同款):
     换装开始加载即亮出;完成或失败立即移除,无退场动画;每帧跟随头部 ---------- */
  const dressingEl = document.createElement('div');
  dressingEl.className = 'k-bubble k-dressing';
  dressingEl.dataset.kind = 'wait';
  dressingEl.hidden = true;
  dressingEl.setAttribute('aria-hidden', 'true');
  dressingEl.innerHTML = '<span class="status-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4M9 6h6M9 19h6"/></svg></span>'
    + '<span class="status-text">正在换衣服…</span>';
  stage.appendChild(dressingEl);
  const placeDressing = () => {
    const a = ctl.anchor(), w = dressingEl.offsetWidth, h = dressingEl.offsetHeight;
    const left = Math.max(10, Math.min(a.x - w * .3, Math.max(10, pageW() - w - 10)));
    dressingEl.style.left = `${Math.round(left)}px`;
    dressingEl.style.top = `${Math.round(Math.max(76, a.y - h - 16))}px`;
    dressingEl.style.setProperty('--tail', `${Math.max(22, Math.min(a.x - left, w - 22))}px`);
  };
  let dressingGen = 0, dressingOn = false, dressingPendingSay = null;
  const dressingShow = () => {
    const gen = ++dressingGen;
    sayToken++;                              // 「loading」先掐掉在播的台词,状态胶囊顶上它的位置
    bubbleEl.hidden = true; bubbleEl.classList.remove('pop', 'out');
    dressingOn = true;
    dressingEl.hidden = false;
    dressingEl.classList.remove('pop');
    void dressingEl.offsetWidth;             // 重排:让 pop 入场动画每次都重放
    dressingEl.classList.add('pop');
    placeDressing();
    return gen;
  };
  const dressingEnd = gen => {               // 立即移除,无退场动画(官网同款)
    if (gen !== dressingGen) return;         // 已有更新的换装请求:旧请求的结束不作数
    dressingOn = false;
    dressingEl.hidden = true;
    dressingEl.classList.remove('pop');
    if (dressingPendingSay) {
      const pend = dressingPendingSay;
      dressingPendingSay = null;
      say(pend.text, pend.opts);
    }
  };
  const dressingFrame = () => {              // 每帧跟随头部;对话气泡在播时让位,结束自动回来
    if (!dressingOn) return;
    dressingEl.hidden = !bubbleEl.hidden;
    if (!dressingEl.hidden) placeDressing();
  };

  /* ---------- 聊天:访客自填 API Key(只存访客浏览器,直连提供商);
     人设来自站长自己的 .md(data-persona),组件只追加表演协议 ---------- */
  let openSettings = () => {}, openChat = () => {};
  const fetchT = (url, opts, ms = 30000) => { const c = new AbortController();
    const timer = setTimeout(() => c.abort(), ms);
    return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(timer)); };
  let personaText = DEFAULT_PERSONA;
  const personaReady = cfg.persona
    ? fetchT(String(new URL(String(cfg.persona), location.href)), {}, 10000)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(t => { personaText = t.trim() ? t : DEFAULT_PERSONA; })
        .catch(e => console.warn('[Koda Pet] 人设文件加载失败,用内置默认人设:', e))
    : Promise.resolve();

  /* 回复 → beats(官网 parseScript 同构):【】切段,<...> 挂成锚点(at=字序号,打字时触发) */
  const parseBeats = reply => {
    const s = String(reply || '');
    const idOf = inner => inner.split(/[,，、\s]+/).map(w => ACT_WORDS[w.trim()]).filter(Boolean);
    const beats = [];
    let cur = { actions: [], text: '', anchors: [] };
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '【') {
        const end = s.indexOf('】', i + 1);
        if (end < 0) { cur.text += s.slice(i); break; }
        if (cur.text.trim() || cur.anchors.length) beats.push(cur);
        cur = { actions: idOf(s.slice(i + 1, end)), text: '', anchors: [] };
        i = end + 1;
        continue;
      }
      if (ch === '<' || ch === '＜') {
        const close = ch === '<' ? '>' : '＞';
        const end = s.indexOf(close, i + 1);
        const inner = end < 0 ? '' : s.slice(i + 1, end);
        if (end < 0 || inner.length > 32 || /\n/.test(inner)) { cur.text += ch; i++; continue; }
        const acts2 = idOf(inner);
        if (acts2.length) cur.anchors.push({ at: cur.text.length, actions: acts2 });
        i = end + 1;
        continue;
      }
      cur.text += ch; i++;
    }
    beats.push(cur);
    /* 兼容:模型仍会把开头写成 [词]/(词)/*词*,剥掉当作动作 */
    const head = /^(?:\[|\(|（|\*)\s*([^\]\)）*]{1,8})\s*(?:\]|\)|）|\*)/;
    let m;
    while ((m = beats[0].text.match(head)) && ACT_WORDS[m[1].trim()]) {
      beats[0].actions.push(ACT_WORDS[m[1].trim()]);
      beats[0].text = beats[0].text.slice(m[0].length).trim();
    }
    return beats.filter(b => b.text.trim() || b.actions.length || b.anchors.length);
  };

  /* 官网 stepActs 同款动作队列:逐个做,每个按词表 seconds 间隔;做的时候闲逛闭嘴(holdRoam) */
  const actQ = [];
  let actQUntil = 0;
  const queueActs = ids => {
    if (!ids?.length) return;
    actQ.push(...ids);
    try { ctl.holdRoam(8); } catch { /* 控制器还没就绪 */ }
  };
  const stepActs = now => {
    if (now < actQUntil || !actQ.length) return;
    if (ctl.busy && ctl.busy()) return;   // 拖拽/空中/下蹲时不抢戏
    const a = actQ.shift();
    try { ctl.doWord(a); } catch { /* 词表外 */ }
    actQUntil = now + (VOCAB_SECONDS[a] ?? 1) * 1000;
  };
  /* 回复(可能多段)→ 逐段演出;返回干净的正文(进对话历史) */
  const playBeats = async (beats, lastHold) => {
    let full = '';
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      queueActs(b.actions);
      if (b.text) {
        full += (full ? ' ' : '') + b.text;
        await say(b.text, { hold: i === beats.length - 1 ? lastHold : 900, anchors: b.anchors });
      }
    }
    return full;
  };

  /* OpenAI 兼容 / Anthropic / Gemini 三种形状,按提供商分发(官网 llmCall 同款) */
  const readCfg = () => { try { return JSON.parse(localStorage.getItem(LLM_KEY) || 'null'); } catch { return null; } };
  const sysPrompt = () => personaText + CHAT_PROTOCOL;
  async function llmCall(cfg, history) {
    const sys = sysPrompt();
    const base = (cfg.baseUrl || LLM_DEFAULT_URLS[cfg.provider] || '').replace(/\/+$/, '');
    const model = cfg.model || LLM_DEFAULT_MODELS[cfg.provider] || '';
    if (cfg.provider === 'anthropic') {
      const r = await fetchT(base + '/v1/messages', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model, max_tokens: 400, system: sys, messages: history }) });
      if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + (t ? '：' + t.slice(0, 90) : '')); }
      const j = await r.json();
      return (j.content || []).map(c => c.text || '').join('');
    }
    if (cfg.provider === 'gemini') {
      const r = await fetchT(`${base}/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system_instruction: { parts: [{ text: sys }] },
          contents: history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })) }) });
      if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + (t ? '：' + t.slice(0, 90) : '')); }
      const j = await r.json();
      return ((j.candidates || [])[0] || { content: { parts: [] } }).content.parts.map(p => p.text || '').join('');
    }
    // OpenAI 兼容(deepseek/openai/qwen/kimi/minimax/custom)
    const r = await fetchT(base + '/chat/completions', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, ...history], max_tokens: 400, temperature: 0.8 }) });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + (t ? '：' + t.slice(0, 90) : '')); }
    const j = await r.json().catch(() => { throw new Error('响应不是 JSON'); });
    return ((j.choices || [])[0] || { message: {} }).message.content || '';
  }

  /* ---------- 设置面板(官网 pet-settings 同款):提供商与 API Key,只存本机 ---------- */
  let settingsEl = null;
  const closeSettings = () => { if (settingsEl) { settingsEl.hidden = true; settingsEl.classList.remove('open'); } toolsMuted = true; toolsUntil = 0; };
  (function buildSettings() {
    settingsEl = document.createElement('div');
    settingsEl.className = 'k-settings';
    settingsEl.hidden = true;
    settingsEl.innerHTML = '<div class="ks-head">设置<button type="button" class="ks-close" aria-label="关闭">×</button></div>'
      + '<label class="ks-row"><span>提供商</span><select class="ks-provider">'
      + LLM_PROVIDERS.map(p => `<option value="${p.id}">${p.label}</option>`).join('')
      + '</select></label>'
      + '<label class="ks-row"><span>API Key</span><input class="ks-key" type="password" autocomplete="off" placeholder="sk-…" /></label>'
      + '<label class="ks-row"><span>接口地址</span><input class="ks-url" type="text" autocomplete="off" placeholder="留空用默认地址" /></label>'
      + '<label class="ks-row"><span>模型</span><input class="ks-model" type="text" autocomplete="off" placeholder="留空用默认模型" /></label>'
      + '<p class="ks-cors" hidden>⚠ 智谱的服务器不允许浏览器直连（跨域限制）：在「接口地址」填一个你的中转地址即可（如 Cloudflare Worker 反代），或改用 DeepSeek 等支持直连的提供商。</p>'
      + '<p class="ks-note">Key 只保存在你这台设备的浏览器里(localStorage),直连你选的提供商,不会经过本站或组件作者的任何服务器。</p>'
      + '<button type="button" class="ks-save">保存</button>';
    document.body.appendChild(settingsEl);
    const $ = s => settingsEl.querySelector(s);
    const syncUrlHint = () => {
      const p = LLM_PROVIDERS.find(x => x.id === $('.ks-provider').value);
      $('.ks-url').placeholder = p && p.url ? `默认 ${p.url}` : 'https://…';
      $('.ks-model').placeholder = p && p.model ? `默认 ${p.model}` : '模型名…';
      const note = $('.ks-cors');
      if (note) note.hidden = !(p && p.cors === false);
    };
    $('.ks-provider').addEventListener('change', syncUrlHint);
    $('.ks-close').addEventListener('click', closeSettings);
    $('.ks-save').addEventListener('click', () => {
      const p = LLM_PROVIDERS.find(x => x.id === $('.ks-provider').value) || LLM_PROVIDERS[0];
      try { localStorage.setItem(LLM_KEY, JSON.stringify({ provider: p.id, apiKey: $('.ks-key').value.trim(), baseUrl: $('.ks-url').value.trim(), model: $('.ks-model').value.trim() })); } catch {}
      const save = $('.ks-save');
      save.textContent = '已保存 ✓'; save.classList.add('done');
      setTimeout(() => { save.textContent = '保存'; save.classList.remove('done'); }, 1600);
      say(pick(['记住啦，谢谢投喂~', '好，钥匙收到啦~']), { hold: 1800 });
    });
    openSettings = () => {
      const savedCfg = readCfg() || {};
      $('.ks-provider').value = LLM_PROVIDERS.some(p => p.id === savedCfg.provider) ? savedCfg.provider : 'deepseek';
      $('.ks-key').value = savedCfg.apiKey || '';
      $('.ks-url').value = savedCfg.baseUrl || '';
      $('.ks-model').value = savedCfg.model || '';
      syncUrlHint();
      settingsEl.hidden = false; settingsEl.classList.add('open');
      const r = settingsEl.getBoundingClientRect();
      settingsEl.style.left = `${Math.max(10, Math.round((pageW() - r.width) / 2))}px`;
      settingsEl.style.top = `${Math.max(70, Math.round((innerHeight - r.height) / 2))}px`;
      settingsEl.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 4);
    };
  })();

  /* ---------- 打字气泡与对话(官网 pet-type 同款) ---------- */
  let typeEl = null, chatBusy = false;
  let chatHistory = [];                       // 只存内存(16 条):刷新即忘,不碰 sessionStorage
  const closeType = () => { if (typeEl) typeEl.hidden = true; toolsMuted = true; toolsUntil = 0; };
  const saidPills = () => [...document.querySelectorAll('.k-said')];
  const fadeSaid = pill => { pill.classList.add('fading'); setTimeout(() => pill.remove(), 260); };
  const addSaid = text => {                   // 访客说的话:独立药丸挂 body,居中于她头顶(静态,数秒后淡出)
    const pill = document.createElement('div');
    pill.className = 'k-said'; pill.textContent = text;
    pill.addEventListener('click', () => fadeSaid(pill));
    document.body.appendChild(pill);
    const a = ctl.anchor();
    pill.style.left = `${Math.max(10, Math.round(Math.min(a.x - pill.offsetWidth / 2, pageW() - pill.offsetWidth - 10)))}px`;
    pill.style.top = `${Math.round(Math.max(66, a.y - pill.offsetHeight - 52))}px`;
    pill.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 3);
    const arr = saidPills();
    arr.forEach((el, i) => el.classList.toggle('older', i !== arr.length - 1));
    while (arr.length > 3) fadeSaid(arr[0]);
    setTimeout(() => { if (!chatBusy) fadeSaid(pill); }, 8000);
  };
  (function buildChatUi() {
    typeEl = document.createElement('div');
    typeEl.className = 'k-type'; typeEl.hidden = true;
    typeEl.innerHTML = '<div class="kt-wait" hidden>她正在吐泡泡，稍等一下下…</div>'
      + '<div class="kt-form"><input type="text" maxlength="300" placeholder="和她说说…" autocomplete="off" /><button type="button" class="kt-send">发送</button></div>';
    document.body.appendChild(typeEl);
    const input = typeEl.querySelector('input');
    typeEl.addEventListener('keydown', e => { if (e.key === 'Escape') { closeType(); e.stopPropagation(); } });
    input.addEventListener('keydown', e => e.stopPropagation());
    const sendChat = async () => {
      if (chatBusy) return;                  // 上一条还没回完:吞掉重复提交(回车+连点会触发两次)
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      closeType();
      chatBusy = true;
      typeEl.querySelector('.kt-wait').hidden = false;
      try {
        addSaid(text);
        const llm = readCfg();
        if (!llm || !llm.apiKey) {
          say('我还不知道去哪找大脑——先点设置，填好提供商和 API Key 呀~', { hold: 2600 });
          openSettings();
          return;
        }
        await personaReady;                  // 站长的人设 .md 可能还在路上
        chatHistory.push({ role: 'user', content: text });
        try { ctl.doWord('thinking'); } catch {}   // 等回复:思考脸
        try {
          const beats = parseBeats((await llmCall(llm, chatHistory)) || '……');
          const clean = (await playBeats(beats, 2200)) || '……';   // 逐段演出:动作排队、锚点随打字触发
          chatHistory.push({ role: 'assistant', content: clean });
          if (chatHistory.length > 16) chatHistory = chatHistory.slice(-16);
          setTimeout(() => { saidPills().forEach(fadeSaid); }, 1000);   // 回答后 1s 淡出(官网)
          const performed = beats.some(b => b.actions.length || b.anchors.length);
          if (!performed) { try { ctl.doWord('happy'); } catch {} }   // 模型没给表情才兜底,别盖掉它选的
        } catch (err) {
          say('呜…大脑断线了（' + ((err && err.message) || '未知错误') + '）。检查一下设置里的地址和钥匙~', { hold: 2600 });
          setTimeout(() => { saidPills().forEach(fadeSaid); }, 1000);
          try { ctl.doWord('sad'); } catch {}
        }
      } finally { chatBusy = false; typeEl.querySelector('.kt-wait').hidden = true; }
    };
    typeEl.querySelector('.kt-send').addEventListener('click', sendChat);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendChat(); } e.stopPropagation(); });
    openChat = () => {
      typeEl.hidden = false;
      const a = ctl.anchor(), w = typeEl.offsetWidth;
      typeEl.style.left = `${Math.round(Math.max(10, Math.min(a.x - w * .4, pageW() - w - 10)))}px`;
      typeEl.style.top = `${Math.round(Math.max(70, a.y - typeEl.offsetHeight - 40))}px`;
      typeEl.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 4);
      typeEl.querySelector('.kt-wait').hidden = !chatBusy;   // 上一条还在等回复:提示而不是沉默
      input.focus();
    };
  })();

  /* ---------- 戳一戳 → 模型回应(官网 poke 同款):单次轻点 420ms 后无新点击才触发,
     与双击换装共存;冷却 15s,忙/打字中不触发;没配置 Key 就纯本地反射,不引导不打扰 ---------- */
  let touchBusy = false, touchCoolUntil = 0, pokeTimer = 0;
  const maybeTouchSay = async () => {
    if (touchBusy || chatBusy || performance.now() < touchCoolUntil) return;
    if (!typeEl || !typeEl.hidden) return;
    const llm = readCfg();
    if (!llm || !llm.apiKey) {
      /* 没配 Key:纯本地反射——引擎已经做了表情,再补一句轻点台词 */
      touchCoolUntil = performance.now() + 15000;
      say(pick(LINES.touch.poke), { hold: 1800 });
      return;
    }
    touchBusy = true; touchCoolUntil = performance.now() + 15000;
    try {
      await personaReady;
      const hist = chatHistory.slice(-4);
      const beats = parseBeats((await llmCall(llm, [...hist, { role: 'user', content: '[touch] 用户刚才戳了你一下，用一两句话回应这个互动' }])) || '');
      await playBeats(beats, 1800);
    } catch { /* 触摸闲聊失败就算了 */ }
    touchBusy = false;
  };
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeWheel(); closeWardrobe(); closeSettings(); closeType(); } });

  /* ---------- 独白(live2d-widget 的 waifu-tips 同款思路):时段问候 + 空闲闲聊 +
     事件反应(摸头/拎起/甩出/摔晕),全部本地、不需要 API Key。
     站长可用 data-lines="…" 提供自己的 JSON,数组与内置台词合并 ----------
     live2d 的「CSS 选择器触发」类提示依赖具体站点结构,公共组件不带;
     站主想挂页面元素,可在自己的 JS 里调 window.KodaPet.say(text)。 */
  const DEFAULT_LINES = {
    greet: {
      morning: ['早上好!新的一天也要元气满满~', '早呀!我刚从屏幕边上醒过来~'],
      noon: ['中午好~记得吃午饭哦', '午安~要不要摸摸我的头,休息一下?'],
      afternoon: ['下午好~累了我陪你一会儿', '下午茶时间到啦,摸摸我充充电~'],
      evening: ['晚上好,今天也辛苦啦~', '晚上好呀~慢慢逛,别着急'],
      night: ['夜深了还在看页面呀,早点休息哦', '这么晚还没睡?那我陪你一会儿~'],
    },
    idle: [
      '我就在这儿,想聊天就戳戳我~',
      '摸摸我的头,会有惊喜哦~',
      '按住我可以拖走,甩出去我会翻跟头~',
      '双击我会换新衣服哦~',
      '无聊的话,和我聊聊天呀~',
      '今天也辛苦啦~',
      'Zzz……(打了个哈欠)',
      '这片页面挺舒服的,我就住这儿了~',
      '悄悄说:双击一下有惊喜~',
    ],
    touch: {
      pet: ['嘿嘿,好舒服~', '再摸摸嘛~', '最喜欢摸头了!', '爱心都冒出来啦~'],
      grab: ['哇!你要带我去哪儿?', '别拎我呀——好吧,抓稳了~', '起飞!'],
      throw: ['呀啊啊——', '我会飞啦!'],
      crash: ['晕了晕了……下次轻一点嘛', '眼冒金星……'],
      poke: ['戳我干嘛~', '咦?找我玩呀?', '在的在的,有什么吩咐?'],
    },
  };
  const LINES = JSON.parse(JSON.stringify(DEFAULT_LINES));
  const linesReady = cfg.lines
    ? fetchT(String(new URL(String(cfg.lines), location.href)), {}, 10000)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(j => {
          const merge = (dst, src) => { for (const k in src) {
            if (Array.isArray(src[k])) dst[k] = (dst[k] || []).concat(src[k].filter(Boolean));
            else if (src[k] && typeof src[k] === 'object') merge(dst[k] = dst[k] || {}, src[k]);
          } };
          merge(LINES, j);
        })
        .catch(e => console.warn('[Koda Pet] 台词文件加载失败,用内置默认台词:', e))
    : Promise.resolve();
  /* 台词总开关:换装加载中/正在聊天回复/打字框开着/被拎着/页面在后台时,一律闭嘴 */
  const canTalk = () => !dressingOn && !chatBusy && bubbleEl.hidden
    && (!typeEl || typeEl.hidden) && !holding && document.visibilityState === 'visible'
    && !(ctl.busy && ctl.busy());
  /* 事件反应(官网 onEvent 同款):按 kind 取台词池,各自冷却——摸头 20s、
     拎起/甩出/摔晕 30s,拖拽途中被摸的台词不会被拎起台词的冷却挡住。
     冷却存「截止时间」而非「上次触发」:默认 0 = 立即可说,别把开场头 30s 全静音 */
  const eventCool = {};
  function onPetEvent(type, detail) {
    if (type !== 'touch' || !detail) return;           // mode/arrived 等类型不接台词
    const kind = detail.kind;
    if (kind === 'poke') return;                       // 轻点走 maybeTouchSay(配了 Key 会接 LLM 回应)
    const pool = LINES.touch[kind];
    if (!pool || !pool.length) return;
    if (chatBusy || touchBusy) return;
    const now = performance.now();
    if (now < (eventCool[kind] || 0)) return;
    eventCool[kind] = now + (kind === 'pet' ? 20000 : 30000);
    say(pick(pool), { hold: 1600 });
  }

  /* ---------- 登场:从屏幕右侧外跑进来(不是从天上掉下来) ---------- */
  const b0 = bounds();
  ctl.pet.x = b0.W + 150;
  ctl.pet.facing = -1;
  ctl.holdRoam(6);
  ctl.walkTo(Math.round(b0.W * .62), true, 'enter-run');
  requestAnimationFrame(() => stage.classList.add('on'));   // 首帧画完再淡入,不闪

  /* 时段问候(live2d 同款):登场跑到位后说一句,按访客本地时间挑时段 */
  const greetPool = () => { const h = new Date().getHours();
    return h < 5 ? LINES.greet.night : h < 11 ? LINES.greet.morning
      : h < 14 ? LINES.greet.noon : h < 18 ? LINES.greet.afternoon : LINES.greet.evening; };
  setTimeout(() => { if (canTalk()) say(pick(greetPool()), { hold: 2600 }); }, 5200);
  /* 空闲独白:25s 后第一句,之后每 45~90s 一句(帧循环里检查) */
  let idleAt = 26000;

  /* ---------- 换装共用路径:衣柜/轮盘/双击都汇到这里 ----------
     官网同款:同服装换配色走 0.4s 交叉渐变;换服装是换骨架,硬切。
     restyle:280ms「下蹲再起」盖住贴图加载/上传卡顿;refresh 重传自愈上传突发丢贴图 */
  const restylePet = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = stage.querySelector('canvas');
    cv && cv.animate && cv.animate([
      { transform: 'scale(1)', transformOrigin: '50% 100%' },
      { transform: 'scale(1.03, .96)', transformOrigin: '50% 100%', offset: .35 },
      { transform: 'scale(1)', transformOrigin: '50% 100%' },
    ], { duration: 280, easing: 'ease-out' });
  };
  const applyDress = (id, fade) => {
    if (id === savedDress) return;
    const gen = dressingShow();
    restylePet();
    const p = ctl.figure.setScheme(id, fade ? { fade: .4 } : undefined);
    p.then(() => {
      dressingEnd(gen);
      applyAccent();
      setTimeout(() => ctl.figure.refresh && ctl.figure.refresh(), 150);   // 上传突发静默丢贴图的驱动自愈
    }, () => { dressingPendingSay = null; dressingEnd(gen); say('衣服还没拿到，再点一次试试。', { hold: 4000 }); });
    savedDress = id;
    try { localStorage.setItem(DRESS_KEY, id); } catch {}
    if (wardrobeEl) wardrobeEl.querySelectorAll('[data-dress]').forEach(b => b.classList.toggle('on',
      b.dataset.outfit ? b.dataset.outfit === id.split('-')[1] : b.dataset.dress === id.split('-')[0]));
  };

  /* ---------- 衣柜面板(>600px 且非粗指针):8 套配色 × 3 套服装 ---------- */
  let wardrobeEl = null;
  const placeWardrobe = () => {
    if (!wardrobeEl || wardrobeEl.hidden) return;
    const w = wardrobeEl.offsetWidth, W = pageW(), x = Math.round(ctl.pet.x);
    const left = x - 64 - w >= 8 ? x - 64 - w : x + 64;   // 先放左侧(右侧留给悬停按钮组),左边放不下再放右
    wardrobeEl.style.left = `${Math.max(8, Math.min(left, W - w - 8))}px`;
  };
  const closeWardrobe = () => { if (wardrobeEl) { wardrobeEl.hidden = true; wardrobeEl.classList.remove('open'); } toolsMuted = true; toolsUntil = 0; };
  const openWardrobe = () => {
    if (!wardrobeEl) return;
    closeWheel();
    wardrobeEl.hidden = false; wardrobeEl.classList.add('open');
    const [s0, o0] = savedDress.split('-');
    wardrobeEl.querySelectorAll('[data-dress]').forEach(b => b.classList.toggle('on', b.dataset.outfit ? b.dataset.outfit === o0 : b.dataset.dress === s0));
    placeWardrobe();
    say(pick(['要给我换个新造型吗？', '今天想让我穿哪一套？', '这件好看吗？']), { hold: 2400 });
  };
  (function buildWardrobe() {
    wardrobeEl = document.createElement('div');
    wardrobeEl.className = 'k-wardrobe'; wardrobeEl.hidden = true;
    const thumb = n => new URL(`assets/whale/thumbs/${n}.png`, base).href;
    const sw = W_SCHEMES.map(sc =>
      `<button type="button" class="kw-card" data-dress="${sc.id}" title="${sc.label}"><img src="${thumb(sc.id)}" alt="${sc.label}"><span>${sc.label}</span></button>`).join('');
    const of = W_OUTFITS.map(o => `<button type="button" data-dress="deepseek-${o.id}" data-outfit="${o.id}">${o.label}</button>`).join('');
    wardrobeEl.innerHTML = '<div class="kw-head">换装<button type="button" class="kw-close" aria-label="关闭">×</button></div>'
      + '<div class="kw-sec">配色</div><div class="kw-row kw-schemes">' + sw + '</div>'
      + '<div class="kw-sec">服装</div><div class="kw-row kw-outfits">' + of + '</div>';
    wardrobeEl.querySelector('.kw-close').addEventListener('click', closeWardrobe);
    wardrobeEl.querySelectorAll('[data-dress]').forEach(btn => btn.addEventListener('click', () => {
      /* 配色按钮保留当前服装;服装按钮保留当前配色——两个维度互不重置(官网同款) */
      const [curScheme, curOutfit] = savedDress.split('-');
      const id = btn.dataset.outfit ? `${curScheme}-${btn.dataset.outfit}` : `${btn.dataset.dress}-${curOutfit}`;
      applyDress(id, !btn.dataset.outfit);   // 换配色 0.4s 交叉渐变;换服装硬切
    }));
    stage.appendChild(wardrobeEl);
  })();
  const toggleWardrobe = () => { if (wardrobeEl.hidden) openWardrobe(); else closeWardrobe(); };

  /* ---------- 手机版换装轮盘(官网 look wheel 同款):窄屏/触屏不开面板,
     头顶亮出一排收藏形象——拨动切换,停 300ms 自动穿上,点一下立即穿 ---------- */
  const isMobileLike = () => innerWidth <= 600 || matchMedia('(pointer: coarse)').matches;
  let wheelEl = null, wheelAt = 0, wheelTimer = 0, wheelAcc = 0, wheelLastX = 0, wheelDrag = 0, wheelUntil = 0;
  const closeWheel = mute => { clearTimeout(wheelTimer); wheelTimer = 0; if (wheelEl) { wheelEl.remove(); wheelEl = null; if (mute) { toolsMuted = true; toolsUntil = 0; } } };
  const drawWheel = () => {
    if (!wheelEl) return;
    const n = wheelEl.children.length;
    /* 无限循环:每个形象按「到当前选中位的环绕最短距离」落位——转过头自动从另一端接上 */
    [...wheelEl.children].forEach((b, i) => {
      const d = ((i - wheelAt) % n + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
      const an = Math.abs(d);
      b.style.transform = `translate(-50%,-50%) translateX(${d * 54}px) scale(${Math.max(.6, 1 - .14 * an)})`;
      b.style.opacity = String([1, .55, .3, .12][an] ?? 0);
      b.style.zIndex = String(10 - an);
      b.style.pointerEvents = an > 3 ? 'none' : '';
      b.classList.toggle('on', d === 0);
    });
  };
  const placeWheel = () => {
    if (!wheelEl) return;
    const a = ctl.anchor(), w = wheelEl.offsetWidth, h = wheelEl.offsetHeight;
    wheelEl.style.left = `${Math.max(8, Math.min(Math.round(a.x - w / 2), pageW() - w - 8))}px`;
    wheelEl.style.top = `${Math.max(60, Math.round(a.y - h - 22))}px`;
  };
  const wearWheel = look => {
    clearTimeout(wheelTimer); wheelTimer = 0;
    if (look === savedDress) return;   // 已是最后一次请求:防抖(不读异步生效的 figure.scheme)
    const [nextS, nextO] = look.split('-');
    const [, curO] = savedDress.split('-');
    applyDress(look, nextO === curO);   // 同服装换配色走渐变;换服装硬切
  };
  const spinTo = i => {
    if (!wheelEl) return;
    if (i !== wheelAt) { wheelAt = i; drawWheel(); }
    wheelUntil = performance.now() + 8000;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => {    // 停 300ms 自动穿上(官网同款;点击路径走立即穿)
      const n = wheelEl ? wheelEl.children.length : 0;
      const b = wheelEl && wheelEl.children[((wheelAt % n) + n) % n];
      if (b) wearWheel(b.dataset.look);
    }, 300);
  };
  const openWheel = () => {
    closeWheel();
    if (wardrobeEl) { wardrobeEl.hidden = true; wardrobeEl.classList.remove('open'); }   // 两种换装 UI 互斥
    wheelAcc = 0; wheelDrag = 0;
    const cur = savedDress;
    wheelEl = document.createElement('div');
    wheelEl.className = 'k-wheel';
    /* 一排收藏形象 = 全部配色×服装组合(服装分组在前:先看同一套衣服的 8 个配色,再换下一套) */
    const items = [];
    const thumb = n => new URL(`assets/whale/thumbs/${n}.png`, base).href;
    W_OUTFITS.forEach(o => W_SCHEMES.forEach(s => items.push({
      look: `${s.id}-${o.id}`, label: s.label,
      th: thumb(`${s.id}-${o.id}`),
    })));
    wheelEl.style.width = `${(2 * 3 + 1) * 54}px`;   // 7 个形象的宽度(官网 WHEEL_STEP×(WHEEL_SIDE×2+1))
    items.forEach(it => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'k-wheel-item'; b.dataset.look = it.look;
      b.title = `${it.label}·${W_OUTFITS.find(o => it.look.endsWith('-' + o.id)).label}`;
      b.innerHTML = `<img draggable="false" src="${it.th}" alt="${it.label}"><span>${it.label}</span>`;
      wheelEl.appendChild(b);
    });
    stage.appendChild(wheelEl);
    wheelAt = Math.max(0, items.findIndex(it => it.look === cur));
    drawWheel(); placeWheel();
    wheelUntil = performance.now() + 8000;   // 8s 无操作自动收起(官网同款,帧循环里检查)
    say(pick(['头顶这排都是我,挑一个吧~', '拨一拨这排形象,看中哪个点哪个~']), { hold: 1600 });
    /* 触屏:按住轮盘横向拨动切换;轻点某个形象立即穿上(轮盘每次重建,监听随之挂载) */
    wheelEl.addEventListener('pointerdown', e => { wheelLastX = e.clientX; wheelDrag = 0; wheelEl.setPointerCapture(e.pointerId); });
    wheelEl.addEventListener('pointermove', e => {
      if (!wheelEl.hasPointerCapture || !wheelEl.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - wheelLastX; wheelLastX = e.clientX;
      wheelDrag += Math.abs(dx); wheelAcc += dx;
      while (Math.abs(wheelAcc) >= 54) { spinTo(wheelAt + (wheelAcc < 0 ? 1 : -1)); wheelAcc -= 54 * Math.sign(wheelAcc); }
    });
    wheelEl.addEventListener('pointerup', e => {
      if (wheelDrag >= 12) return;   // 是拨动不是点按
      /* setPointerCapture 会把 pointerup 重定向到轮盘本身:用坐标找手指下的形象 */
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const b = el && el.closest && el.closest('.k-wheel-item');
      if (!b || !wheelEl.contains(b)) return;
      /* 点按:把累计游标按最短环绕距离拨到该形象(行不跳),再穿上 */
      const n = wheelEl.children.length;
      const cur2 = ((wheelAt % n) + n) % n;
      const c = [...wheelEl.children].indexOf(b);
      wheelAt += ((c - cur2) % n + n + Math.floor(n / 2)) % n - Math.floor(n / 2);
      drawWheel();
      wearWheel(b.dataset.look);   // 穿上后轮盘保持打开,继续挑(官网同款);点外面/再点按钮收起
    });
  };

  /* ---------- 工具栏:悬停在她身边亮出(官网 stepTools 同款) ----------
     按钮集可配(data-tools="dress,dance");默认换装 + 跳舞 */
  let toolsEl = null, toolsOn = false, toolsUntil = 0, toolsMuted = false, overTools = false;
  const toolsAnim = { enter: 0, leave: 0 };
  const showTools = on => {
    if (on) {
      if (toolsEl.classList.contains('leaving')) { clearTimeout(toolsAnim.leave); toolsEl.classList.remove('leaving'); }
      if (toolsEl.classList.contains('on')) return;
      toolsEl.classList.add('on', 'entering');
      clearTimeout(toolsAnim.enter);
      toolsAnim.enter = setTimeout(() => toolsEl.classList.remove('entering'), 600);
    } else {
      if (!toolsEl.classList.contains('on') || toolsEl.classList.contains('leaving')) return;
      clearTimeout(toolsAnim.enter);
      toolsEl.classList.remove('entering');
      toolsEl.classList.add('leaving');
      toolsAnim.leave = setTimeout(() => toolsEl.classList.remove('on', 'leaving'), 160);
    }
  };
  const placeTools = () => {
    const a = ctl.anchor(), w = toolsEl.offsetWidth, h = toolsEl.offsetHeight, b = bounds();
    const top = Math.round(Math.max(80, Math.min((a.y + b.floorY) / 2 - h / 2, b.floorY - h - 10)));
    const x = Math.round(ctl.pet.x);
    const left = x + 58 + w <= b.W - 8 ? x + 58 : x - 58 - w;   // 先放右侧,放不下放左侧
    toolsEl.style.left = `${Math.max(8, Math.min(left, b.W - w - 8))}px`;
    toolsEl.style.top = `${top}px`;
    /* 弹出/折回的方向 = 指向宠物身体(按钮组在右→折回向左,在左→向右) */
    toolsEl.style.setProperty('--k-dx', left > x ? '-16px' : '16px');
  };
  let toolsOnBuilt = false;
  (function buildTools() {
    const acts = (cfg.tools === undefined
      ? ['dress', 'dance', 'chat', 'settings']
      : String(cfg.tools).split(',').map(s => s.trim()).filter(Boolean));
    if (!acts.length) return;
    const I = {   // 线性图标:T恤=换装,心电图=跳舞,气泡=聊天,滑杆=设置
      dress: '<svg viewBox="0 0 20 20"><path d="M6.6 2.6 10 4.7l3.4-2.1 4 3.4-2.4 2.2V17H5V8.2L2.6 6z"/></svg>',
      dance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-7 4 14 2-7h6"/></svg>',
      chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-4.5 3.5v-3.5H6a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z"/></svg>',
      settings: '<svg viewBox="0 0 20 20"><path d="M3 6h14M3 10h14M3 14h14"/><circle class="knob" cx="7" cy="6" r="2"/><circle class="knob" cx="13" cy="10" r="2"/><circle class="knob" cx="6" cy="14" r="2"/></svg>',
    };
    const ACT_FN = {
      dress: () => { if (isMobileLike()) openWheel(); else toggleWardrobe(); },
      dance: () => { ctl.act('dance'); say(pick(['看我跳一个~', '啦啦啦~'])); },
      chat: () => { if (typeEl && !typeEl.hidden) closeType(); else openChat(); },
      settings: () => { if (settingsEl && !settingsEl.hidden) closeSettings(); else openSettings(); },
    };
    const LABELS = { dress: '换装', dance: '跳个舞', chat: '聊聊天', settings: '设置' };
    toolsEl = document.createElement('div');
    toolsEl.className = 'k-tools';
    toolsEl.innerHTML = acts.map(act => I[act]
      ? `<button type="button" class="k-btn" data-act="${act}" aria-label="${LABELS[act] || act}" title="${LABELS[act] || act}">${I[act]}</button>`
      : '').join('');
    toolsEl.addEventListener('pointerenter', () => { overTools = true; });
    toolsEl.addEventListener('pointerleave', () => { overTools = false; });
    toolsEl.addEventListener('click', e => {
      const btn = e.target.closest('.k-btn');
      if (!btn) return;
      const fn = ACT_FN[btn.dataset.act];
      if (fn) fn();
    });
    [...toolsEl.children].forEach((b, i) => b.style.setProperty('--i', String(i)));   // 官网 stagger:逐个弹出
    /* 挂 body 不挂舞台:舞台带着 WebGL 画布,合成层里画 svg 偶发出碎块伪影 */
    toolsEl.style.zIndex = String((cfg.z > 0 ? Math.floor(cfg.z) : 9999) + 2);
    document.body.appendChild(toolsEl);
    toolsOnBuilt = true;
  })();

  /* ---------- 双击她 = 循环换装(maid → cape → crew,保持配色) ----------
     两次快速轻点(松手 <400ms、位移 <20px),不与任何 UI 冲突 */
  let lastTap = null, tapMark = null;
  const cycleOutfit = () => {
    const [sc, cur] = String(savedDress).split('-');
    const next = OUTFITS[(OUTFITS.indexOf(cur) + 1) % OUTFITS.length] || 'maid';
    applyDress(`${sc}-${next}`, false);
  };

  /* ---------- 指针:client 坐标即舞台坐标(舞台与视口重合),全部交给引擎 ----------
     命中她才接手:preventDefault 压掉浏览器默认拖选;不命中时引擎自己忽略,
     宿主页的点击/悬停零影响。悬停光标跟随引擎返回值(grab/hand…) */
  const pt = e => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  let cursorSet = false, holding = false, swallowClick = false, lastPt = { x: 0, y: 0, t: 0 };
  addEventListener('pointerdown', e => {
    swallowClick = false;
    /* 按钮与面板就贴在她身侧,按下点常落进她的命中范围——不排除的话按下会被当成摸她,
       click 被吞掉,按钮就"按了没反应" */
    if (e.target.closest && e.target.closest('.k-btn, .k-wardrobe, .k-wheel, .k-type, .k-settings, .k-said')) return;
    const hit = !!ctl.pointerDown(pt(e));
    if (!hit) {
      /* 没点中她:衣柜/轮盘开着就收起(官网同款;点她身上不收,归双击换装逻辑) */
      if (wardrobeEl && !wardrobeEl.hidden) closeWardrobe();
      if (wheelEl) closeWheel(false);
      return;
    }
    holding = true;
    tapMark = { t: e.timeStamp, x: e.clientX, y: e.clientY };   // 快速轻点判定用(官网 poke 同款)
    if (e.pointerType !== 'mouse') toolsUntil = performance.now() + 4000;   // 触屏:点她一下亮出按钮组
    swallowClick = true;                                   // 这次按下产生的 click 归她,不吃宿主页
    e.preventDefault();
    document.documentElement.classList.add(GRAB_CLASS);    // 双保险:拖拽期间整页禁选
  }, true);
  /* 她站在链接/卡片前面时点她:click 会落在身下元素上,这里整口吞掉,不触发宿主页跳转 */
  addEventListener('click', e => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('pointermove', e => {
    lastPt = pt(e);
    const cur = ctl.pointerMove(lastPt);
    if (cur) { document.body.style.cursor = cur; cursorSet = true; toolsUntil = performance.now() + 800; }
    else if (cursorSet) { document.body.style.cursor = ''; cursorSet = false; }
  }, true);
  const releaseAt = p => {
    /* 快速轻点(≤400ms、位移<20px):一击 420ms 后补戳一戳回应,两击 = 双击换装;
       拖拽/甩出的慢释放不算轻点,不触发任何台词(官网 poke 同款判定) */
    const quick = !!(tapMark && p.t - tapMark.t < 400 && Math.hypot(p.x - tapMark.x, p.y - tapMark.y) < 14);
    tapMark = null;
    if (quick && lastTap && p.t - lastTap.t < 400 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 20) {
      lastTap = null;
      clearTimeout(pokeTimer);
      cycleOutfit();
    } else if (quick) {
      lastTap = { t: p.t, x: p.x, y: p.y };
      clearTimeout(pokeTimer);
      pokeTimer = setTimeout(maybeTouchSay, 420);
    } else {
      lastTap = null;
      clearTimeout(pokeTimer);
    }
    holding = false;
    document.documentElement.classList.remove(GRAB_CLASS);
    ctl.pointerUp(p);
    if (cursorSet) { document.body.style.cursor = ''; cursorSet = false; }
  };
  /* 手机:按住她期间拦截触摸滚动——否则浏览器判定为滚屏手势立刻发 pointercancel,
     拖拽被取消,永远攒不出抛掷速度。松手后恢复滚动 */
  document.addEventListener('touchmove', e => { if (holding) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (holding) e.preventDefault(); });   // 长按不弹系统菜单
  addEventListener('pointerup', e => (holding ? releaseAt(pt(e)) : ctl.pointerUp(pt(e))), true);
  addEventListener('pointercancel', e => (holding ? releaseAt(pt(e)) : ctl.pointerUp(pt(e))), true);
  /* 拖着她把光标移出窗口:视作松手,避免卡在拖拽态 */
  document.documentElement.addEventListener('pointerleave', () => {
    ctl.pointerLeave();
    if (holding) releaseAt(lastPt);
  });

  /* ---------- 帧循环:引擎不自带,宿主负责驱动(作品集同款) ----------
     dt 封顶 50ms:标签页切走时 rAF 停摆,回来一瞬间时间差不会把物理推爆炸 */
  let last = 0, lastFrameAt = 0;
  const frame = t => {
    const dt = Math.min(.05, (t - last) / 1000 || 0);
    last = t;
    lastFrameAt = t;
    ctl.step(dt);
    ctl.render();
    placeBubble();
    dressingFrame();
    placeWheel();
    placeWardrobe();   // 每帧跟随(官网同款):窗口缩放/她走动时面板不脱位
    stepActs(t);       // 聊天回复里的动作队列:逐个做,按词表 seconds 间隔
    /* 空闲独白:到点且她闲着就说一句,然后随机推后 45~90s */
    if (t > idleAt && canTalk()) {
      idleAt = performance.now() + 45000 + Math.random() * 45000;
      say(pick(LINES.idle), { hold: 2400 });
    }
    if (wheelEl && performance.now() > wheelUntil) closeWheel(true);   // 轮盘 8s 无操作收起
    /* 工具栏逐帧决策(官网 stepTools 同款):光标在她身上/按钮上时亮出,离开 0.8s 折起;
       被拎起/甩出/蹲下(busy)时不出现;指针在按钮上时冻结位置,离开后滑回身侧 */
    if (toolsOnBuilt) {
      const overRect = (el, pad) => {
        if (!el || el.hidden) return false;
        const r = el.getBoundingClientRect();
        return !!lastPt && lastPt.x >= r.left - pad && lastPt.x <= r.right + pad && lastPt.y >= r.top - pad && lastPt.y <= r.bottom + pad;
      };
      const frozen = overTools || !!(lastPt && overRect(toolsEl, 24));
      const near = frozen || !!(lastPt && ctl.hitPet && ctl.hitPet(lastPt));
      if (!near) toolsMuted = false;
      if (near && !toolsMuted) toolsUntil = performance.now() + 800;
      const show = !holding && performance.now() < toolsUntil && !(ctl.busy && ctl.busy());
      if (show !== toolsOn) { toolsOn = show; showTools(show); }
      if (show && !frozen) placeTools();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  /* GPU 上下文被系统重置(省电/驱动复位)时贴图丢失:恢复后整套重传,免刷新自愈 */
  stage.addEventListener('webglcontextrestored', () => {
    setTimeout(() => {
      const gen = dressingShow();
      try { ctl.figure.setScheme(ctl.figure.scheme).then(() => dressingEnd(gen), () => dressingEnd(gen)); }
      catch { dressingEnd(gen); }
    }, 200);
  }, true);

  applyAccent();
  return ctl;
}

/* ---------- 宿主调节时机:等页面 load 后的空闲再启动,不抢首屏 ----------
   requestIdleCallback 兜底 3s 超时(低帧率页面的 idle 可能长时间不来);
   页面在后台时定时器被节流,idle 挂到分钟级——定时兜底 4s */
function idle(fn) {
  if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 3000 });
  else setTimeout(fn, 1200);
}
let started = false;
const go = () => { if (!started && !window.__kodaPetManual && !skip()) { started = true; idle(() => init(window.__kodaPetCfg || {})); } };
if (document.readyState === 'complete') go();
else { addEventListener('load', go, { once: true }); setTimeout(go, 4000); }   // load 一直不来(慢外链)也兜底

/* 暴露极小的公共面:自动启动之外,允许宿主手动提前/延后或传配置 */
window.KodaPet = {
  init,
  get ctl() { return ctl; },
  setOutfit(id) {
    if (!ctl || !ctl.figure) return Promise.reject(new Error('not ready'));
    return ctl.figure.setScheme(id);
  },
};
