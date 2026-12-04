/*! 大肥鱼(DaFeiYu)v1.1.0 — 一行代码的网页桌面宠物,支持双宠同屏(引擎 AGPL-3.0,魔改自 Coopanion)
 *  用法:
 *    <script src="https://fastly.jsdelivr.net/gh/Koda987/DaFeiYu@main/dist/autoload.js"></script>
 *  可选属性:
 *    data-pets="whale"            出哪几只:whale(鲸鱼「大肥鱼」,默认)/ kitten(哈基米)/
 *                 whale,kitten(两只同屏,问候与独白自动错峰)
 *    data-outfit="deepseek-maid"  鲸鱼初始装扮 <配色>-<服装>(maid / cape / crew;配色:
 *                 deepseek chatgpt claude gemini harness kimi minimax qwen)
 *    data-kitten-scheme="original" 哈基米初始配色(original deepseek gemini claude chatgpt;无服装轴)
 *    data-scale="1"               整体缩放旋钮
 *    data-z="9999"                舞台 z-index
 *    data-tools="dress,dance,chat,settings"  悬停按钮组(默认这四枚;空串=不显示按钮组)
 *    data-persona="./my-pet.md"   鲸鱼聊天人设(站长自己写的 .md;不填用内置默认人设)
 *    data-persona-kitten="…"      哈基米聊天人设(不填用内置猫娘默认人设)
 *    data-lines="./my-lines.json" 独白台词(时段问候/空闲闲聊/摸头拖拽反应;不填用内置默认,
 *                                 格式见 docs/lines.example.json,数组会与内置合并)
 *    data-manual                  不自动启动,宿主自行调 window.KodaPet.init(cfg)
 *  授权与美术出处见包内 README.md(鲸鱼原设「溟月」@上善无形,哈基米原设 ZipZipPipe;
 *  贴图均不在 AGPL 内,与各品牌无关联) */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || !me.src) { console.warn('[Koda Pet] autoload.js 需要以 <script src=…> 方式引入'); return; }
  if (window.__kodaPetLoaded) return;           // 重复引入只跑一份
  window.__kodaPetLoaded = true;

  /* 与引擎一致的跳过条件:减弱动效、无 WebGL 直接什么都不注入 */
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;
  } catch (e) { return; }

  var src = me.src;
  var base = src.slice(0, src.lastIndexOf('/') + 1);   // 资源根:与 jsDelivr 路径固定绑定

  /* 舞台壳样式:定位/拖拽禁选 + 粒子配色(引擎 createPet 不自带,作品集由站点 CSS 提供,
     组件版随身携带;CSS 变量收在舞台作用域内,不碰宿主页 :root;.eye 用鲸鱼蓝,与作品集一致)
     .k- 前缀的 UI(气泡/工具栏/衣柜/轮盘)同样全部作用域化。 */
  var style = document.createElement('style');
  style.textContent = [
    /* ---- 舞台与粒子 ---- */
    '[id^=koda-pet-stage]{position:fixed;top:0;left:0;z-index:9999;pointer-events:none;overflow:visible;' +
      'opacity:0;transition:opacity .18s ease-out;' +
      '--k-accent:#4d6bfe;--k-ink:#322f3d;--k-bg:#fff;--k-text:#1d1d1f;--k-text3:#86868b;' +
      '--k-hairline:#e8e8ed;--k-ghost:#f3f1fe;' +
      '--k-shadow:rgba(27,22,38,.12);--k-tear:#5aaef0;--k-heart:#f0567a;--k-dust:#a39db0;--k-eye:#4d6bfe}',
    '[id^=koda-pet-stage].on{opacity:1}',
    '[id^=koda-pet-stage] .shadow{fill:#1d2340;opacity:.16}',
    '[id^=koda-pet-stage] .p-heart{stroke:var(--k-heart);fill:#ffd0df}',
    '[id^=koda-pet-stage] .p-dust{stroke:var(--k-dust)}',
    '[id^=koda-pet-stage] .eye{stroke:var(--k-eye)}',
    '[id^=koda-pet-stage] .tearf{fill:var(--k-tear)}',
    '[id^=koda-pet-stage] svg.kit{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible}',
    'html.koda-pet-grab,html.koda-pet-grab *{user-select:none!important;-webkit-user-select:none!important}',
    /* ---- 说话气泡(官网 pet-bubble 同款) ---- */
    '[id^=koda-pet-stage] .k-bubble{position:absolute;z-index:2;width:max-content;min-width:46px;' +
      'max-width:min(300px,calc(100vw - 20px));min-height:1.55em;padding:10px 14px;border-radius:18px;' +
      'background:var(--k-bg);border:2.5px solid var(--k-ink);box-shadow:0 8px 22px rgba(0,0,0,.16);' +
      'font:14.5px/1.55 system-ui,sans-serif;color:var(--k-text);pointer-events:none;' +
      'transform-origin:var(--tail,50%) calc(100% + 10px)}',
    '[id^=koda-pet-stage] .k-bubble.pop{animation:kPopIn .26s cubic-bezier(.3,1.5,.5,1)}',
    '@keyframes kPopIn{from{transform:scale(.5);opacity:0}}',
    '[id^=koda-pet-stage] .k-bubble.out{animation:kBubbleOut .22s ease both}',
    '@keyframes kBubbleOut{to{transform:translateY(4px) scale(.96);opacity:0}}',
    '[id^=koda-pet-stage] .k-bubble::after{content:"";position:absolute;left:var(--tail,40px);bottom:-7px;' +
      'width:12px;height:12px;background:var(--k-bg);border-right:2.5px solid var(--k-ink);' +
      'border-bottom:2.5px solid var(--k-ink);transform:rotate(45deg)}',
    /* ---- 「正在换衣服…」状态胶囊(官网 pet-dressing 同款) ---- */
    '[id^=koda-pet-stage] .k-dressing{display:flex;align-items:center;gap:6px;max-width:min(220px,calc(100vw - 20px));' +
      'min-width:0;min-height:0;padding:6px 10px;font-size:12.5px;line-height:1.4;user-select:none;transition:opacity .2s}',
    '[id^=koda-pet-stage] .k-dressing[hidden]{display:none}',
    '[id^=koda-pet-stage] .k-dressing .status-icon{display:flex;flex:none;color:color-mix(in srgb,var(--k-accent) 78%,var(--k-ink))}',
    '[id^=koda-pet-stage] .k-dressing .status-icon svg{width:14px;height:14px;overflow:visible;display:block}' +
      '[id^=koda-pet-stage] .k-dressing .status-icon svg *{transform-box:fill-box;transform-origin:center}',
    '[id^=koda-pet-stage] .k-dressing .status-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '[id^=koda-pet-stage] .k-dressing.pop{animation:kStatusIn .24s cubic-bezier(.3,1.4,.5,1)}',
    '@keyframes kStatusIn{from{transform:translateY(3px) scale(.92);opacity:0}}',
    '[id^=koda-pet-stage] .k-dressing[data-kind="wait"] .status-icon svg{animation:kStatusWait 2.8s ease-in-out infinite}',
    '@keyframes kStatusWait{0%,30%{transform:rotate(0)}60%,100%{transform:rotate(180deg)}}',
    /* ---- 悬停工具栏(官网 pet-tools/pt-btn 同款;组件 4 键竖着一列,不再是原站 6 键的两列三行) ---- */
    '.k-tools{position:fixed;display:grid;gap:8px;' +
      'pointer-events:none;font-family:system-ui,sans-serif;' +
      '--k-accent:#4d6bfe;--k-ink:#322f3d;--k-bg:#fff;--k-text:#1d1d1f}',
    '.k-tools.on{pointer-events:auto}.k-tools.leaving{pointer-events:none}',
    '.k-btn{position:relative;width:34px;height:34px;border-radius:50%;border:2px solid var(--k-ink);' +
      'background:var(--k-bg);box-shadow:0 6px 16px rgba(0,0,0,.14);display:grid;place-items:center;' +
      'cursor:pointer;color:var(--k-text);transition:color .15s,border-color .15s;padding:0;opacity:0}',
    '.k-tools.on .k-btn{opacity:1}',
    '.k-tools.entering .k-btn{animation:kIn .28s cubic-bezier(.3,1.5,.5,1) backwards;animation-delay:calc(var(--i)*22ms)}',
    '.k-tools.leaving .k-btn{animation:kOut .16s ease-in forwards}',
    '@keyframes kIn{from{transform:translateX(var(--k-dx,0)) scale(.3);opacity:0}}',
    '@keyframes kOut{to{transform:translateX(var(--k-dx,0)) scale(.4);opacity:0}}',
    '.k-btn:hover{color:var(--k-accent);border-color:var(--k-accent)}',
    '.k-btn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.6;' +
      'stroke-linecap:round;stroke-linejoin:round;display:block}',
    /* ---- 衣柜面板(官网 pet-wardrobe 同款;配色=配色跟随宠物眼睛色,默认鲸鱼蓝 #4d6bfe) ---- */
    '[id^=koda-pet-stage] .k-wardrobe{position:absolute;bottom:30px;z-index:5;width:min(92vw,300px);' +
      'padding:14px 16px 16px;background:rgba(251,251,251,.96);border:1px solid #e8e8ed;border-radius:16px;' +
      'box-shadow:0 18px 44px rgba(27,26,30,.16);transform:translateY(8px);opacity:0;' +
      'transition:opacity .22s ease,transform .25s cubic-bezier(.2,.8,.2,1);pointer-events:auto;' +
      'font-family:system-ui,sans-serif;color:#1d1d1f;--k-text3:#86868b;' +
      '--k-hairline:#e8e8ed;--k-ghost:#f3f1fe;--k-ink:#322f3d;--k-bg:#fff;--k-accent:#4d6bfe;--k-accent2:#1a4fa0}',
    '[id^=koda-pet-stage] .k-wardrobe.open{opacity:1;transform:translateY(0)}',
    '[id^=koda-pet-stage] .k-wardrobe[hidden]{display:none}',
    '[id^=koda-pet-stage] .kw-head{display:flex;align-items:center;justify-content:space-between;' +
      'font-weight:600;font-size:14px}',
    '[id^=koda-pet-stage] .kw-close{border:0;background:none;font-size:18px;color:var(--k-text3);cursor:pointer;padding:0 2px}',
    '[id^=koda-pet-stage] .kw-sec{font-weight:600;font-size:10px;line-height:1;letter-spacing:.18em;' +
      'color:var(--k-text3);margin:10px 0 8px}',
    '[id^=koda-pet-stage] .kw-row{display:flex;flex-wrap:wrap;gap:6px}',
    '[id^=koda-pet-stage] .kw-row button{padding:6px 10px;border-radius:10px;border:1px solid var(--k-hairline);' +
      'background:var(--k-bg);font-size:12px;cursor:pointer;color:var(--k-text);transition:transform .15s,color .15s,border-color .15s}',
    '[id^=koda-pet-stage] .kw-row button:hover{transform:translateY(-1px);border-color:var(--k-accent2,#1a4fa0);color:#1d1d1f}',
    '[id^=koda-pet-stage] .kw-row button.on{border-color:var(--k-accent2,#1a4fa0);color:var(--k-accent2,#1a4fa0);background:var(--k-ghost)}',
    '[id^=koda-pet-stage] .kw-row.kw-schemes{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}',
    '[id^=koda-pet-stage] .kw-row.kw-outfits{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}',
    '[id^=koda-pet-stage] .kw-card{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px!important}',
    '[id^=koda-pet-stage] .kw-card img{width:52px;height:52px;border-radius:10px;display:block;background:#f4f2ee}',
    '[id^=koda-pet-stage] .kw-card span{font-size:10px;line-height:1.25;text-align:center}',
    '[id^=koda-pet-stage] .kw-card.on img{box-shadow:0 0 0 2px var(--k-accent2,#1a4fa0),0 4px 12px rgba(27,26,30,.14)}',
    /* ---- 手机换装轮盘(官网 pet-wheel 同款) ---- */
    '[id^=koda-pet-stage] .k-wheel{position:absolute;z-index:6;height:66px;display:flex;align-items:center;' +
      'justify-content:center;pointer-events:auto;touch-action:none}',
    '[id^=koda-pet-stage] .k-wheel-item{position:absolute;left:50%;top:50%;width:48px;height:48px;border-radius:50%;' +
      'border:2px solid #322f3d;background:#fff;box-shadow:0 6px 16px rgba(0,0,0,.14);padding:0;cursor:pointer;' +
      'overflow:hidden;transition:transform .16s ease,opacity .16s ease}',
    '[id^=koda-pet-stage] .k-wheel-item img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}',
    '[id^=koda-pet-stage] .k-wheel-item span{position:absolute;left:0;right:0;bottom:0;font:600 9px/1.4 system-ui,sans-serif;' +
      'color:#fff;background:rgba(27,26,30,.55);pointer-events:none}',
    /* ---- 打字气泡(官网 pet-type 同款) ---- */
    '.k-type{position:fixed;z-index:9500;background:rgba(255,255,255,.98);border:1px solid rgba(27,26,30,.12);--k-accent2:#1a4fa0;' +
      'border-radius:14px;box-shadow:0 10px 30px rgba(27,26,30,.2);padding:8px;pointer-events:auto;' +
      'font-family:system-ui,sans-serif;animation:kPop .2s}',
    '.k-type[hidden]{display:none}',
    '.kt-wait{font-size:11px;color:#8a857e;padding:0 2px 7px}',
    '.kt-form{display:flex;gap:6px}',
    '.kt-form input{width:216px;height:32px;border:1px solid rgba(27,26,30,.16);border-radius:10px;' +
      'padding:0 10px;font-size:13px;color:#2b2723;background:#fff;outline:none}',
    '.kt-form input:focus{border-color:var(--k-accent2,#1a4fa0)}',
    '.kt-form button{height:32px;padding:0 14px;border:0;border-radius:10px;background:var(--k-accent2,#1a4fa0);color:#fff;' +
      'font-size:12px;font-weight:600;cursor:pointer}',
    /* ---- 访客说话的药丸(官网 pet-said 同款,静态放置、点击/超时淡出) ---- */
    '.k-said{position:fixed;z-index:9490;max-width:min(320px,calc(100vw - 20px));padding:10px 14px;' +
      'border-radius:18px;background:#e6e9e7;color:#1f2221;font:13.5px/1.5 system-ui,sans-serif;' +
      'box-shadow:0 6px 18px rgba(27,26,30,.12);cursor:pointer;opacity:1;transition:opacity .25s;animation:kPop .2s}',
    '.k-said.older{opacity:.62}',
    '.k-said.fading{opacity:0;pointer-events:none}',
    /* ---- 设置面板(官网 pet-settings 同款) ---- */
    '.k-settings{position:fixed;z-index:9500;width:min(340px,calc(100vw - 24px));background:rgba(255,255,255,.97);--k-accent2:#1a4fa0;' +
      'border:1px solid rgba(27,26,30,.12);border-radius:16px;box-shadow:0 18px 50px rgba(27,26,30,.22);' +
      'padding:16px 18px 18px;pointer-events:auto;font-family:system-ui,sans-serif;animation:kPop .22s}',
    '.k-settings[hidden]{display:none}',
    '.ks-head{font:600 14px/1 system-ui,sans-serif;color:#2b2723;display:flex;justify-content:space-between;' +
      'align-items:center;margin:0 0 12px}',
    '.ks-close{border:0;background:none;font-size:18px;line-height:1;color:#8a857e;cursor:pointer;padding:2px 4px}',
    '.ks-close:hover{color:#2b2723}',
    '.ks-row{display:grid;grid-template-columns:58px 1fr;align-items:center;gap:10px;margin:10px 0}',
    '.ks-row span{font-size:12px;color:#6b665f}',
    '.ks-row select,.ks-row input{height:34px;border:1px solid rgba(27,26,30,.16);border-radius:9px;padding:0 10px;' +
      'font-size:13px;color:#2b2723;background:#fff;outline:none;min-width:0;width:100%;box-sizing:border-box}',
    '.ks-row select:focus,.ks-row input:focus{border-color:var(--k-accent2,#1a4fa0)}',
    '.ks-cors{font-size:11px;line-height:1.5;color:#b3541e;margin:6px 0 0}',
    '.ks-note{font-size:11px;line-height:1.5;color:#8a857e;margin:8px 0 10px}',
    '.ks-save{width:100%;height:36px;border:0;border-radius:10px;background:var(--k-accent2,#1a4fa0);color:#fff;font-size:13px;' +
      'font-weight:600;cursor:pointer}',
    '.ks-save.done{background:#2e9e5b}',
    '@keyframes kPop{from{transform:scale(.94);opacity:.6}}',
  ].join('');
  (document.head || document.documentElement).appendChild(style);

  var d = me.dataset;
  if (d.manual) window.__kodaPetManual = true;   // 不自动启动,宿主自己调 window.KodaPet.init()
  window.__kodaPetCfg = {
    base: base,
    pets: d.pets ? d.pets.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : undefined,
    outfit: d.outfit,
    kittenScheme: d.kittenScheme,
    scale: d.scale ? parseFloat(d.scale) : undefined,
    z: d.z ? parseInt(d.z, 10) : undefined,
    tools: d.tools,
    persona: d.persona,
    personaKitten: d.personaKitten,
    lines: d.lines,
  };

  console.log(
    '%c 大肥鱼 %c鲸鱼女仆「大肥鱼」+ 哈基米 · 引擎魔改自 Coopanion(AGPL-3.0)· 原设「溟月」@上善无形 / ZipZipPipe · 贴图不在 AGPL 内,与各品牌无关联 · github.com/Koda987/DaFeiYu',
    'padding:4px 8px;background:var(--k-accent2,#1a4fa0);color:#fff;border-radius:4px;font-weight:bold', 'color:#888',
  );

  /* 动态 import 拉起引擎;模块自带「load 后空闲启动」调度,这里只管把配置递过去 */
  import(base + 'pet-engine.js').catch(function (e) {
    console.warn('[Koda Pet] 引擎加载失败:', e);
  });
})();
