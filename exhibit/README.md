# 展台扫码领取

1. 在展台电脑上双击 **Start Exhibit.cmd**，保持启动窗口开启。浏览器会打开本机展台版。
2. 把展台电脑和观众手机连到同一个能互访的 Wi-Fi 或展台热点。
3. 写下问题，画符号，抽牌并翻开三张。点击 **View your reading**，再点击 **Take your reading**。
4. 手机扫结果页里的二维码，点击 **Save image** 把整张占卜结果图保存到自己的设备。

每轮有独立链接。结果临时保存在展台电脑，链接可用两小时。关闭展台服务后，已经保存到手机的图片仍可查看。

若电脑同时连着多个网络，可运行 `node exhibit/serve.mjs --open --phone-host <展台网络的 IPv4 地址>` 选择用于二维码的地址。GitHub Pages 版本支持直接下载图片。

二维码由 Kazuhiko Arase 的 [qrcode-generator 2.0.4](https://github.com/kazuhikoarase/qrcode-generator) 生成，采用 MIT 许可证。
