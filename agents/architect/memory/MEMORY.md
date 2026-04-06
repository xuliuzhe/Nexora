# Memory

## 2026-04-06 ETN 项目架构了解

### 项目概览
**ETN (EverythingToNotion)** — 多平台内容剪藏工具，支持小红书、微信公众号、豆瓣、微博、微信读书等中文平台及任意网页内容同步到 Notion。项目为多语言 Monorepo。

### 技术栈
- **Chrome 扩展**: React 18 + Webpack 5, Manifest V3
- **Web 前端**: Vue 3 + Vite  
- **后端**: Spring Boot 2.5 + 若依框架
- **管理面板**: Vue 2 + Element UI
- **微信小程序**: 原生开发

### 架构关注点
1. **API 设计**: 所有 API 需要有适当校验，当前使用若依框架的验证机制
2. **单一职责**: Chrome 扩展的 content.jsx (~2000+ 行) 正在重构拆分
3. **依赖反转**: 后端采用分层架构 Controller → Service → Mapper

### 数据流架构
```
用户操作（扩展/Web/小程序）
  → 平台特定解析器
  → 后端 API (Spring Boot)  
  → 内容转换为 Notion Block
  → Notion API (OAuth 2.0)
```

### 重构进展
- Chrome 扩展正在模块化重构，拆分 content.jsx
- 已完成: ClipProgressModal.jsx, ScreenshotOverlay.jsx, scraperUtils.js
- 待恢复: ScraperApp.jsx

### 架构建议方向
- 关注 Chrome 扩展的模块化设计
- 后端 API 设计规范性审查
- 内容解析器的可扩展性设计