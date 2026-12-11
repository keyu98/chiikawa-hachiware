https://kyle-z.com/chiikawa-hachiware/

## 本地预览

首屏试玩通过 `vendor/kurocat` Git submodule 使用桌面端的 3D 引擎、逗猫棒和钓鱼代码。更新依赖时，提交该子模块的新版本指针。

```sh
git submodule update --init
npm ci --prefix vendor/kurocat
node vendor/kurocat/node_modules/vite/bin/vite.js
```

GitHub Pages 发布 Vite 构建产物 `dist/`。

## 官方装扮资源

`public/outfits/index.json` 是桌宠读取的静态目录。GLB 和预览 PNG 与目录一起发布到 `outfits/`。每个条目使用稳定的小写 ID，`classic` 保留给客户端的原版外观。更新模型时递增版本并写入对应的文件大小与 SHA-256。`rigVersion: 1` 对应第一版小八挂点，支持 GLB 根节点 `head` 和 `body`，身体网格可提供 `seated` 形变与名为 `sleeves` 的无光照材质网格。开启 `thumbnail` 后，客户端读取与 GLB 同名的 PNG。可选的 `holidayDates` 以本地日期的月、日为一组，供已下载的装扮自动换装。

准备子模块依赖后，可运行 `node scripts/generate-raincoat.mjs` 和 `node scripts/generate-christmas.mjs` 重出对应模型和目录条目。已发布的资源应使用新版本号。预览图使用 `node scripts/render-outfit-thumbnails.mjs` 从桌面端 3D 引擎实渲染生成（含 `classic.png` 原版，统一 420×440 透明背景、无键盘站姿和相同相机比例），只更新预览图时无需递增模型版本号。

## 装扮展示页

`outfits.html`（`https://kyle-z.com/chiikawa-hachiware/outfits.html`）读取 `public/outfits/index.json`，用 `KuroCatEngine3D` 实时渲染官方装扮，支持切换装扮、站立/坐姿打字、拖动 360° 旋转视角。支持 `?outfit=<id>` 参数直达指定装扮（如 `outfits.html?outfit=official-snail-raincoat`），桌宠客户端的「实机演示」入口会跳转到该页面。

蜗牛雨衣参考原作的浅黄兜帽、透明短帽檐、触角、紫色口袋和背部蜗牛壳，袖子随前爪移动。[原作《レインコート》](https://x.com/ngnchiikawa/status/1399837284413837319) · [原作侧面参考](https://x.com/ngnchiikawa/status/1400888810930507782) · [动画第 142 话图集](https://mezamashi.media/articles/gallery/9447)
