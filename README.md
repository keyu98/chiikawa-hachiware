https://kyle-z.com/chiikawa-hachiware/

## 本地预览

首屏试玩通过 `vendor/kurocat` Git submodule 使用桌面端的 3D 引擎、逗猫棒和钓鱼代码。更新依赖时，提交该子模块的新版本指针。

```sh
git submodule update --init
npm ci --prefix vendor/kurocat
node vendor/kurocat/node_modules/vite/bin/vite.js
```

GitHub Pages 发布 Vite 构建产物 `dist/`。本地浏览与 Pages 相同的市场目录时，先用 Node.js 22 构建发布产物：

```sh
npm ci
node vendor/kurocat/node_modules/vite/bin/vite.js build
mkdir -p .outfit-preview
node scripts/publish-market.mjs dist/outfits .outfit-preview/thumbnails.json
node vendor/kurocat/node_modules/playwright/cli.js install chromium
node scripts/render-outfit-thumbnails.mjs dist/outfits .outfit-preview/thumbnails.json .outfit-preview/thumbs
node vendor/kurocat/node_modules/vite/bin/vite.js preview
```

首页「小八桌宠能做什么」板块的动作插画（打字吐舌、摸头、探头、举相机、钓鱼、逗猫棒）由 `scripts/render-feature-images.mjs` 调用同一套 3D 引擎实机渲染并裁切透明边距，输出到 `assets/features/`。调整引擎动作或子模块版本后可重新运行：

```sh
node scripts/render-feature-images.mjs
```

## 桌宠原作者的装扮资源

`market.json` 的 `official` 列表记录桌宠原作者的装扮。GLB 和预览 PNG 与目录一起发布到 `outfits/`。每个条目使用稳定的小写 ID，`classic` 保留给客户端的原版外观。更新模型时递增版本并写入对应的文件大小与 SHA-256。`rigVersion: 1` 对应第一版小八挂点，支持 GLB 根节点 `head` 和 `body`，身体网格可提供 `seated` 形变与名为 `sleeves`（前爪）或 `boots`（后脚）的无光照材质网格。开启 `thumbnail` 后，客户端读取与 GLB 同名的 PNG。可选的 `holidayDates` 以本地日期的月、日为一组，供已下载的装扮自动换装。

### 官方装扮专属台词包

官方装扮的专属台词放在独立的 `public/outfits/speech/<id>-<台词版本>.json`（例如 `guangdong-2.json`），**不内嵌进 GLB，也不写进 `market.json` 或主目录 `outfits/index.json`**。文件名中的台词版本独立于模型版本：只改台词时递增台词版本即可，无需修改 GLB 或重传模型。

`node scripts/publish-market.mjs` 会校验台词包（大小上限 64 KiB、字段与权重合法性），按每个装扮最高的台词版本生成独立清单 `outfits/speech/index.json`（`schemaVersion: 1`，`packs` 记录各装扮的 `version`、`sha256`、`bytes`）并把台词包写到 `outfits/speech/<id>-<台词版本>.json`。支持该功能的桌宠会在下载/更新装扮时一并下载并校验台词包；对于之前已装好模型的旧装扮，下载页卡片会显示专属台词大小与下载状态，并提供「下载台词 / 更新台词」按钮单独下载台词 JSON（本地 GLB 哈希未变时不重新下载模型）。穿戴时只读取本地已下载缓存；主目录 schema 保持不变，旧版客户端不受影响。

台词包顶层为 `{ "schemaVersion": 1, "scenes": [...] }`，场景字段复用桌宠 `SpeechSceneDef`：`scene`、`priority`（0～1000 整数）、`cooldownSec`、`lines`（`{ "text": "...", "weight"?: 1 }`，文本 ≤120 字符并支持 `{fish}`、`{holiday}` 等请求变量占位符）、可选 `durationSec`（0.5～30 秒）和可选 `condition`。JSON 里的 `condition` 用键值对象表示变量相等判断，例如 `{ "rarity": "稀有" }` 对应 `vars.rarity === '稀有'`（最多 8 个键，值为字符串、有限数值或布尔值）。示例见 `public/outfits/speech/guangdong-2.json`。

除内置场景（`fishCatch` / `fishCatchRare` 在钓鱼窗口触发，`holiday`、`sleep`、`idle` 在主窗口触发）外，客户端还会发出扩展互动场景：`pat`（摸头开始）、`wake`（睡着后被输入叫醒）、`photo`（截图保存成功）、`outfitAction`（支持动作的装扮进入自动动作段或手动重播动作段）、`cross`（高速输入把猫惹急眼）。这些扩展场景不放进内置默认台词库，只有当前装扮的台词包提供对应场景时才会显示；其他场景 id 注册后也可由 `triggerSpeechScene` 调用。

台词包只覆盖其中列出的场景，未列出的场景继续使用内置文案；切换装扮或切到原版会卸载覆盖并恢复内置台词。仍受「小八台词气泡」总开关与仅小八外观生效的规则约束。若台词文件下载失败、SHA-256 不符、JSON 损坏或 `schemaVersion` 不受当前客户端支持，客户端会安全回退到内置台词，不影响模型穿戴。

运行 `npm run test:speech` 可执行台词包校验与发布测试。

准备子模块依赖后，可运行 `node scripts/generate-raincoat.mjs` 和 `node scripts/generate-christmas.mjs` 重出对应模型和目录条目。已发布的资源应使用新版本号。预览图使用 `node scripts/render-outfit-thumbnails.mjs` 从桌面端 3D 引擎实渲染生成（含 `classic.png` 原版，统一 420×440 透明背景、无键盘站姿和相同相机比例），只更新预览图时无需递增模型版本号。

### 圣诞装扮

三套装扮均匹配本地 12 月 24 日和 25 日。原有 `christmas` 保留 v1 和 v2，雪人小八（`christmas-snowman`）和白绒圣诞（`christmas-white-santa`）可分别安装。雪人的深色后脚依赖引擎读取 `boots`，旧版客户端仍显示白脚。

在安装根目录和子模块依赖后，运行以下命令重新生成两套模型、校验 GLB、更新目录并仅渲染两张新缩略图。两条生成命令会分别写入同一个 `market.json`，请依次执行。

```sh
node scripts/generate-snowman.mjs
node scripts/generate-white-santa.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => ['christmas-snowman', 'christmas-white-santa'].includes(o.id))))" > .outfit-preview/winter.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/winter.json
```

### 魔法少女装扮

「魔法少女·初代」和「魔法少女·蝶翼」可以分别安装。造型参考了官方的[初代正背面](https://chiikawamarket.jp/products/4582662915329)、[爱心发结和星星胸饰插画](https://chiikawamarket.jp/products/4571609330059)及[升级款蝶翼和飘带](https://chiikawamarket.jp/products/4582662970489)。模型由脚本生成，缩略图由桌宠引擎渲染。

第 2 版按[初代插画](https://chiikawamarket.jp/products/4571609330158)和[蝶翼款贴纸](https://chiikawamarket.jp/en/products/4582662961722)重做站姿。双爪从三瓣翼形袖口伸出，初代的手杖向外斜，蝶翼款的手杖更直，杖柄在袖口下露出更多。

手杖是 `body` 下单独的 `heldProp` 网格，站立时对齐前爪。生成器把收杖动作写进 `seated` 形变，小八坐下操作鼠标或打字时收杖，起身后恢复。试穿时可切换「站立展示」和「坐姿打字」检查。调整杖柄时，整个网格的最低点须保持在模型坐标 Y ≥ 0.54，确保转头时整根杖按同一角度转动。

```sh
node scripts/generate-magical.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => o.id.startsWith('magical-'))))" > .outfit-preview/magical.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/magical.json
```

### 万圣节女仆小八

第 6 版参考[万圣节插画](https://odm-shop.talking.design/products/ck-halloweennachiikawatohachiwaretousagi-202609-gs20r-100-9)绘制眼下双线、嘴角酱汁和抱针筒的站姿。相比第 5 版，针筒缩小了 13%，更贴近围裙。两边的黑袖缩短，左侧白爪托住靠近针尖一端的筒身，右侧白爪从下方环住推杆。空手时的黑袖白爪和服装背面参考[心形帽挂件](https://chiikawamarket.jp/products/4571609402718)。启用节日自动换装并下载后，10 月 31 日会穿上。

白领和描边单独跟随头颈，背带和腰带贴着衣身，两侧衣片覆盖坐姿下的躯干。使用下方命令检查鼠标转头和打字效果。

桌宠的「装扮 → 隐藏手持物」会记住设置，对针筒和两套魔法少女法杖同时生效。网页在支持的装扮下显示同名按钮，本次试穿中切换装扮保留选择。坐下操作鼠标、打字或举相机时会临时收起道具。旧客户端可加载模型，双爪握持与手持物开关需要更新引擎。

在 GLB 的 `head` 根节点写入 `extras.hachiwareExpression` 可指定装扮表情，支持 `idleSmile`、`surprise`、`tearful`、`angry`、`halloween`，无需修改市场元数据。新版桌宠在打字、鼠标和其他互动中保持装扮表情，仍可眨眼和闭眼。未设置或卸下装扮时恢复动作表情。早期版本可能仅待机生效或忽略该字段。投稿示例见[制作指南](skills/hachiware-outfit/SKILL.md)。

```sh
node scripts/generate-halloween-maid.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => o.id === 'halloween-maid')))" > .outfit-preview/maid.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/maid.json
node scripts/verify-outfit-motion.mjs public/outfits/halloween-maid-6.glb .outfit-preview/motion
```

### 睡衣小八

「睡衣小八」参考了[漫画里的试穿场景](https://x.com/ngnchiikawa/status/1311656824098103302)和[穿着睡衣熬夜的分镜](https://x.com/ngnchiikawa/status/1312319124261937153)。浅蓝连体衣包住手脚，猫耳兜帽露出八字刘海，胸前有两颗白扣。站姿的短袖口略向外垂，打字时由桌宠引擎接管前爪。表情和尾巴沿用原版。

```sh
node scripts/generate-pajamas.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => o.id === 'pajamas')))" > .outfit-preview/pajamas.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/pajamas.json
node scripts/verify-outfit-motion.mjs public/outfits/pajamas-1.glb .outfit-preview/motion
```

### MLB 东京系列棒球衣

在装扮页搜索「MLB」可试穿球衣。剪裁、配色和背字参考 Chiikawa × MLB Tokyo Series 2025 [公仔正背面及实拍图](https://universe.oneone.com.tw/posts/2251)。站立时空着的爪子自然垂在短袖下方。

[道奇队](https://chiikawamarket.jp/en/collections/chiikawamlb/products/4571609359241)穿纯白球衣，前襟有蓝色 Dodgers 连笔字，头戴深蓝 LA 帽。

背后有弧形 HACHIWARE 字样。针织纹理由 `scripts/mlb-fabric.mjs` 生成并嵌入 GLB，缝线、下摆和标志用网格绘制。保留桌宠的头身、表情、尾巴和实时步态，省略公仔挂链。生成模型需先运行 `npm ci` 安装 PNG 编码依赖。

```sh
node scripts/generate-mlb.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => o.id.startsWith('mlb-'))))" > .outfit-preview/mlb.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/mlb.json
node scripts/verify-outfit-motion.mjs public/outfits/mlb-dodgers-1.glb .outfit-preview/dodgers-motion
```

### 广东限定·灵春拳影

在装扮页搜索「广东限定」。按[灵春拳影毛绒挂件正面图](https://www.ggb.com.tw/news/21295580)制作浅蓝立领、三排盘扣、深蓝腰带和偏左的木人桩。第 2 版站立持桩 4.5 秒后先换上高低眉圆眼，停顿 0.3 秒，接下来 6 秒内双爪交替击桩 6 次。整组动作结束后才恢复自然表情。试穿页可点「演示动作」立即查看。隐藏手持物可查看完整衣襟，打字时收桩，站起后恢复。背部按正面剪裁延伸，省略挂链与布标。

高低眉、脸颊、嘴形及圆眼高光来自 GLB 内嵌的双层透明贴图。支持 `custom` 的引擎会随视线移动眼睛并保留眨眼。旧版桌宠沿用动作表情，转头时桩底可能弯折。新装扮可自行配置五官偏移、轮换时长和持物动作，详见[制作指南](skills/hachiware-outfit/SKILL.md)。

安装根目录、子模块依赖和 Playwright Chromium 后运行以下命令。

```sh
node scripts/generate-guangdong.mjs
mkdir -p .outfit-preview
node -e "console.log(JSON.stringify(require('./market.json').official.filter(o => o.id === 'guangdong')))" > .outfit-preview/guangdong.json
node scripts/render-outfit-thumbnails.mjs public/outfits .outfit-preview/guangdong.json
node scripts/verify-outfit-motion.mjs public/outfits/guangdong-2.glb .outfit-preview/motion
```

## 装扮展示页

`outfits.html`（`https://kyle-z.com/chiikawa-hachiware/outfits.html`）读取发布后的 `outfits/index.json`，用 `KuroCatEngine3D` 实时渲染装扮，支持按名称或作者搜索、按来源或主题筛选，与桌面端装扮市场一样每页显示 8 套。试穿区支持切换装扮、站立/坐姿打字、拖动 360° 旋转视角，以及「边缘偷看」预览（左、右、上、下四个屏幕边缘，与桌面端共用 `vendor/kurocat/src/edgePeekView.ts` 的画面合成与爪子样式）。支持 `?outfit=<id>` 参数直达指定装扮（如 `outfits.html?outfit=official-snail-raincoat`），可加 `&peek=left|right|top|bottom` 直达边缘探头预览；桌宠客户端的「实机演示」入口会跳转到该页面。

蜗牛雨衣参考原作的浅黄兜帽、透明短帽檐、触角、紫色口袋和背部蜗牛壳，袖子随前爪移动。[原作《レインコート》](https://x.com/ngnchiikawa/status/1399837284413837319) · [原作侧面参考](https://x.com/ngnchiikawa/status/1400888810930507782) · [动画第 142 话图集](https://mezamashi.media/articles/gallery/9447)

## 手动投稿

模型、公开署名、素材来源及分发授权在 GitHub fork 和 PR 提交时即公开。

1. 在装扮页选择「试穿本地文件」，检查站立、坐姿打字及旋转。
2. fork 本仓库，安装依赖 `npm ci`。准备元数据 JSON（字段见[投稿 Skill](skills/hachiware-outfit/SKILL.md)）。
3. 运行 `node scripts/outfit.mjs prepare <新草稿目录> <模型.glb> <元数据.json>`。把生成的两个文件加入 `submissions/<id>/<version>/`，向本仓库 `main` 提交 PR。可在新建 PR URL 加 `?template=outfit.md` 使用投稿模板。
4. 等待维护者试穿并确认分发授权。更新投稿时，已合并的路径保持原样，下一版本用新目录。

## 维护者审核与发布

首次合并投稿基础设施后，在 GitHub 为 `main` 建立规则，要求通过 PR 合并、至少一位有写权限的维护者批准、为投稿启用 CODEOWNERS 审批、更新后驳回旧批准，并要求 GitHub Actions 的 **outfit-submission** 检查成功。要求分支与 `main` 同步，移除常规绕过权限。先用测试投稿 PR 确认必需检查关联到提交，再开放投稿。检查使用目标分支的代码，只从 Git 对象读取投稿文件。

本地审核可用 `node scripts/outfit.mjs preview <包含 outfit.json 和 model.glb 的目录>`。核对显示的 SHA-256、署名、来源及许可，再检查站立、坐姿打字和旋转。需补件时在 GitHub 请求修改，审批当前版本后合并。

Pages 从已合并的 `main` 构建，读取 `market.json` 和社区投稿，生成网页与桌宠共用的 `outfits/index.json`（最多 500 条／512 KiB）。同次发布版本化 GLB 和小八 3D 渲染的 PNG。站点构建超过 Pages 的 1 GB 硬上限时失败，容量按实际文件计。

普通下架在 `market.json` 的 `withdrawn` 加入 ID，随后从目录移除。已安装的桌宠仍可离线穿戴。要回退，使用旧 GLB 内容和更高版本号提交新版本。重新上架由维护者同时处理下架记录。

官网用 `vendor/kurocat` submodule 引用桌宠引擎。更新引用时先让对应引擎提交可从桌宠仓库公开获取，再部署官网。
