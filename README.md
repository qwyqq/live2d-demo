# 星野澪 · 3D 角色展示与 Live2D 动捕

[打开 3D 展示](https://qwyqq.github.io/live2d-demo/) · [运动泳装](https://qwyqq.github.io/live2d-demo/?outfit=swim&full=1) · [水手服](https://qwyqq.github.io/live2d-demo/?outfit=sailor&full=1) · [360° 环绕](https://qwyqq.github.io/live2d-demo/?full=1&spin=1) · [查看全身侧面](https://qwyqq.github.io/live2d-demo/?view=right&full=1) · [进入 2.5D 动捕](https://qwyqq.github.io/live2d-demo/live2d.html?lang=zh)

## 3D 首页

首页默认穿分体运动泳装。点底栏「换装」切换水手服和运动泳装，保留姿势、表情和当前视角。

点「360°」自动环绕，点「暂停」停在当前角度。左右或上下拖动画面都能完整转一圈。点「全身」或「半身」切换取景，点「复位」恢复初始姿势。「更多」里可以切换正面、左右侧面、背面和三种背景，还能直接查看头部、上衣、下装和鞋履。

在「更多」里点「复制视角」，可以分享当前的服装、背景、角度及取景。打开链接时画面停在该角度，方便对照细节，例如[左后 234°、俯仰 5°](https://qwyqq.github.io/live2d-demo/?outfit=swim&yaw=234&pitch=5)。若浏览器限制剪贴板，菜单会显示可手动复制的链接。

- 手机双指捏合缩放，双指同向拖动平移。电脑滚轮缩放，右键或按住 Shift 拖动平移。双击某处放大，再双击回到原来的取景。
- 键盘聚焦画面后，方向键每次旋转 15°，Shift 加方向键平移，加减键缩放，空格切换环绕，Home 复位。
- 「转头」「微笑」「口型」「挥手」可以组合使用。口型演示无声。鼠标移动或轻点画面时，人物会看向指针。
- 挥手时前臂先抬起，手指逐渐展开，放下后恢复自然弯曲。手机竖屏会临时为手臂留出空间，动作结束后恢复原取景。挥手期间手动缩放或平移会保留新的取景。
- 「拍照」下载当前构图的透明 PNG。「更多」里的「导出当前姿势」下载当前服装和姿势的静态 GLB，单位为米，脚底位于地面。文件保留网格、贴图和节点层级，不包含骨骼动画或 VRM 扩展。网页的动态边缘光由着色器计算，在其他查看器中光照会有差异。
- 链接参数 `outfit=swim|sailor`、`view=front|left|right|back`、`full=1` 和 `spin=1` 可以组合使用。指定 `focus=head|jacket|outfit|shoes` 会切到相应的细节视角。为兼容旧链接，单独使用 `focus=jacket` 时显示水手服。
- `yaw` 和 `pitch` 分别指定水平旋转角度和俯仰角度，单位为度，`yaw` 优先于 `view`。用 `theme=night|dawn|paper` 指定背景。手动缩放、平移后的链接还会保存取景中心和范围，换设备后会按屏幕比例限制缩放。
- 需要支持 WebGL 2 和 import maps 的浏览器。摄像头动捕和麦克风口型在独立的 2.5D 页面。

`index.html` 将首页请求和参数转到 `portrait/`。模型按照原画的正面比例建模，复用原画的肤色、腮红和虹膜。发片、发夹、衣领、蝴蝶结、上衣、裙褶与四肢分别生成网格。侧面和背面的形状根据正面设计推定。

### 3D 换装

`portrait/form.js` 定义体型截面与关节位置。`body.js` 生成两套服装共用的身体区域，`rig.js` 负责骨骼、蒙皮权重和腿部逆向运动学。`wardrobe.js` 在首次换装时生成网格，后续切换复用同一套骨骼和已生成的衣服。完全遮住的身体区域通过可见性切换，导出时也会排除隐藏网格。

`hair-motion.js` 为每侧马尾建立六段骨骼，按头部姿势和上臂位置计算回摆和避让。旋转视角不会给发束施加额外的摆动力。开启系统的「减少动态效果」后，发束会直接跟随姿势。

`hands.js` 让手指的曲面和骨骼共享关节位置。手指和袖口先分别计算权重，再按材质合并。每帧渲染前，`rig.js` 由骨骼更新网格的包围球，便于查看局部细节时跳过画面外的部件。

新增造型时，在 `wardrobe.js` 注册名称、生成函数和遮挡区域。用 `torsoPoint`、`armPath`、`legPoint` 取衣料表面的位置，为外套和配饰添加余量，再用 `rig.bind` 绑定对应区域。上衣、裤腰和蝴蝶结都随体型截面更新。

### 本地预览与验证

使用 Node.js 20.9 或更高版本。仓库中已包含 Three.js、导出器和原画图层，静态部署无需构建。以项目根目录为 HTTP 服务目录，打开 http://localhost:3000/ 。

```bash
npm ci
npm run build:portrait
npm run test:portrait
python3 -m http.server 3000
```

`npm run build:portrait` 从 `live2d.html` 同步脸部图层到 `portrait/art.js`。更新 Three.js 时，另用 `npm run build:3d` 更新共享的 `studio3d/vendor/`。`npm run test:portrait` 使用 Chromium 测试手机和桌面布局、动作、低帧率发束、视角链接、透明 PNG、换装、两套服装的 GLB 导出和 WebGL 不可用时的入口。设置 `ART_URL` 可在部署后复测公开首页。

## 2.5D 动捕

24 层 Live2D 风格实时交互 WebGL 角色，支持 3 套全身换装、独立肩肘关节、5 条头发物理链、3 件配饰、5 种发色、麦克风口型同步与 MediaPipe 全身和面部动捕。

### 2.5D 目录结构
- `index.html`：3D 首页，自动进入 `portrait/`。原 2.5D 单文件保存在 `live2d.html`
- `build_live2d.mjs`：图层抠像、双臂/侧发拆分、地标校准与单文件打包脚本
- `viewer/`：WebGL 运行时与界面源码（`template.html`、`runtime.js`、`extras.js`、`i18n.js`）
- `raw/`：Nano Banana 生成的原画与分层素材

### 2.5D 手机操作

在宽度不超过 960 像素的窗口中，点底栏的换装、表情、动作、口型或参数即可展开对应面板。再次点同一按钮或按 Esc 收起。顶部工具栏可以左右滑动。切换横竖屏时保留当前动作和造型。

### 2.5D 本地修改与打包

使用 Node.js 20.9 或更高版本。修改 `viewer/` 或素材后，重新打包并更新2.5D 页面。

```bash
npm ci
npm run build
cp dist/index.html live2d.html
npm test
```

### 2.5D 动画回归测试

`npm test` 会检查动捕、手势、换装、手臂动作、情绪、待机、口型、WebGL 上传量、手机布局和低帧率动画计时。浏览器测试直接加载根目录的 `live2d.html`，截图保存在 `debug/`。需要已安装的 Chrome 或 Chromium，可以通过环境变量 `CHROME_PATH` 指定可执行文件。动捕测试使用模拟输入，无需打开真实摄像头或麦克风。

- `node render.test.cjs /path/to/original.html` 在同一浏览器内对比两个版本的待机、眨眼、网格和图层拆解画面，检查画面是否一致并输出逐帧缓冲区上传次数和字节数。适用于预期画面不变的渲染优化。
- `npm run soak -- 20` 运行 20 分钟，循环切换横竖屏、服装、动作和待机状态，检查动画时钟、顶点数据、图层数量及 WebGL 错误。

口型预览中选择自动可恢复语音驱动。双击参数行可解除固定。

### 2.5D 转身演示

用 `live2d.html?lang=zh&demo=depth` 打开页面可直接进入半身特写并演示左右转身。系统开启减少动态效果时不会自动播放。在动作面板点「左右转身」可以再次演示。

顶部「2.5D」切换原版与立体效果。参数面板可调立体强度和光源方向。立体效果基于现有分层网格和贴图，刘海投影使用原画透明度近似计算。图层拆解时自动淡出立体效果，便于检查各层。

## 独立 3D 原型

运行 `npm ci` 和 `npm run build:3d`，再用 `python3 -m http.server 3000 --directory studio3d` 启动本地服务。打开 http://localhost:3000/ 。入口和依赖独立于根目录的 2.5D 页面。

模型由 Three.js 程序化构建。拖动旋转，滚轮或双指缩放，点「复位」回到正面。可切换衣服配色、发色和微笑，点「挥手」播放动作。「导出 GLB」会保存当前姿势和材质的静态模型，不含动作片段、蒙皮骨骼或 VRM 扩展。侧面和背面是根据正面造型设计的。

运行 `npm run test:3d` 检查浏览器渲染和 GLB 导出，结果输出到 debug/。
