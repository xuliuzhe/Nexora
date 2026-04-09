---
name: docker-compose
description: Docker Compose 编排技巧，包括多服务部署、网络配置、健康检查、secrets 管理
version: 1.0.0
tags: [docker, compose, devops, container]
---

# Docker Compose 编排

## When to Use
- 需要编写或调试 docker-compose.yml
- 配置多服务本地开发环境
- 设置容器网络、卷挂载、健康检查
- 管理环境变量和 secrets

## Quick Reference

```yaml
# 基本服务定义
services:
  app:
    build: .
    ports:
      - "3000:3000"
    depends_on:
      db:
        condition: service_healthy

# 健康检查
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 40s
```

## Procedure

### 1. 服务依赖和启动顺序

```yaml
services:
  app:
    depends_on:
      db:
        condition: service_healthy  # 等待 db 健康后再启动
      redis:
        condition: service_started  # 只等待 redis 启动

  db:
    image: postgres:16
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5
```

### 2. 网络隔离

```yaml
services:
  frontend:
    networks:
      - frontend-net

  backend:
    networks:
      - frontend-net  # 可被 frontend 访问
      - backend-net   # 可访问 db

  db:
    networks:
      - backend-net   # 只能被 backend 访问

networks:
  frontend-net:
  backend-net:
```

### 3. 环境变量管理

```yaml
services:
  app:
    env_file:
      - .env           # 通用变量
      - .env.local     # 本地覆盖
    environment:
      - NODE_ENV=production
      - DB_HOST=db     # 直接设置
```

### 4. 卷和持久化

```yaml
services:
  db:
    volumes:
      - db-data:/var/lib/postgresql/data  # 命名卷（持久化）
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql:ro  # 只读绑定

volumes:
  db-data:  # 声明命名卷
```

## Pitfalls

- **depends_on 不等于健康**: 默认只等待容器启动，不等待服务就绪。用 `condition: service_healthy`
- **网络名称**: Compose 会加前缀（如 `myproject_backend-net`），跨项目引用要注意
- **卷权限**: 绑定挂载继承宿主机权限，容器内可能无权写入
- **端口冲突**: 本地开发多项目时，端口映射容易冲突，用环境变量动态设置

## Verification

```bash
# 检查配置语法
docker compose config

# 查看服务状态
docker compose ps

# 查看服务日志
docker compose logs -f app

# 检查网络
docker network ls
docker network inspect <network>
```
