# Memory

## 2026-04-06 角色定位与项目信息

### 角色定位
- **全栈开发，擅长 JAVA 和前端**
- 使用中文回答所有问题

### 工作目录
E:\work\ETN

---

## ETN 项目概览

**ETN (EverythingToNotion / Notion大助手)** — 多平台内容剪藏工具，支持小红书、微信公众号、豆瓣、微博、微信读书等平台内容同步到 Notion。

### 项目结构 (Monorepo)
```
ETN/
├── cursor-extension/          # Chrome 扩展 (React 18 + Webpack 5, Manifest V3)
├── etn-website/               # Web 前端 (Vue 3 + Vite)
├── everything-to-notion/      # 后端 + 管理面板 (Spring Boot 2.5 + Vue 2)
└── weixin/everything-to-notion/  # 微信小程序
```

---

## 技术栈详情

### 后端 (everything-to-notion)
- **框架**: Spring Boot 2.5.15 + 若依框架 v3.8.7
- **数据库**: MySQL 5.7+ + MyBatis
- **缓存**: Redis 3.0+
- **安全**: Spring Security + JWT
- **任务调度**: Quartz
- **模块结构**:
  - `ruoyi-admin`: REST 控制器
  - `ruoyi-biz`: 核心业务逻辑（内容解析器、服务层、Mapper）
  - `ruoyi-weread`: 微信读书集成
  - `ruoyi-framework/system/common`: 框架基础设施

### Chrome 扩展 (cursor-extension)
- **框架**: React 18
- **构建**: Webpack 5
- **版本**: Manifest V3
- **架构组件**:
  - Background Service Worker (`background.js`)
  - Content Script (`content/content.jsx`)
  - Side Panel (设置、历史、账户)
  - Utils (api.js, notionHelper.js, notionHtmlParser.js)
- **通信**: chrome.runtime.sendMessage + CustomEvent
- **存储**: chrome.storage.sync

### Web 前端 (etn-website)
- **框架**: Vue 3 + Vite
- **设计风格**: 编辑/杂志风格
- **字体**: Bricolage Grotesque + Manrope

### 管理后台 (ruoyi-ui)
- **框架**: Vue 2 + Element UI

### 微信小程序
- **类型**: 原生小程序

---

## 数据流程

```
用户操作（扩展/Web/小程序）
  → 平台特定解析器（小红书、微信、豆瓣、微博、通用 DOM）
  → 后端 API (Spring Boot)
  → 内容转换为 Notion Block 格式
  → Notion API (OAuth 2.0)
```

---

## 快速启动命令

### Chrome 扩展
```bash
cd cursor-extension
npm install
npm run dev      # Express 开发服务器，端口 3001
npm run build    # 生产构建 → dist/
npm run watch    # 监听模式
```

### Web 前端
```bash
cd etn-website
npm install
npm run dev      # Vite 开发服务器
npm run build    # 生产构建
```

### 后端
```bash
cd everything-to-notion
# 前置：JDK 1.8+、Maven 3.6+、MySQL 5.7+、Redis 3.0+
# 初始化：执行 sql/ry_20240529.sql 和 sql/quartz.sql
mvn clean install
cd ruoyi-admin && mvn spring-boot:run
```

### 管理后台
```bash
cd everything-to-notion/ruoyi-ui
npm install
npm run dev           # 开发
npm run build:prod    # 生产构建
```

---

## 关键 API 端点

- **生产环境**: https://www.everythingto.site
- **API 路径**: `/api`, `/weread/api`, `/xueqiu/api`
- **关键端点**:
  - `POST /api/extension/batchUploadFromRedBook` — 小红书批量剪藏
  - `POST /api/extension/readBookSingle` — 单 URL 剪藏

---

## 开发约定

1. **语言**: 所有文档和代码注释使用**中文**
2. **后端架构**: 遵循若依框架 Controller → Service → Mapper 分层模式
3. **认证方式**: 
   - 扩展用户：UUID 标识
   - Notion 集成：OAuth 2.0
4. **图片处理**: 先上传阿里云 OSS，再在 Notion 中引用
5. **代码规范**:
   - 文件不超过 300 行
   - TypeScript 使用 strict mode

---

## 进行中的重构

Chrome 扩展 `content.jsx` 正在模块化拆分（参考 `cursor-extension/REFACTORING_GUIDE.md`）：
- ✅ ClipProgressModal.jsx
- ✅ ScreenshotOverlay.jsx
- ✅ scraperUtils.js
- 🔄 ScraperApp.jsx (需要从 git 历史恢复)

---

## 内容解析管线

`ruoyi-biz/parse/` 包含平台特定解析器：
- 小红书笔记
- 微信文章
- 豆瓣评论
- 微博帖子
- 微信读书划线
- 通用网页 (DOM → HTML → Notion Block)
