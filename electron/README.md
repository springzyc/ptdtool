# BidGen Electron 客户端

这个目录是现有 Web 工程的桌面壳层。React、OCR、PDF、OFD、项目管理和交付能力仍由根目录的 Web 工程提供，Electron 不维护第二套业务页面。

## 目录

- `main.cjs`：应用生命周期、BrowserWindow、原生菜单、安全策略和本地页面加载。
- `preload.cjs`：最小只读桌面桥接。
- `../electron-builder.yml`：macOS 打包配置。
- `../desktop-tests/app.spec.ts`：桌面冒烟测试。
- `../desktop/assets/icon.png`：1024×1024 应用图标源文件。

## 安全边界

- `nodeIntegration: false`
- `contextIsolation: true`
- `sandbox: true`
- 生产环境仅允许导航到包内 `dist/`。
- HTTP、HTTPS 和邮件链接交给系统浏览器，其他新窗口一律拒绝。
- 默认拒绝摄像头、麦克风、定位等页面权限。
- Preload 只暴露平台和 Electron/Chromium 版本，不提供文件系统或命令执行能力。

以后增加文件选择、项目目录、外部工具或 CA 能力时，应通过窄接口 IPC 增量开放，并在主进程验证调用来源、参数和最终文件路径。

## 命令

```bash
npm run desktop:dev
npm run desktop:test
npm run desktop:pack:mac
npm run desktop:build:mac
```

## macOS 发布边界

当前构建明确关闭签名发现，用于本机功能验证。正式分发需要：

1. Apple Developer Program 中的 `Developer ID Application` 证书。
2. 在 CI 或受控构建机中注入签名凭据。
3. 启用 Hardened Runtime 并配置必要 Entitlements。
4. 使用 Apple Notary Service 公证 DMG/ZIP。
5. 在另一台未安装开发环境的 Mac 上验证 Gatekeeper、OCR、PDF、导出和备份恢复。
