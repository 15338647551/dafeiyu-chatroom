# 大肥鱼聊天室

纯静态在线聊天室，无需后端。基于 MQTT over WebSocket（EMQX 公共 broker），直接部署在 GitHub Pages 即可使用。

## 使用

打开页面后自动进入 `#lobby` 房间，右上角 ⚙ 可改昵称、切换或新建房间。把带 `?room=xxx` 参数的链接发给别人，就能进同一个房间聊天。

- Enter 发送，Shift+Enter 换行
- 支持表情快捷插入
- 显示在线人数与历史消息（内存级，刷新不保留）

## 部署

推送到 GitHub 仓库后，在 Settings → Pages → Build and deployment 里选 `main` 分支根目录，保存即可。

## 说明

公共 MQTT 服务器是公开的，任何人订阅同一房间号都能看到消息，不要发敏感信息。想私有化可把 `app.js` 里的 `BROKER` 换成自己的 MQTT WebSocket 地址。
