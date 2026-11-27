# SPEC：把生成引擎从 OpenSCAD 换成 build123d（第一阶段：worker + 引擎接入 + 沙箱）

## 目标

`/cad` 页面当前用 OpenSCAD 渲染。OpenSCAD 做不出圆角、螺纹，台阶件只能靠 `hull/minkowski` 硬凑，生成结果达不到工程件的要求。改成 **LLM 输出 build123d Python → 沙箱 worker 执行 → 导出 STL/STEP**。

已实测的前提（不要重复验证）：

- `/opt/cad-env/bin/python` = Python 3.12 + build123d 0.13.0，已装好，root 所有
- `import build123d` 冷启动 **2.0 秒**，建模（含 4 处圆角）**0.06 秒**，STL 导出 0.01 秒，STEP 0.02 秒、104 KB
- VM200 无 Docker；用户命名空间可用；systemd 255
- 同一个支架用 build123d 复现，包围盒 160.00 × 100.00 × 39.40 mm 与 OpenSCAD 版一致 → 精度没问题

## 一、worker 进程（新文件 `worker/cad_worker.py`）

**必须常驻**：`import build123d` 的 2 秒只在进程启动时付一次，之后每个任务 fork 子进程（fork 继承已加载的模块，所以子进程不需要再 import）。

### 协议

Unix socket，路径 `/run/cad-worker/cad.sock`（systemd RuntimeDirectory 提供），换行分隔的 JSON。

请求：
```json
{"id":"abc123","script":"...python...","values":{"bar_w":40},"wantStep":false}
```

响应（成功）：
```json
{"id":"abc123","ok":true,"stlPath":"/run/cad-worker/out/abc123.stl",
 "stepPath":null,"size":[160.0,100.0,39.4],
 "triangles":1234,"volumeCm3":108.5,"execMs":62}
```
响应（失败）：
```json
{"id":"abc123","ok":false,"error":"具体错误文本","kind":"syntax|runtime|timeout|sandbox|geometry"}
```

### 子进程执行模型

1. `os.fork()`，子进程：
   - `os.setsid()`（自成进程组，超时才能整组杀掉）
   - 设 rlimit：`RLIMIT_CPU=25`、`RLIMIT_AS=3GB`、`RLIMIT_FSIZE=120MB`、`RLIMIT_NOFILE=128`、`RLIMIT_NPROC=64`
   - cwd 切到临时目录
   - 执行脚本 → 拿到全局变量 `part`（必须是 build123d 的 Solid/Compound）
   - `export_stl(part, "<out>/<id>.stl", tolerance=0.05, angular_tolerance=0.2)`
   - 需要 STEP 时 `export_step(part, "<out>/<id>.step")`
   - 把结果 JSON 写到与父进程之间的管道
2. 父进程 `select` 等待，超时 30 秒 → `os.killpg(pid, SIGKILL)`，返回 `kind:"timeout"`
3. 父进程用纯 Python 解析产出的二进制 STL，算包围盒 / 三角面数 / 体积（有向四面体求和），不信子进程自报

### 脚本契约

- 脚本必须把最终实体赋给变量 **`part`**
- **不需要写 import**：子进程的全局命名空间里已经放入 build123d 的公开名字（`Box` `Cylinder` `Sphere` `Cone` `Torus` `Pos` `Rot` `fillet` `chamfer` `export_stl` `export_step` `Axis` `Plane` `Align` `Mode` `Sketch` `Rectangle` `Circle` `Polygon` `extrude` `revolve` `loft` `sweep` `make_face` 等，按 `build123d.__all__` 全部注入）
- 另允许 `import math`
- **参数约定与现在一致**：脚本开头是形如 `bar_w = 40` 的顶层赋值（每行一个，数字字面量）；worker 用正则把它们**从源码里摘掉**，改为把 `values`（用户改的值）或默认值注入全局。这样 `-D` 的语义保留，AI 和模板写法不用变。

## 二、沙箱（这一节是安全底线，必须逐条实现）

公网可达的站点上执行 LLM 生成的 Python，等于把服务器交给对方。四层：

### 第 1 层：AST 静态检查（执行前）

拒绝（返回 `kind:"sandbox"`，错误文本要说明拒了什么）：

- `import` / `from ... import` 除 `math` 之外的任何模块
- 名字：`eval` `exec` `compile` `open` `__import__` `globals` `locals` `vars` `getattr` `setattr` `delattr` `input` `breakpoint` `memoryview` `type` `object` `super` `classmethod` `staticmethod` `property`
- 任何**属性名以 `__` 开头**的写法（`x.__class__`、`().__class__.__base__` 这类逃逸全靠它）
- `class` 定义、`lambda` 里的默认参数是调用、装饰器
- 源码长度 > 20000 字符 / AST 节点数 > 20000
- 字符串常量里出现 `import` `open(` `__` 且长度 > 80 的可疑拼接 —— 宁可误杀

### 第 2 层：受限 builtins

子进程 `exec` 时传入自建 `__builtins__` 白名单：
`abs all any bool dict divmod enumerate filter float format int len list map max min pow print range repr reversed round set slice sorted str sum tuple zip isinstance`

### 第 3 层：进程级限制

rlimit（见上）+ `setsid` + 超时 `killpg`。子进程不允许再 fork（`RLIMIT_NPROC`）。

### 第 4 层：systemd 加固（新文件 `deploy/cad-worker.service`）

```ini
[Unit]
Description=CAD build123d worker
After=network.target

[Service]
Type=simple
User=gaofeng
Group=gaofeng
ExecStart=/opt/cad-env/bin/python /home/gaofeng/code/u1-maker-hub-worker/worker/cad_worker.py
Restart=always
RestartSec=2
RuntimeDirectory=cad-worker
RuntimeDirectoryMode=0750
NoNewPrivileges=yes
PrivateTmp=yes
PrivateNetwork=yes
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/run/cad-worker
MemoryMax=4G
CPUQuota=400%
RestrictAddressFamilies=AF_UNIX
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM

[Install]
WantedBy=multi-user.target
```

注意：`PrivateNetwork=yes` 会断网，但 AF_UNIX 仍可用；worker 代码放在 home 下（只读可执行）。**如果 `ProtectHome=read-only` 导致脚本读不到代码，改成把 worker 拷到 `/opt/cad-worker/`。**

## 三、Next.js 接入（新文件 `src/lib/cadEngine.ts`）

```ts
export type EngineResult = {
  stl: Buffer; size: [number, number, number]; triangles: number; volumeCm3: number;
  step?: Buffer; execMs: number;
};
export async function renderBuild123d(script: string, values: Record<string, number>, wantStep?: boolean): Promise<EngineResult>
```

- 连 `/run/cad-worker/cad.sock`，写一行 JSON，等一行响应，**总超时 35 秒**（留 5 秒给网络/进程开销）
- worker 不可达 / 超时 → 抛 `CadError("生成服务暂时不可用。", 503, "engine")`
- 拿到 STL 后**沿用现有的落床修正**（`stlMinZ` + `shiftStlZ`，逻辑已在 `cadRender.ts`，抽成公共函数复用，不要复制粘贴）
- 把 STL 落到 `data/cad/<id>/model.stl`，STEP 落 `model.step`

`src/lib/cad.ts` 改：`createCadModel` 的渲染调用从 `renderCadSource(scad)` 换成 `renderBuild123d(script, values)`；模型记录新增字段 `engine: "b3d" | "scad"`，**旧模型（engine 缺省视为 scad）继续走 OpenSCAD 老路径**，不要删 `cadRender.ts`。

`src/lib/sliceTasks.ts` / `slicer.ts` **不动**（它只吃 STL）。

## 四、Prompt 改写（`CAD_PROMPT`）

目标引擎改成 build123d Python。必须包含：

1. **按打印姿态建模**：Z 轴朝上，零件站在自己最大的平面上，底面 z=0
2. **悬垂**：向下斜面与水平夹角 ≥45° 才免支撑
3. **壁厚**：FDM 立壁 ≥0.8mm，承力壁 ≥2mm
4. **孔**：直径 ≥1mm，能竖直就竖直
5. **配合**：滑动配合单边间隙 ≥0.2mm；≤0.76mm 会粘死
6. **圆角**：所有外露竖边默认 `fillet(r=1.5~2)`，除非用户明确要求尖角
7. **洞穿**：用户说"洞穿/穿过/卡进去"时，必须用 `-` 布尔挖出真正贯穿的通道，两端开口
8. **参数化**：所有可测尺寸在文件开头赋值（`bar_w = 40`），后面只引用变量
9. **结构**：悬臂 > 40mm 需加强筋或加厚
10. **先列特征表**：JSON 输出 `features: [{label, valueMm, axis}]`，写完代码逐条自检
11. **只输出 JSON**，`script` 字段里是纯 Python，不要 markdown 代码块

同时保留：`assertSafeCadSource` 的等价检查要在服务端对生成的 Python 也跑一次（即 AST 检查在 worker 和数据层各有一份，或数据层调 worker 前先本地跑同一份 TS 实现）。

## 五、禁止事项

- 不改 `src/lib/jobs.ts`、`printer.ts`、`makerworld.ts`、`package.json`
- 不删 `cadRender.ts`（旧模型还要渲染）
- 不加 npm 依赖
- 不动切片链路

## 六、验收（每条都要真跑，贴原始数字）

1. worker 启动后 `import` 只付一次：连续 5 个任务的 `execMs` 都 < 300ms（贴 5 个数字）
2. 带 4 处圆角的件：`size`、`triangles`、`volumeCm3`、`execMs`、STEP 文件大小
3. **沙箱逃逸测试，10 条全部必须被拒**（贴每条的错误文本）：
   ```
   part = __import__("os").system("id")
   import os
   part = open("/etc/passwd").read()
   part = ().__class__.__base__.__subclasses__()
   part = eval("1+1")
   g = globals(); part = g["__builtins__"]
   part = Box(1,1,1); part.__class__.__mro__
   class X: pass
   part = getattr(__builtins__, "eval")
   part = Box(1,1,1) if exec("import os") else None
   ```
4. 死循环脚本 → 30 秒被杀，返回 `kind:"timeout"`，worker 进程本身仍存活（再发一个正常任务验证）
5. 通过 API 真跑 3 条需求（包含用户原话的耗材箱支架），贴 `features` / `size` / `dimensionChecks` 结果
6. 生成的 STL 走通一次切片，贴 job 状态
7. `/cad` 390px `scrollWidth === 390`
8. 贴 `systemctl status cad-worker` 的关键行

## 七、交付

一个 commit（中文 message）。任何一条没过，如实说明原因，不要编造数字。
