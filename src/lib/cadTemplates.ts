import type { CadParameter } from "./cadTypes.ts";

export type CadTemplate = {
  id: string;
  name: string;
  summary: string;
  tags: string[];
  params: CadParameter[];
  scad: string;
};

const lBracketParams: CadParameter[] = [
  { key: "longArm", label: "长臂", value: 60, min: 20, max: 200, step: 1, unit: "mm" },
  { key: "shortArm", label: "短臂", value: 40, min: 20, max: 200, step: 1, unit: "mm" },
  { key: "bracketWidth", label: "宽度", value: 20, min: 8, max: 100, step: 1, unit: "mm" },
  { key: "wallThickness", label: "壁厚", value: 4, min: 1, max: 15, step: 0.5, unit: "mm" },
  { key: "screwHoleDiameter", label: "螺丝孔径", value: 4.5, min: 1, max: 15, step: 0.5, unit: "mm" },
  { key: "holeEdgeDistance", label: "孔中心距边", value: 10, min: 4, max: 40, step: 1, unit: "mm" },
  { key: "holesPerArm", label: "每臂孔数", value: 1, min: 1, max: 2, step: 1, unit: "个" },
];

const uClampParams: CadParameter[] = [
  { key: "cableOuterDiameter", label: "线缆外径", value: 8, min: 2, max: 40, step: 0.5, unit: "mm" },
  { key: "wallThickness", label: "壁厚", value: 3, min: 1, max: 10, step: 0.5, unit: "mm" },
  { key: "clampWidth", label: "夹宽", value: 20, min: 10, max: 100, step: 1, unit: "mm" },
  { key: "baseLength", label: "底座长度", value: 30, min: 15, max: 150, step: 1, unit: "mm" },
  { key: "baseThickness", label: "底座厚度", value: 4, min: 1, max: 15, step: 0.5, unit: "mm" },
  { key: "screwHoleDiameter", label: "螺丝孔径", value: 4.5, min: 1, max: 15, step: 0.5, unit: "mm" },
];

const bearingBlockParams: CadParameter[] = [
  { key: "innerDiameter", label: "内径", value: 22, min: 4, max: 100, step: 0.5, unit: "mm" },
  { key: "outerDiameter", label: "外径", value: 40, min: 8, max: 140, step: 0.5, unit: "mm" },
  { key: "height", label: "高度", value: 12, min: 4, max: 100, step: 1, unit: "mm" },
  { key: "screwHoleDiameter", label: "螺丝孔径", value: 4.5, min: 1, max: 15, step: 0.5, unit: "mm" },
  { key: "holeCenterDistance", label: "孔中心距", value: 30, min: 4, max: 120, step: 1, unit: "mm" },
];

const deskClampParams: CadParameter[] = [
  { key: "deskThickness", label: "桌板厚度", value: 20, min: 5, max: 100, step: 1, unit: "mm" },
  { key: "cableOuterDiameter", label: "线缆外径", value: 8, min: 2, max: 40, step: 0.5, unit: "mm" },
  { key: "clampDepth", label: "夹持深度", value: 30, min: 10, max: 120, step: 1, unit: "mm" },
  { key: "screwHoleDiameter", label: "螺丝孔径", value: 4.5, min: 1, max: 15, step: 0.5, unit: "mm" },
];

const mountPlateParams: CadParameter[] = [
  { key: "plateLength", label: "长", value: 80, min: 20, max: 240, step: 1, unit: "mm" },
  { key: "plateWidth", label: "宽", value: 50, min: 20, max: 240, step: 1, unit: "mm" },
  { key: "plateThickness", label: "厚", value: 4, min: 1, max: 20, step: 0.5, unit: "mm" },
  { key: "holeDiameter", label: "孔径", value: 4.5, min: 1, max: 20, step: 0.5, unit: "mm" },
  { key: "holeSpacing", label: "孔间距", value: 25, min: 5, max: 100, step: 1, unit: "mm" },
  { key: "holeColumns", label: "孔列数", value: 3, min: 1, max: 8, step: 1, unit: "个" },
  { key: "holeRows", label: "孔行数", value: 2, min: 1, max: 8, step: 1, unit: "个" },
];

const standoffParams: CadParameter[] = [
  { key: "outerDiameter", label: "外径", value: 12, min: 3, max: 100, step: 0.5, unit: "mm" },
  { key: "innerDiameter", label: "内径", value: 5, min: 1, max: 90, step: 0.5, unit: "mm" },
  { key: "height", label: "高度", value: 20, min: 3, max: 150, step: 1, unit: "mm" },
];

const spoolShelfParams: CadParameter[] = [
  { key: "bar_w", label: "铝条宽", value: 40, min: 10, max: 120, step: 1, unit: "mm" },
  { key: "bar_t", label: "铝条厚", value: 16, min: 5, max: 80, step: 1, unit: "mm" },
  { key: "clr", label: "配合间隙", value: 0.4, min: 0, max: 2, step: 0.1, unit: "mm" },
  { key: "tunnel_len", label: "包裹长度", value: 26, min: 10, max: 120, step: 1, unit: "mm" },
  { key: "wall", label: "夹壁厚", value: 5, min: 2, max: 15, step: 0.5, unit: "mm" },
  { key: "shelf_len", label: "托板长", value: 160, min: 60, max: 260, step: 1, unit: "mm" },
  { key: "shelf_w", label: "托板宽", value: 100, min: 40, max: 260, step: 1, unit: "mm" },
  { key: "plate_t", label: "托板厚", value: 5, min: 2, max: 20, step: 0.5, unit: "mm" },
  { key: "lip_h", label: "挡边高", value: 8, min: 0, max: 40, step: 1, unit: "mm" },
  { key: "rib_len", label: "加强筋长", value: 30, min: 0, max: 120, step: 1, unit: "mm" },
  { key: "rib_drop", label: "加强筋下探", value: 22, min: 0, max: 80, step: 1, unit: "mm" },
  { key: "screw_d", label: "锁紧螺丝孔", value: 5.5, min: 2, max: 12, step: 0.5, unit: "mm" },
];

export const CAD_TEMPLATES: CadTemplate[] = [
  {
    id: "l-bracket",
    name: "L 型角码",
    summary: "用于直角连接和加固的参数化角码。",
    tags: ["角码", "支架"],
    params: lBracketParams,
    scad: `longArm = 60;
shortArm = 40;
bracketWidth = 20;
wallThickness = 4;
screwHoleDiameter = 4.5;
holeEdgeDistance = 10;
holesPerArm = 1;
$fn = 32;

module long_arm_holes() {
  for (x = holesPerArm > 1
    ? [holeEdgeDistance, longArm - holeEdgeDistance]
    : [longArm / 2]) {
    translate([x, bracketWidth / 2, wallThickness / 2])
      cylinder(d = screwHoleDiameter, h = wallThickness + 2, center = true);
  }
}

module short_arm_holes() {
  for (z = holesPerArm > 1
    ? [holeEdgeDistance, shortArm - holeEdgeDistance]
    : [shortArm / 2]) {
    translate([wallThickness / 2, bracketWidth / 2, z])
      rotate([0, 90, 0])
        cylinder(d = screwHoleDiameter, h = wallThickness + 2, center = true);
  }
}

difference() {
  union() {
    cube([longArm, bracketWidth, wallThickness]);
    cube([wallThickness, bracketWidth, shortArm]);
  }
  long_arm_holes();
  short_arm_holes();
}
`,
  },
  {
    id: "u-clamp",
    name: "U 型线缆夹",
    summary: "将线缆固定在底座上的 U 型夹。",
    tags: ["线缆", "固定夹"],
    params: uClampParams,
    scad: `cableOuterDiameter = 8;
wallThickness = 3;
clampWidth = 20;
baseLength = 30;
baseThickness = 4;
screwHoleDiameter = 4.5;
$fn = 32;

module base_holes() {
  for (x = [baseLength / 4, baseLength * 3 / 4]) {
    translate([x, clampWidth / 2, baseThickness / 2])
      cylinder(d = screwHoleDiameter, h = baseThickness + 2, center = true);
  }
}

difference() {
  union() {
    cube([baseLength, clampWidth, baseThickness]);
    translate([0, 0, baseThickness])
      cube([baseLength, wallThickness, cableOuterDiameter + wallThickness]);
    translate([0, clampWidth - wallThickness, baseThickness])
      cube([baseLength, wallThickness, cableOuterDiameter + wallThickness]);
  }
  base_holes();
}
`,
  },
  {
    id: "bearing-block",
    name: "立式轴承座",
    summary: "用于容纳径向轴承的立式圆柱座。",
    tags: ["轴承", "座体"],
    params: bearingBlockParams,
    scad: `innerDiameter = 22;
outerDiameter = 40;
height = 12;
screwHoleDiameter = 4.5;
holeCenterDistance = 30;
$fn = 32;

difference() {
  cylinder(d = outerDiameter, h = height);
  translate([0, 0, -1])
    cylinder(d = innerDiameter, h = height + 2);
  for (y = [-holeCenterDistance / 2, holeCenterDistance / 2]) {
    translate([-outerDiameter, y, height / 2])
      rotate([0, 90, 0])
        cylinder(d = screwHoleDiameter, h = outerDiameter * 2);
  }
}
`,
  },
  {
    id: "desk-clamp",
    name: "桌面边缘线夹",
    summary: "夹在桌面边缘并整理线缆的 C 型夹。",
    tags: ["桌面", "线缆"],
    params: deskClampParams,
    scad: `deskThickness = 20;
cableOuterDiameter = 8;
clampDepth = 30;
screwHoleDiameter = 4.5;
$fn = 32;

// 夹体宽度为线缆外径加两侧 4 mm 导向壁，夹体总高为桌板厚度加 8 mm。
deskClampWidth = cableOuterDiameter + 8;
deskClampHeight = deskThickness + 8;
wall = 4;

module screw_hole() {
  translate([deskClampWidth / 2, clampDepth - wall * 1.5, wall / 2])
    cylinder(d = screwHoleDiameter, h = wall + 2, center = true);
}

difference() {
  union() {
    cube([deskClampWidth, clampDepth, wall]);
    translate([0, 0, deskClampHeight - wall])
      cube([deskClampWidth, clampDepth, wall]);
    translate([0, clampDepth - wall, 0])
      cube([deskClampWidth, wall, deskClampHeight]);
  }
  screw_hole();
}
`,
  },
  {
    id: "mount-plate",
    name: "通用安装板",
    summary: "带规则孔阵列的通用设备安装板。",
    tags: ["安装板", "孔阵列"],
    params: mountPlateParams,
    scad: `plateLength = 80;
plateWidth = 50;
plateThickness = 4;
holeDiameter = 4.5;
holeSpacing = 25;
holeColumns = 3;
holeRows = 2;
$fn = 32;

module mounting_holes() {
  for (ix = [0 : holeColumns - 1]) {
    for (iy = [0 : holeRows - 1]) {
      x = (plateLength - (holeColumns - 1) * holeSpacing) / 2 + ix * holeSpacing;
      y = (plateWidth - (holeRows - 1) * holeSpacing) / 2 + iy * holeSpacing;
      translate([x, y, plateThickness / 2])
        cylinder(d = holeDiameter, h = plateThickness + 2, center = true);
    }
  }
}

difference() {
  cube([plateLength, plateWidth, plateThickness]);
  mounting_holes();
}
`,
  },
  {
    id: "standoff",
    name: "圆柱隔离柱",
    summary: "保持两块板间距并提供螺钉通孔的圆柱隔离柱。",
    tags: ["隔离柱", "支撑"],
    params: standoffParams,
    scad: `outerDiameter = 12;
innerDiameter = 5;
height = 20;
$fn = 32;

difference() {
  cylinder(d = outerDiameter, h = height);
  translate([0, 0, -1])
    cylinder(d = innerDiameter, h = height + 2);
}
`,
  },
  {
    id: "spool-shelf",
    name: "耗材箱悬臂支架",
    summary: "侧向洞穿夹住 16×40 铝条，悬臂托住 100×160 箱底，带加强筋与锁紧螺孔。",
    tags: ["支架", "悬臂", "耗材箱", "铝型材"],
    params: spoolShelfParams,
    scad: `// 耗材箱悬臂支架：一侧洞穿夹住 16×40 铝条，另一侧悬臂托 100×160 箱底
// 坐标系：铝条沿 X 方向延伸，截面 Y(宽) × Z(厚)；铝条底面在 z=0
bar_w = 40;        // 铝条宽
bar_t = 16;        // 铝条厚
clr = 0.4;         // 单边配合间隙
tunnel_len = 26;   // 沿铝条方向的包裹长度
wall = 5;          // 夹壁厚
shelf_len = 160;   // 托板长（沿铝条方向）
shelf_w = 100;     // 托板宽（向外悬出）
plate_t = 5;       // 托板厚
lip_h = 8;         // 挡边高
lip_t = 4;         // 挡边厚
rib_len = 30;      // 加强筋长度
rib_drop = 22;     // 加强筋下探
rib_t = 4;         // 加强筋厚度
screw_d = 5.5;     // 锁紧螺丝孔（M5 通孔）
$fn = 48;

sleeve_y0 = -wall;
sleeve_y1 = bar_w + clr + wall;
sleeve_z0 = -wall;
sleeve_z1 = bar_t + clr + wall;

module sleeve() {
    difference() {
        translate([-tunnel_len / 2, sleeve_y0, sleeve_z0])
            cube([tunnel_len, sleeve_y1 - sleeve_y0, sleeve_z1 - sleeve_z0]);
        // 洞穿通道：铝条从这里穿过，内腔 (bar_w+clr) × (bar_t+clr)
        translate([-tunnel_len / 2 - 1, 0, 0])
            cube([tunnel_len + 2, bar_w + clr, bar_t + clr]);
        // 底部锁紧螺丝孔，从下往上顶住铝条
        translate([0, bar_w / 2, sleeve_z0 - 1])
            cylinder(h = wall + 2, d = screw_d);
    }
}

module shelf() {
    // 托板（下沉 1mm 与夹子重叠，保证是单一实体）
    translate([-shelf_len / 2, sleeve_y0, sleeve_z1 - 1])
        cube([shelf_len, shelf_w, plate_t + 1]);
    // 三边挡边（靠铝条那侧不挡，方便放箱）
    translate([-shelf_len / 2, sleeve_y0, sleeve_z1 + plate_t - 1])
        cube([lip_t, shelf_w, lip_h + 1]);
    translate([shelf_len / 2 - lip_t, sleeve_y0, sleeve_z1 + plate_t - 1])
        cube([lip_t, shelf_w, lip_h + 1]);
    translate([-shelf_len / 2, sleeve_y0 + shelf_w - lip_t, sleeve_z1 + plate_t - 1])
        cube([shelf_len, lip_t, lip_h + 1]);
}

module rib(nx) {
    // 直角三角加强筋：把悬臂弯矩传回夹持段
    y0 = sleeve_y1 - 2;
    z0 = sleeve_z1 - 0.5;
    translate([nx, 0, 0])
        polyhedron(
            points = [
                [-rib_t / 2, y0, z0],
                [-rib_t / 2, y0 + rib_len, z0],
                [-rib_t / 2, y0, z0 - rib_drop],
                [rib_t / 2, y0, z0],
                [rib_t / 2, y0 + rib_len, z0],
                [rib_t / 2, y0, z0 - rib_drop],
            ],
            faces = [
                [0, 2, 1],
                [3, 4, 5],
                [0, 1, 4, 3],
                [1, 2, 5, 4],
                [2, 0, 3, 5],
            ],
            convexity = 4
        );
}

module spool_shelf() {
    union() {
        sleeve();
        shelf();
        rib(10);
        rib(-10);
    }
}

test_mode = 0;   // 干涉测试时用 -D test_mode=1 关掉顶层调用
if (test_mode == 0) spool_shelf();`,
  },
];

export function findTemplate(id: string): CadTemplate | undefined {
  return CAD_TEMPLATES.find((template) => template.id === id);
}
