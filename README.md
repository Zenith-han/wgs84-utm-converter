# 坐标转换工具

面向海洋地质与 GIS 数据整理工作的 WGS84 经纬度、UTM 坐标、经纬度格式转换工具。

## 功能

- 经纬度转 UTM，支持自动识别投影带或固定投影带。
- UTM 转经纬度，支持选择十进制度、度分、度分秒导出格式。
- 十进制度、度分、度分秒格式互转。
- 支持表格、逗号分隔文本、普通文本导入。
- 文本分列设置支持制表符、逗号、分号、空格、自定义分隔符、单双引号、连续分隔符合并。
- 批量经纬度转 UTM、UTM 转经纬度、经纬度格式转换均支持多组坐标列，例如起点和终点一次转换。
- 坐标正反算结果仅输出转换后的新字段，避免导出表混入无关原始列。
- 批量经纬度转 UTM 默认固定同一投影带，跨带点会标记提醒，避免单图层混用 UTM 坐标系。
- 结果支持导出文本和导出表格。
- Excel 解析库已本地化，网页和桌面版均可离线使用。

## 1.0.0 发布内容

- 便携版 Windows exe：`dist/坐标转换工具-1.0.0-便携版.exe`
- 静态网页版本：直接打开 `index.html`，或部署到 GitHub Pages / Cloudflare Pages / Vercel / Netlify。
- 数据处理全程本地完成，不依赖外网服务。

## 本地预览

```powershell
npm install
npm start
```

打开：

```text
http://127.0.0.1:4173
```

也可以直接双击 `index.html` 使用。为了获得最稳定的文件上传体验，推荐用 `npm start` 方式预览。

## 生成便携版 exe

```powershell
npm install
npm run build:portable
```

生成文件位于：

```text
dist/坐标转换工具-1.0.0-便携版.exe
```

这个 exe 不依赖外网，Excel 解析库也打包在程序内。

## 发布为网页工具

本项目是纯静态网页，可部署到以下平台：

- GitHub Pages：适合公开项目，免费，仓库公开时最省心。
- Cloudflare Pages：免费额度充足，国内外访问速度通常不错。
- Vercel：部署体验好，适合快速发布静态工具。
- Netlify：类似 Vercel，也适合静态网页。

仓库已包含 GitHub Pages 工作流：`.github/workflows/pages.yml`。推送到 GitHub 后，在仓库 Settings → Pages 中选择 GitHub Actions 部署即可。

## 数据安全

所有坐标转换和文件解析都在浏览器或本地 exe 内完成，不会上传数据到服务器。
