# 泣水音乐验证码服务

桌面端与网页端共用的验证码服务. 一方面把六位验证码发到指定邮箱, 核对用户填回的验证码并在通过时签发一份带签名的登录凭证与登录状态秘钥; 另一方面凭该秘钥提供用户资料, 听歌时长上报, 登录状态退出与续期四个接口. 验证码与会话按邮箱和客户端类型隔离, 两端可同时在线并各自累计每日听歌时长.

| 事项 | 技术 |
|:---:|:---:|
| 运行时 | Node.js 23.6 及以上(直接运行 TypeScript, 依赖类型擦除) |
| 语言 | TypeScript(仅使用可擦除语法, 不产出编译产物) |
| 数据库 | better-sqlite3, 单文件落盘 |
| 邮件 | nodemailer + SMTP |
| HTTP | node:http, 不引入 Web 框架 |

## 目录结构

```
api/
├── .env                  # 环境配置(不进版本库)
├── .env.example          # 环境配置样例
├── package.json          # 依赖与脚本
├── tsconfig.json         # 类型检查配置
├── README.md             # 本文档
└── src/
    ├── index.ts          # 入口: 路由, 鉴权, 关闭流程
    ├── config.ts         # .env 读取与默认值
    ├── db.ts             # 建表与数据读写
    ├── mailer.ts         # 邮件投递
    ├── code.ts           # 发送与校验两个接口
    ├── sign.ts           # 摘要与签名
    └── http.ts           # JSON 收发, 请求体上限, 协议版本头, 客户端地址
```

## 通信协议版本

请求与响应一律 `application/json`. 全部业务请求携带 `X-Protocol-Version`, 值为 `1`(v0.1.0 单端契约)或 `2`(v0.2.0 双端契约); 缺该请求头时按 `1` 兼容老桌面端. 全部业务响应与 `OPTIONS` 预检响应均回传 `X-Protocol-Version`, 值为服务端当前主版本号, 由 `PROTOCOL_VERSION` 配置. 跨域预检放行 `Content-Type`, `X-Client-Secret`, `X-Session-Key` 与 `X-Protocol-Version`, 并通过 `Access-Control-Expose-Headers` 向浏览器暴露响应头 `X-Protocol-Version`.

校验顺序为先按 `X-Client-Secret` 常量时间验证来源并映射客户端类型, 再校验协议版本, 最后校验 `X-Session-Key` 与业务参数. 客户端协议版本高于服务端回 `409 protocol_too_new`, 低于服务端且不再支持时回 `409 protocol_unsupported`, 两者都附 `serverProtocolVersion`; 版本为 `1` 时按 v0.1.0 契约继续处理并回传 `X-Protocol-Version: 1`.

除健康检查外全部接口都要求请求头 `X-Client-Secret`; 用户四接口另要求请求头 `X-Session-Key`(登录状态秘钥), 缺秘钥或秘钥无效时直接拒绝. 响应体, URL 与运行日志中只出现客户端类型标识符 `quick_app` 或 `site`, 不出现客户端识别码原文.

## 接口

| 接口 | 方法 | 校验方式 |
|:---:|:---:|:---|
| `/api/code/send` | POST | 客户端识别码 |
| `/api/code/verify` | POST | 客户端识别码 |
| `/api/user/profile` | GET | 客户端识别码 + 登录状态秘钥 |
| `/api/user/listen` | POST | 客户端识别码 + 登录状态秘钥 |
| `/api/user/logout` | POST | 客户端识别码 + 登录状态秘钥 |
| `/api/user/refresh` | POST | 客户端识别码 + 登录状态秘钥 |
| `/api/health` | GET | 无 |

### 发送验证码

`POST /api/code/send`

请求体:

```json
{ "email": "123456789@qq.com" }
```

成功响应(200):

```json
{ "ok": true, "email": "123456789@qq.com", "expiresIn": 600, "cooldown": 60,
  "client": "quick_app",
  "message": "验证码已发送至 123456789@qq.com" }
```

验证码按邮箱与客户端类型二元组隔离, 一端发送不覆盖另一端在途验证码; 发送冷却与每日上限仍按邮箱统计, 邮件投递失败只撤销本次验证码且不占冷却.

### 校验验证码

`POST /api/code/verify`

请求体:

```json
{ "email": "123456789@qq.com", "code": "123456" }
```

成功响应(200):

```json
{ "ok": true, "email": "123456789@qq.com", "client": "quick_app",
  "issuedAt": 1762264800000,
  "sign": "<64 位十六进制>", "sessionKey": "<64 位十六进制>",
  "sessionExpiresAt": 1762869600000, "message": "登录成功" }
```

校验时只消费同邮箱同端的最新验证码, 跨端校验回 `no_code`. 验证码摘要按端区分: 桌面端 `HMAC-SHA256(CLIENT_SECRET, "code|" + 邮箱 + "|" + 验证码)`, 网页端 `HMAC-SHA256(SITE_CLIENT_SECRET, "code|site|" + 邮箱 + "|" + 验证码)`.
登录凭证的签名按客户端来源区分: 桌面端沿用 `HMAC-SHA256(CLIENT_SECRET, "login|" + 邮箱 + "|" + 签发时刻)`, 网页端使用 `HMAC-SHA256(SITE_CLIENT_SECRET, "login|site|" + 邮箱 + "|" + 签发时刻)`, 客户端用本端客户端识别码复核后才落盘, 本地留存天数由客户端决定.
登录状态秘钥是 `HMAC-SHA256(对应端识别码, "session|" + 客户端标识 + "|" + 邮箱 + "|" + 签发时刻 + "|" + 随机盐)`, 盐由服务端在每次校验通过时生成, 有效期 `SESSION_KEEP_DAYS` 天, 每次登录签发新秘钥并只作废同邮箱同端的旧秘钥, 另一端不受影响.

### 全端听歌明细

`clients` 数组固定覆盖两端且顺序为先桌面端后网页端, 无流水时对应数值为零; 账号总听歌秒数为各端 `totalSeconds` 之和, 等级由账号总秒数派生:

```json
[ { "client": "quick_app", "totalSeconds": 3600, "daySeconds": 600 },
  { "client": "site", "totalSeconds": 600, "daySeconds": 120 } ]
```

### 用户资料

`GET /api/user/profile`, 无请求体.

成功响应(200):

```json
{ "ok": true, "email": "123456789@qq.com", "client": "quick_app",
  "clients": [ { "client": "quick_app", "totalSeconds": 3600, "daySeconds": 600 },
               { "client": "site", "totalSeconds": 600, "daySeconds": 120 } ],
  "totalSeconds": 4200, "level": 3,
  "logins": 2, "message": "..." }
```

### 听歌上报

`POST /api/user/listen`, 请求体 `{ "seconds": 10 }`. 先按本端当日最后一条流水时刻与 `LISTEN_COOLDOWN_SECONDS` 判心跳间隔冷却, 再按本端每日上限 18000 秒截断当日累计; 桌面端与网页端上限分别由 `LISTEN_DAILY_MAX_SECONDS` 与 `LISTEN_DAILY_MAX_SITE_SECONDS` 配置, 双端独立.

未达上限的成功响应(200):

```json
{ "ok": true, "email": "123456789@qq.com", "client": "quick_app",
  "clients": [ { "client": "quick_app", "totalSeconds": 3600, "daySeconds": 600 },
               { "client": "site", "totalSeconds": 600, "daySeconds": 120 } ],
  "accepted": 10, "daySeconds": 600,
  "totalSeconds": 4200, "level": 3, "dailyReached": false, "message": "..." }
```

达到每日上限时不落流水, 返回 `accepted: 0`, `dailyReached: true`, `cooldownReason: "daily_cap"` 与下一自然日零点毫秒 `cooldownUntil`:

```json
{ "ok": true, "email": "123456789@qq.com", "client": "quick_app",
  "clients": [ { "client": "quick_app", "totalSeconds": 18000, "daySeconds": 18000 },
               { "client": "site", "totalSeconds": 600, "daySeconds": 120 } ],
  "accepted": 0, "daySeconds": 18000, "totalSeconds": 18600, "level": 12,
  "dailyReached": true, "cooldownReason": "daily_cap",
  "cooldownUntil": 1762905600000, "message": "今日听歌时长已累计满" }
```

心跳间隔冷却回 HTTP 429 `listen_cooldown`, 附 `retryAfter`, `cooldownUntil` 与 `cooldownReason: "heartbeat_interval"`, 不落流水.

`daySeconds`, `totalSeconds` 与 `level` 兼容字段均保留.
```

### 登录状态退出

`POST /api/user/logout`, 请求体 `{}`; 作废当前登录状态秘钥.

成功响应(200): `{ "ok": true, "email": "123456789@qq.com", "client": "quick_app", "message": "已退出登录" }`; 只作废当前会话, 另一端不受影响.

### 登录状态续期

`POST /api/user/refresh`, 请求体 `{}`; 重新签发登录状态秘钥.

成功响应(200): `{ "ok": true, "email": "123456789@qq.com", "client": "quick_app", "issuedAt": 1762264800000, "expiresAt": 1762869600000, "message": "..." }`

### 健康检查

`GET /api/health` 回 `{ "ok": true, "service": "crying-music-code", "time": 毫秒 }`, 不需要客户端识别码.

## 错误码

失败响应固定为 `{ "ok": false, "code": "...", "message": "..." }`, 个别错误附带补充字段.

| HTTP | code | 含义 |
|:---:|:---:|:---:|
| 400 | bad_request | 请求体不是合法 JSON 或为空, 或听歌上报的秒数不是正整数 |
| 400 | invalid_email | 邮箱格式不正确 |
| 400 | invalid_code | 验证码不是六位数字 |
| 400 | no_code | 没有待校验的验证码, 或已被新验证码覆盖 |
| 400 | expired | 验证码已过期 |
| 400 | attempts_exceeded | 失败次数用尽, 需要重新获取 |
| 400 | bad_code | 验证码不正确, 附带 remaining 剩余次数 |
| 401 | unauthorized | 客户端识别码无效 |
| 401 | session_client_mismatch | 会话所属客户端类型与本次来源不一致 |
| 404 | bad_request | 接口不存在 |
| 405 | bad_request | 请求方法不匹配 |
| 409 | protocol_too_new | 客户端协议版本高于服务端, 附带 serverProtocolVersion |
| 409 | protocol_unsupported | 服务端不再支持客户端协议版本, 附带 serverProtocolVersion |
| 429 | cooldown | 发送过于频繁, 附带 retryAfter 等待秒数 |
| 429 | daily_limit | 该邮箱当日获取次数已达上限 |
| 429 | listen_cooldown | 心跳间隔冷却中, 附带 retryAfter, cooldownUntil 与 cooldownReason |
| 401 | session_required | 缺少登录状态秘钥, 或该秘钥不存在 |
| 401 | session_expired | 登录状态已退出或已过期 |
| 500 | internal_error | 服务内部错误 |
| 502 | smtp_failed | 邮件投递失败, 本次验证码已撤销 |

## 配置

全部配置项来自 `.env`, 必填项缺失时服务拒绝启动.

| 键 | 默认值 | 说明 |
|:---:|:---:|:---:|
| API_HOST | 0.0.0.0 | 监听地址; 留空表示不指定地址, 由系统按默认的双栈地址监听 |
| API_PORT | 26714 | 监听端口 |
| PROTOCOL_VERSION | 2 | 服务端当前通信协议主版本号, 作为响应头 X-Protocol-Version 回传 |
| MIN_PROTOCOL_VERSION | 1 | 支持的最低通信协议主版本号, 低于它回 409 protocol_unsupported |
| CLIENT_SECRET | 无(必填) | 桌面端客户端识别码, 同时用于来源识别与登录凭证签名 |
| SITE_CLIENT_SECRET | 无(必填) | 网页端客户端识别码, 与桌面端并存 |
| DB_FILE | ../data/cryingmusic.sqlite | 数据库文件, 相对路径按服务目录解析 |
| CODE_TTL_SECONDS | 600 | 验证码有效期(秒) |
| SEND_COOLDOWN_SECONDS | 60 | 同一邮箱两次发送的最短间隔(秒), 跨端共用 |
| SEND_DAILY_LIMIT | 10 | 同一邮箱 24 小时内最多发送次数, 跨端共用 |
| VERIFY_MAX_ATTEMPTS | 5 | 同一验证码允许的失败次数 |
| BODY_LIMIT_BYTES | 8192 | 请求体上限(字节) |
| SESSION_KEEP_DAYS | 7 | 登录状态秘钥的有效天数 |
| LISTEN_CHUNK_SECONDS | 10 | 一次听歌上报计入的秒数, 也是服务端判定上报间隔的基准 |
| LISTEN_DAILY_MAX_SECONDS | 18000 | 桌面端每天最多计入的听歌秒数 |
| LISTEN_DAILY_MAX_SITE_SECONDS | 18000 | 网页端每天最多计入的听歌秒数, 与桌面端独立 |
| LISTEN_COOLDOWN_SECONDS | 5 | 同一邮箱同一端两次听歌上报的最短间隔(秒) |
| SMTP_HOST | 无(必填) | SMTP 服务器地址 |
| SMTP_PORT | 465 | SMTP 端口 |
| SMTP_SECURE | true | 是否直接使用 TLS |
| SMTP_USER | 无(必填) | 发件邮箱 |
| SMTP_PASSWORD | 无(必填) | 发件邮箱的授权码或密码 |
| SMTP_SIGNATURE | Crying-Music | 邮件尾部签名 |

## 运行

依赖用 pnpm 管理; better-sqlite3 是原生模块, 需要允许它执行安装脚本, 因此 `pnpm-workspace.yaml` 里放行了 `allowBuilds`.

```bash
pnpm install
pnpm run start     # 前台运行
pnpm run dev       # 文件变更自动重启
pnpm run typecheck # 只做类型检查, 不产出编译产物
```

包管理器把 store 放在用户目录时, 沙箱化的开发环境可能拒绝写入; 必要时用 `pnpm install --store-dir ./.pnpm-store` 把 store 放进服务目录.

## 数据

- `codes`: 待校验的验证码, 按邮箱与客户端类型隔离, 每端只保留最新一条, 只存摘要
- `send_log`: 发送流水, 用于冷却与每日上限
- `users`: 验证通过的邮箱与首末次出现, 登录次数
- `login_events`: 每次登录的时间与来源地址
- `sessions`: 登录状态秘钥, 每个邮箱每端只保留最新一条, 记录签发与到期时刻
- `listen_events`: 听歌上报流水, 按邮箱, 端与日期累计, 双端各自按每日上限截断

过期一天的验证码与两天前的发送流水由服务每十分钟清理一次.

## 安全说明

- 验证码只存摘要, 客户端识别码与摘要比对都走常量时间比较
- 接口按请求头里的客户端识别码验证客户端来源并区分类型, 识别码不出现在 URL 与日志里
- 邮件投递失败时撤销本次验证码, 不让冷却时间白白占掉
- 登录凭证的签名可离线复核, 但识别码随客户端分发, 它的作用限于发现本地文件被改动与验证客户端来源, 不是登录用户的身份凭证; 登录用户身份由 `X-Session-Key` 验证
- 登录状态秘钥用于识别请求属于哪个邮箱, 它随客户端与请求头传递, 只做个性化数据归属, 同样不作为权限凭证
