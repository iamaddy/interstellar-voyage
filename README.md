# 星际穿越 · Interstellar Voyage

一款竖屏优先、同时适配电脑横屏的 3D 硬科幻飞行游戏。驾驶飞船离开地球，穿过小行星带、土星环、星云和黑洞边缘，经由虫洞抵达新的家园。

A 3D hard-sci-fi flight game for the browser — portrait-first for phones, full-window landscape on desktop. Fly from Earth through the asteroid belt, Saturn's rings, a nebula and the edge of a black hole, then through a wormhole to a new world.

![Landscape](docs/screenshots/landscape.jpg)

| 七个章节 | 手机竖屏 |
|---|---|
| ![Chapters](docs/screenshots/chapters.jpg) | ![Portrait](docs/screenshots/portrait.jpg) |

## 在线游玩 / Play

- https://makegame.store/games/interstellar/

## 玩法 / How to play

| | 手机 / Touch | 电脑 / Desktop |
|---|---|---|
| 转向 Steer | 拖动 drag | 拖动鼠标，或 方向键 / WASD |
| 加速 Boost | 按住右下角「加速」按钮 | 按住右键，或 空格 / Shift |
| 视角 View | 「驾驶舱」按钮 | C |
| 暂停 Pause | 右上角按钮 | Esc / P |

- 松手后飞船保持惯性；沿途收集能量粒子维持生命系统。
- 敌方无人机进入航向前方时会自动锁定并开火；转向可以躲开它们的等离子弹。
- 偏离航线时，屏幕边缘的三角箭头和航线上的三角路标会指回去。

## 七个章节 / Chapters

1. 离开地球 — Leaving Earth
2. 死亡陨石带 — The Asteroid Belt
3. 土星之环 — Saturn's Rings
4. 星云迷航 — Lost in the Nebula
5. 黑洞边缘 — The Edge of Tartarus
6. 时空之外 — Beyond Spacetime (wormhole)
7. 新世界 — A New World

## 本地运行 / Run locally

纯静态网页，无需构建。three.js 已随仓库放在 `vendor/`，不依赖任何外部 CDN。
Plain static files, no build step. three.js is vendored in `vendor/`; no external CDN is needed.

```bash
python3 tools/devserver.py 5179
```

然后打开 http://localhost:5179 。任何静态服务器都可以（不能直接用 `file://` 打开，因为使用了 ES modules）。

调试：控制台里的 `__dbg` 提供 `startChapter(i)`、`sim(sec)` 等辅助函数。

## 目录 / Layout

```
index.html        HUD、菜单与样式
js/main.js        主循环、飞行、相机、引导、HUD
js/combat.js      敌方无人机与自动锁定射击
js/ship.js        程序化飞船模型
js/blackhole.js   黑洞（引力透镜着色器）
js/planet.js      行星与星环
js/sky.js         星空与星云
js/pools.js       小行星、能量粒子等实例池
js/levels.js      七个章节的配置
js/audio.js       音效与环境声（采样 + 程序化合成兜底）
audio/            音效与环境声文件
vendor/three/     three.js r160（MIT）
promo/            宣传片导演脚本与配乐生成脚本
sfx_src/          音效生成与处理脚本（需要自己的 ElevenLabs API key）
tools/devserver.py 本地开发服务器
```

## 许可 / License

- 代码：MIT，见 [LICENSE](LICENSE)。
- three.js：MIT，见 [vendor/three/LICENSE](vendor/three/LICENSE)。
- `audio/` 中的音效与环境声由 [ElevenLabs](https://elevenlabs.io) 生成，不适用 MIT 许可；使用时请遵守 ElevenLabs 的服务条款并保留署名。
- Sound effects and ambience in `audio/` were generated with [ElevenLabs](https://elevenlabs.io) and are not covered by the MIT license; their use is subject to ElevenLabs' terms, with attribution.

### 小红书小工具 / Xiaohongshu mini tool

`tools/build-xhs.sh` builds `interstellar-xhs.zip` for Xiaohongshu 小工具 (offline H5 container: no network, no inline scripts, no .mp3). It bundles the game into one classic script with esbuild and embeds re-encoded audio as base64. Needs `esbuild`, `ffmpeg`, `python3`:

```bash
ESBUILD=/path/to/esbuild ./tools/build-xhs.sh
```
