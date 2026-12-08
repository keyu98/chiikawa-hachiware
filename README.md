https://kyle-z.com/chiikawa-hachiware/

## 本地预览

首屏试玩通过 `vendor/kurocat` Git submodule 使用桌面端的 3D 引擎、逗猫棒和钓鱼代码。更新依赖时，提交该子模块的新版本指针。

```sh
git submodule update --init
npm ci --prefix vendor/kurocat
node vendor/kurocat/node_modules/vite/bin/vite.js
```

GitHub Pages 发布 Vite 构建产物 `dist/`。
