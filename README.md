# Live2D Studio Pro Demo（星野 澪）

24 层 Nano Banana 全身 Live2D 风格实时交互 WebGL 角色 Demo，支持 3 套全身换装、独立肩/肘双臂关节、5 条头发物理链、3 件物理配饰、5 种发色染色、麦克风口型同步与 MediaPipe AI 全身+面部动捕。

- **在线预览**：https://qwyqq.github.io/live2d-demo/?lang=zh

## 目录结构
- `index.html`：打包好的单文件成品（GitHub Pages 直接发布入口）
- `build_live2d.mjs`：图层抠像、双臂/侧发拆分、地标校准与单文件打包脚本
- `viewer/`：WebGL 运行时与界面源码（`template.html`、`runtime.js`、`extras.js`、`i18n.js`）
- `raw/`：Nano Banana 生成的原画与分层素材

## 本地 / 云端（Codespaces）修改并重新打包
```bash
npm install
node build_live2d.mjs
cp dist/index.html index.html
```

## 动画回归测试
在项目目录运行 node tracking.test.cjs。浏览器测试需要本机 Chrome 和 playwright-core（npm install --no-save playwright-core），运行 node animation.test.cjs。
运行 node performance.test.cjs 检查互动、待机、口型及帧率上限。口型预览中选择自动可恢复语音驱动。
运行 node arms.test.cjs 检查左右挥手与肘部滑杆。双击参数行解除固定。
