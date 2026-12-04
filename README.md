# 大肥鱼(DaFeiYu)

一行代码,给任何网页加上一两只会在页面底部散步的桌面宠物——鲸鱼女仆「大肥鱼」与猫娘「哈基米」:可摸头(蹭一蹭冒爱心)、按住拖拽、甩出去翻滚落地、换装/换配色、闲聊。WebGL/SVG 渲染,行为引擎魔改自开源项目 [Coopanion](https://github.com/Pal-AI-Lab/Coopanion)。

## 接入

不用 npm,直接引用本仓库(jsDelivr 自动镜像 GitHub 文件;推荐固定到 tag,内容不可变、缓存即时):

```html
<script src="https://fastly.jsdelivr.net/gh/Koda987/DaFeiYu@v1.1.1/dist/autoload.js"></script>
```

追新可改用分支引用 `@main`(更新即时,但 jsDelivr 对分支内容有最长 12 小时缓存)。发布到 npm 后,也可以用 npm 路径(两者效果相同):

```html
<script src="https://fastly.jsdelivr.net/npm/koda-pet@1/dist/autoload.js"></script>
```

放 `</body>` 前即可。就这样——舞台 DOM、样式、引擎、贴图全部自动按需加载,初始只拉取当前装扮约 2MB 贴图。

> 体积说明:仓库快照约 39MB(双宠全套贴图),在 jsDelivr `/gh/` 的 50MB 快照上限之内;页面实际按需加载,首访只拉当前装扮。

### 可选配置(同名 `data-*` 属性)

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| `data-pets` | `whale` | 出哪几只:`whale`(鲸鱼「大肥鱼」)/ `kitten`(猫娘「哈基米」)/ `whale,kitten`(两只同屏,问候与独白自动错峰) |
| `data-outfit` | `deepseek-maid` | 鲸鱼初始装扮,`<配色>-<服装>`。配色:`deepseek` `chatgpt` `claude` `gemini` `harness` `kimi` `minimax` `qwen`;服装:`maid`(女仆装)`cape`(冬装)`crew`(麦香鱼) |
| `data-kitten-scheme` | `original` | 哈基米初始配色:`original` `deepseek` `gemini` `claude` `chatgpt`(哈基米无服装轴) |
| `data-scale` | `1` | 整体缩放旋钮(大屏/窄屏另有自适应) |
| `data-z` | `9999` | 舞台 z-index(不要开到 2147483647,会压住页面弹窗) |
| `data-tools` | `dress,dance,chat,settings` | 悬停按钮组。`dress` 换装(桌面开衣柜面板,窄屏/触屏是头顶轮盘)、`dance` 跳个舞、`chat` 聊聊天、`settings` 设置;逗号分隔可任选,空串关闭按钮组 |
| `data-persona` | (内置默认) | 鲸鱼聊天人设:指向你自己写的 .md 文件(相对页面地址),内容原样进 system 提示词。表情/动作不用你写——组件自动追加「表演协议」 |
| `data-persona-kitten` | (内置猫娘人设) | 哈基米聊天人设,格式同上 |
| `data-lines` | (内置默认) | 独白台词 JSON(两只通用,数组与内置合并),格式见 `docs/lines.example.json` |

示例:

```html
<script src="https://fastly.jsdelivr.net/gh/Koda987/DaFeiYu@v1.1.1/dist/autoload.js"
        data-pets="whale,kitten" data-outfit="claude-cape" data-persona="./my-pet.md"></script>
```

> 缓存提示:`@main` 这类分支引用,jsDelivr 有最长 12 小时缓存,且每次都受 50MB 快照上限约束;固定 tag(`@v1.1.1`)则内容不可变、发布即时。发新版流程:改代码 → `npm run build` → commit → 打 tag 推送。

### 交互

- **按钮组**:光标移到她身边自动亮出(0.8s 不动收起,触屏点她一下亮出)
  - **换装**:桌面打开衣柜面板(8 套配色 × 3 套服装,预览图选择);窄屏/触屏在她头顶亮出轮盘,拨动选择、停 300ms 自动穿上、点一下立即穿
  - **跳个舞**:来一段舞步
  - **聊聊天**:头顶弹打字气泡,和访客对话(见下)
  - **设置**:填 LLM 提供商与 API Key(见下)
- **摸头**:光标在她身上蹭一会儿,冒爱心;配好 Key 后轻点她,她还会回你一句(冷却 15s)
- **拖拽**:按住拖走,松手有惯性,甩出去会翻滚落地(摔晕了会转圈圈)
- **双击**:循环换装(maid → cape → crew,保持配色)
- 她只对点在自己身上的指针事件接手(引擎命中测试),宿主页面的点击、悬停、链接零影响

### 聊天与人设

- **访客自填 Key**:第一次点「聊聊天」会引导打开设置,选提供商(DeepSeek / OpenAI / Anthropic / Gemini / 千问 / Kimi / MiniMax / 智谱 / 自定义)、填 API Key。Key **只存访客自己浏览器的 localStorage**,请求从访客浏览器**直连所选提供商**,不经过站主或组件作者的任何服务器。
- **站长写人设**:在网站目录下放一个 .md(参考 `docs/persona.example.md`),写清角色名、性格、站点背景,然后用 `data-persona="./my-pet.md"` 指向它。内容会原样进入 system 提示词;组件会自动追加一份「表演协议」,教模型用 `【开心】` `<点头>` 这类标记驱动她的表情与动作——你只管写人设,不用学标记语法。
- 不提供 `data-persona` 时使用内置的通用小鲸鱼人设,聊天开箱即用。
- 对话历史只存内存(16 条),刷新即清;单击页面上的说话药丸可立即收起。

### 独白(live2d-widget 的 waifu-tips 同款)

她会在合适的时机自己说话,全部本地触发、不需要 API Key:

- **时段问候**:登场后按访客本地时间说一句(清晨/上午/中午/下午/晚上/深夜)
- **空闲闲聊**:没有互动时每 45~90 秒说一句,页面切到后台自动闭嘴
- **事件反应**:被摸头、被拎起、被甩出去、摔晕、被轻点,各有台词(25s 冷却);轻点在配好 Key 后会升级为 LLM 回应

想换成自己的台词,放一个 JSON(`docs/lines.example.json` 有完整格式),用 `data-lines="./my-lines.json"` 指向它——数组会与内置台词**合并**,你只需写想追加的句子。live2d 那种「CSS 选择器触发」的提示依赖具体站点结构,公共组件不带;想挂页面元素,可以在自己的 JS 里调 `window.KodaPet.say(text)`。

### 双宠同屏

`data-pets="whale,kitten"` 时两只一起登场:各自散步、各自被摸头/拖拽/轻点(引擎按命中路由,互不打架),问候与独白自动错峰(不同时开口),换装存档、聊天人设与历史也各存各的。哈基米无服装轴,双击她是循环换配色;桌面版「换装」面板只显示配色行。

两只共用一个 `data-scale` / `data-z` / `data-lines`;聊天人设可以各写一份(`data-persona` + `data-persona-kitten`),不写则用内置默认(鲸鱼:活泼女仆;哈基米:爱撒娇的小傲娇猫娘)。

### 自动跳过的场合

- 访客系统开了"减弱动态效果"(`prefers-reduced-motion`)
- 浏览器不支持 WebGL

这两种情况下不注入任何 DOM、不发任何请求,页面完全如常。

### 手动初始化

不想自动启动的话,给 script 标签加 `data-manual` 并自行调用(或需要传更复杂的配置):

```html
<script src="…/dist/autoload.js"></script>
<script>
  window.KodaPet.init({ base: 'https://fastly.jsdelivr.net/gh/Koda987/DaFeiYu@v1.1.1/dist/', outfit: 'kimi-maid', scale: 1.2 });
</script>
```

`window.KodaPet` 还暴露 `ctl`(引擎控制器,见 Coopanion 的 kit API)与 `setOutfit(id)`(运行时换装)。

> 原站工具栏里的「切换风格」「点个赞」为什么不在:换肤走的是作品集自己的换肤按钮、点赞连的是作品集的点赞后端——这些是站点专属件,不属于公共组件。想要的话,宿主页面可以用 `KodaPet.init()` 的返回值与 `ctl` 自行扩展。

## 自托管

不想依赖 jsDelivr 的话,把 `dist/` 整个目录放到自己的静态服务器,再引入你的地址即可(资源相对 `autoload.js` 所在目录寻址):

```html
<script src="https://your.example.com/pet/autoload.js"></script>
```

注意:WebGL 贴图走 `fetch` + `createImageBitmap`,服务器需要带 CORS 头(`Access-Control-Allow-Origin`),jsDelivr 全站默认带。

## 开发

```bash
npm install
npm run build     # esbuild 打包引擎 + 拷贝资源 → dist/
```

引擎与贴图自带于本仓库(`vendor/` 与 `assets/whale/`),完全独立,不依赖任何其他项目。

## 授权

本包整体以 [AGPL-3.0-or-later](LICENSE) 授权,源自 [Pal-AI-Lab/Coopanion](https://github.com/Pal-AI-Lab/Coopanion)(其 `kit/` 渲染与行为引擎、`whale/figure.js` 角色绘制为 AGPL-3.0),`src/`、`vendor/` 与打包产物 `dist/pet-engine.js`、`dist/autoload.js` 按同许可证分发。

**第三方声明**(措辞照录上游 [THIRD_PARTY_NOTICES](https://github.com/Pal-AI-Lab/Coopanion/blob/main/packages/cortico-world-desktop-pet/THIRD_PARTY_NOTICES.md) 的「大肥鱼形象」一节):

`dist/assets/whale/`(即上游 `web/whale/`)的贴图由 ChatGPT(OpenAI 的图像模型)按参考图生成后拆件:角色原设为「溟月」(上善无形),DeepSeek 女仆装二创参考 ZipZipPipe。围裙上的标志是 DeepSeek、OpenAI、Anthropic(Claude)、Google(Gemini)、阿里云(通义千问)、月之暗面(Kimi)、MiniMax 的商标图形,归各自的公司所有,只用来标明配色对应哪一家,与这些公司没有关联,也不代表其认可。

这些贴图不在本包的 AGPL 授权范围内。它们随大肥鱼分发,想在别处使用请自行确认原设与各家标志的权利。

**哈基米形象**(照录上游同文件「哈基米形象」一节):`dist/assets/kitten/` 下的贴图由 ChatGPT 依据参考图生成,各套配色由 ChatGPT 在同一套贴图上换色。角色原设:ZipZipPipe(胖次狐)。配色里出现的各家配色与图形归各自公司所有,只用来标明配色对应哪家服务;本项目与这些公司没有隶属关系,也未获其背书。这些贴图不在 AGPL 授权范围内。
