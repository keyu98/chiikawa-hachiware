---
name: hachiware-outfit
description: 制作或导入小八桌宠的 GLB 装扮，从参考图或描述生成挂点模型，在小八网页同款引擎试穿，待用户确认公开内容后用投稿人 GitHub 账号提交审核 PR。
---

## 准备与试穿

在用户自己的机器上从公开的 `https://github.com/keyu98/chiikawa-hachiware` 获取工具。在仓库目录运行 `npm ci`、`git submodule update --init` 和 `npm ci --prefix vendor/kurocat`。使用 Node.js 22、Git 和浏览器。预览无需 GitHub 登录。只能在远程沙盒执行时，把生成的 GLB 交给用户下载，并引导用户打开 [小八装扮页](https://kyle-z.com/chiikawa-hachiware/outfits.html)的「试穿本地文件」。

- 已有 GLB 直接用作输入。有参考图或描述时，根据图中配件调整 `scripts/generate-accessory.mjs`。可从 `node scripts/generate-accessory.mjs ./new.glb star-pin "#ecab48" "#744913" 1` 开始。随 Skill 提供可直接试穿的 `assets/star-pin.glb`。星星发夹用 `head`，蝴蝶结 `bow-tie` 用 `body`。可改轮廓、色彩、尺寸和位移后再次导出。交付实际 GLB。
- 使用 rigVersion 1。+Z 朝前，+Y 朝上，场景根为 `head` 和/或 `body`。GLB ≤ 4 MiB，资源全部内嵌，无骨骼动画，支持网格与 PNG/JPEG 材质。身体坐姿形变可使用 `seated`。以小八引擎里的最终试穿效果判断位置。
- 准备本地元数据 JSON，填写 `id`（`community-` 开头的英文小写短名）、`version`（首次为 1）、`name`、`author`（公开署名）、`tags`（最多 8 个）、`assetSource`（具体素材来源）、`license`（实际获得的公开分发授权）。请用户补充未知来源或授权，保持原图和私密信息在本机。
- 运行 `node scripts/outfit.mjs prepare <新草稿目录> <模型.glb> <元数据.json>`，保存真实文件及自动计算的大小和 SHA-256。运行 `node scripts/outfit.mjs preview <草稿目录>`，把本机预览地址提供给用户。请用户检查站姿、坐姿打字及旋转。要改模型或元数据时，重新准备草稿并试穿。结束试穿时关闭预览服务。

## 公开投稿

向用户展示实际试穿模型的 SHA-256、名称、版本、公开署名、素材来源和分发授权。说明 fork、PR 和模型会从提交时公开，询问是否用用户明确指定的 GitHub 账号投稿。取消或尚未确认时结束在本地。确认只对应这一次预览和披露的版本。

用户明确确认后，用用户自己的 `gh` 登录运行：

```sh
node scripts/outfit.mjs submit <草稿目录> --confirm <本次试穿输出的确认值> --github-user <用户批准的 GitHub 登录名>
```

工具重新校验模型和元数据并检查 `gh` 当前账号，创建或复用投稿人的 fork，只提交这一套装扮。任何变更都要重新试穿并确认。返回 PR 链接，说明维护者审核合并后才会上架。手动流程见仓库 README 的「手动投稿」。
