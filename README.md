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

`public/outfits/index.json` 是桌宠读取的静态目录。GLB 和预览 PNG 与目录一起发布到 `outfits/`。每个条目使用 `official-` 开头的固定 ID，更新模型时递增版本并写入对应的文件大小与 SHA-256。`rigVersion: 1` 对应第一版小八挂点，支持 GLB 根节点 `head` 和 `body`，身体网格可提供 `seated` 形变。开启 `thumbnail` 后，客户端读取与 GLB 同名的 PNG。可选的 `holidayDates` 以本地日期的月、日为一组。

柠檬雨衣的模型源文件是 `scripts/generate-raincoat.mjs`。准备子模块依赖后，可运行 `node scripts/generate-raincoat.mjs` 重出模型和目录条目。已经发布过的资源应使用新版本号。
