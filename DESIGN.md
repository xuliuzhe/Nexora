# Nexora 视觉设计系统

## 🎨 品牌标识

### Logo 使用

**完整 Logo**（带文字）：
```markdown
![Nexora](packages/web/public/logo.svg)
```

**图标版**（仅图形）：
```markdown
![Icon](packages/web/public/icon.svg)
```

### 设计理念

**灵枢（Nexora）** 的图标设计灵感来源于：
- **中枢神经系统**：代表智慧和协作网络
- **AI 大脑**：中央粉色圆圈象征核心智能
- **多节点网络**：三色节点代表多 Agent 协作
- **友好形象**：笑脸设计传达易用性

### 视觉元素

1. **中央大脑（粉色 #E11284）**
   - 代表核心 AI 能力
   - 眼睛和笑脸增加亲和力

2. **三个网络节点**
   - 青色 #00FFFF：动态协作
   - 黄色 #FFD500：能量和效率
   - 紫色 #C9B1FF：智慧和创新

3. **连接线**
   - 粗黑边框表示稳定连接
   - 象征 Agent 间的信息流动

---

## 🎨 Neobrutalism 风格规范

### 核心特征

1. **粗黑边框（Thick Border）**
   - 所有元素使用 2-12px 纯黑边框
   - 创造鲜明对比和强视觉冲击

2. **偏移阴影（Offset Shadow）**
   - 阴影固定向右下偏移 6-8px
   - 颜色：rgba(0, 0, 0, 0.1) 或灰色

3. **鲜艳配色**
   - Primary: #E11284（活力粉）
   - Secondary: #00FFFF（青色）
   - Accent: #FFD500（明黄）
   - Background: #F5F5F5（浅灰）

4. **扁平化**
   - 无渐变、无圆滑过渡
   - 纯色填充

### 应用示例

**按钮**：
```css
.neo-button {
  border: 3px solid #000;
  box-shadow: 6px 6px 0 rgba(0, 0, 0, 0.1);
  background: #E11284;
  color: #FFF;
}
```

**卡片**：
```css
.neo-card {
  border: 2px solid #000;
  box-shadow: 8px 8px 0 #F5F5F5;
  background: #FFF;
}
```

---

## 📦 图标资源

### 文件清单

| 文件 | 尺寸 | 用途 |
|------|------|------|
| `favicon.svg` | 32x32 | 浏览器标签页图标 |
| `icon.svg` | 512x512 | 应用图标 |
| `icon-1024.svg` | 1024x1024 | 高清应用图标 |
| `logo.svg` | 600x200 | 完整 Logo（含文字） |

### 浏览器支持

- ✅ SVG favicon（现代浏览器）
- ✅ PWA manifest 图标
- ✅ Apple Touch Icon（iOS 主屏幕）

### 使用指南

**HTML 引用**：
```html
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="apple-touch-icon" href="/icon.svg" />
<link rel="manifest" href="/manifest.json" />
```

**README 引用**：
```markdown
![Nexora](packages/web/public/logo.svg)
```

---

## 🎨 配色方案

### 主色板

```css
:root {
  --primary-pink: #E11284;
  --secondary-cyan: #00FFFF;
  --accent-yellow: #FFD500;
  --accent-purple: #C9B1FF;
  
  --bg-white: #FFFFFF;
  --bg-sidebar: #F5F5F5;
  --text-primary: #000000;
  
  --border-black: #000000;
  --shadow-color: rgba(0, 0, 0, 0.1);
}
```

### 使用场景

| 颜色 | 用途 | 示例 |
|------|------|------|
| Primary Pink | 强调、按钮、选中状态 | 保存按钮、活动标签 |
| Cyan | 信息提示、次要操作 | Info 卡片、链接 |
| Yellow | 警告、进行中状态 | Warning 提示、Agent 工作中 |
| Purple | 用户相关、特殊标记 | 用户头像、高级功能 |

---

## 📐 图标变体

### 小尺寸优化（Favicon）

- 简化细节，保留核心识别元素
- 增加线条粗细以提高可读性
- 减少节点数量（3 个 → 2 个）

### 大尺寸完整版（App Icon）

- 完整细节和连接线
- 添加装饰性元素（节点上的小圆点）
- 背景带偏移阴影增加立体感

### Logo 版（含文字）

- 图标 + 文字组合
- 使用 Space Grotesk 字体（超粗体 900）
- 副标题"灵枢"使用较细字重（700）

---

## 🚀 导出规范

### SVG 优化

- 使用 `viewBox` 而非固定尺寸
- 定义 `<defs>` 复用样式
- 保持代码可读性（带注释）

### 生成其他格式

**转 PNG**：
```bash
# 使用 Inkscape 或在线工具
inkscape icon.svg --export-png=icon.png --export-width=512
```

**转 ICO**（Windows）：
```bash
# 使用 ImageMagick
convert icon.png -define icon:auto-resize=16,32,48,64,256 icon.ico
```

---

## 📄 许可证

图标和视觉设计属于 Nexora 项目，遵循 MIT License。
