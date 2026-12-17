---
name: hachiware-outfit
description: 从参考图、描述或现有 GLB 制作小八桌宠装扮，设置可选待机表情，校验和试穿模型。用户要求公开投稿时，核对署名、授权与 GitHub 账号后提交审核 PR。
---

## 制作与试穿

用 Node.js 22、Git 和浏览器，在 [装扮仓库](https://github.com/keyu98/chiikawa-hachiware) 根目录运行 `npm ci`、`git submodule update --init` 和 `npm ci --prefix vendor/kurocat`。本地制作、试穿无需 GitHub 登录。

1. 有 GLB 时保留原文件，用副本调整。按图制作时核对年份、款式、正背面、颜色、装饰左右与眼口细节。优先使用用户指定的图。注明公开参考出处和未确认处，区分实物与插画的差异。
2. 交付可试穿的 GLB。普通发夹可用随附的 `assets/star-pin.glb`。以下命令分别生成带表情的发夹和普通领结，两个颜色参数后是倍率（0.5～1.4）。复杂服装参考 `scripts/generate-halloween-maid.mjs` 的头饰、围裙和坐姿形变，社区草稿另存到本地，避免写入维护者的 `market.json`。

```sh
node scripts/generate-accessory.mjs ./pin.glb star-pin "#ecab48" "#744913" 1 halloween
node scripts/generate-accessory.mjs ./bow.glb bow-tie "#ecab48" "#744913" 1
```

3. 本地模型可直接拖入[小八装扮页](https://kyle-z.com/chiikawa-hachiware/outfits.html)。远程沙盒可把实际文件交给用户下载试穿。检查正面、侧背、坐姿打字、四边探头和摸头，特别留意穿模、轮廓裁切、手持物遮挡、表情切换和恢复原版。记录实际验证的视角和未验证项。

## 挂点与导出

- rigVersion 1，+Z 朝前、+Y 朝上。场景直接子节点为 `head` 和/或 `body`，每个挂点只出现一次且含网格。头饰以头骨为原点（站姿模型 Y=1.26），衣服用模型坐标。`body` 网格可带 `seated` 形变。用无光照网格 `sleeves`、`boots` 给前爪、后脚提供材质。
- 需要独立隐藏的手持物合成一个 `body` 下的 `heldProp` 网格，把手、衣服和翅膀留在外面。参考 `scripts/generate-magical.mjs` 的法杖，网格整体位于 Y ≥ 0.54、最高点 ≥ 0.78，并用 `seated` 形变将道具收进身体。双爪抱物可参考 `scripts/generate-halloween-maid.mjs`，在该网格节点的 `extras.grips` 写入两个站姿模型坐标，按画面左爪、右爪排列，每个坐标为三个绝对值不超过 2 的有限数。试穿时切换「隐藏手持物」，检查双爪复位、坐姿收起、站起恢复和换装后的显示状态。
- 有专属站姿时，先对照该版本的正面插画确认袖口、爪尖和道具的遮挡关系。可用 `scripts/outfit-ink.mjs` 的 `dressSleeves` 在无变换的 `body/sleeves` 材质样本网格下放置 `standingPaws`（持物）和 `emptyPaws`（空手）。每个都是包含双爪的独立叶网格，使用模型坐标并带 `seated` 形变。保留原有打字动作，检查正侧面及隐藏道具时是否有重叠或悬空。
- 可选表情写在 `head` 根节点的 `extras.hachiwareExpression`。用 Three.js 导出时设置 `head.userData.hachiwareExpression = 'halloween'`。可选 `idleSmile`、`surprise`、`tearful`、`angry`、`halloween`。发夹命令的最后一个参数可省略。仅有身体的装扮沿用默认表情。新版引擎在普通待机时套用表情，保留眨眼与互动，旧版忽略该字段。避免在脸前叠加第二套五官。
- 单一内嵌缓冲区的 GLB 2.0 ≤ 4 MiB。只用三角网格，最多 256 个节点、160 个图元、160,000 个顶点。纹理限内嵌 PNG/JPEG，每边 ≤ 2048。只支持 `KHR_materials_unlit` 扩展，去掉骨骼和动画。

## 需要投稿时

准备 UTF-8 JSON，填写 `id`（`community-` 开头，小写字母、数字和单连字符分段，共 ≤ 48 字符）、`version`（从 1 开始，更新取已合并最高版加一）、`name`（≤ 48）、`author`（公开署名 ≤ 64）、`tags`（最多 8 个不重复标签，每个 ≤ 24）、`assetSource`（具体素材来源）、`license`（实际取得的公开分发授权）。后两项每项 ≤ 320 字符。来源或授权不清时向用户核实。原图与私密信息留在本地。

```sh
node scripts/outfit.mjs prepare <新草稿目录> <模型.glb> <元数据.json>
node scripts/outfit.mjs inspect <草稿目录>
node scripts/outfit.mjs preview <草稿目录>
```

`prepare` 自动计算大小和 SHA-256。核对输出的挂点、待机表情和元数据，再用预览地址试穿这份草稿。结束后关闭服务。修改模型或元数据后重新准备、试穿和确认。

向用户展示模型 SHA-256、名称、ID、版本、表情、标签、公开署名、素材来源和分发授权。说明 fork、PR 和模型在投稿时即公开。确认是否使用用户指定的投稿人 GitHub 账号提交本次版本。取消或未确认时结束在本地。

用户明确确认后，用投稿人自己的 `gh` 登录运行以下命令。确认值来自本次试穿输出，与模型 SHA-256 不同。

```sh
node scripts/outfit.mjs submit <草稿目录> --confirm <本次试穿输出的确认值> --github-user <用户批准的 GitHub 登录名>
```

工具复核文件与账号，创建或复用投稿人的 fork，提交这一套装扮。返回 PR 链接，说明维护者审核合并后才会上架。手动流程见仓库 README 的「手动投稿」。
