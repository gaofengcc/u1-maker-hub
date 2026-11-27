import type { CadParameter } from "./cadTypes.ts";

export type CadTemplate = {
  id: string;
  name: string;
  summary: string;
  tags: string[];
  params: CadParameter[];
  script: string;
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
    script: `longArm = 60
shortArm = 40
bracketWidth = 20
wallThickness = 4
screwHoleDiameter = 4.5
holeEdgeDistance = 10
holesPerArm = 1

part = Box(longArm, bracketWidth, wallThickness, align=(Align.MIN, Align.MIN, Align.MIN)) + Box(wallThickness, bracketWidth, shortArm, align=(Align.MIN, Align.MIN, Align.MIN))
long_positions = [longArm / 2] if holesPerArm < 2 else [holeEdgeDistance, longArm - holeEdgeDistance]
for x in long_positions:
    part = part - (Pos(x, bracketWidth / 2, wallThickness / 2) * Cylinder(screwHoleDiameter / 2, wallThickness + 2, align=(Align.CENTER, Align.CENTER, Align.CENTER)))
short_positions = [shortArm / 2] if holesPerArm < 2 else [holeEdgeDistance, shortArm - holeEdgeDistance]
for z in short_positions:
    part = part - (Pos(wallThickness / 2, bracketWidth / 2, z) * Rot(Y=90) * Cylinder(screwHoleDiameter / 2, wallThickness + 2, align=(Align.CENTER, Align.CENTER, Align.CENTER)))
try:
    part = fillet(part.edges().filter_by(Axis.Z), radius=min(wallThickness / 3, 0.5))
except:
    pass
`,
  },
  {
    id: "u-clamp",
    name: "U 型线缆夹",
    summary: "将线缆固定在底座上的 U 型夹。",
    tags: ["线缆", "固定夹"],
    params: uClampParams,
    script: `cableOuterDiameter = 8
wallThickness = 3
clampWidth = 20
baseLength = 30
baseThickness = 4
screwHoleDiameter = 4.5

part = Box(baseLength, clampWidth, baseThickness, align=(Align.MIN, Align.MIN, Align.MIN))
part = part + (Pos(0, 0, baseThickness) * Box(baseLength, wallThickness, cableOuterDiameter + wallThickness, align=(Align.MIN, Align.MIN, Align.MIN)))
part = part + (Pos(0, clampWidth - wallThickness, baseThickness) * Box(baseLength, wallThickness, cableOuterDiameter + wallThickness, align=(Align.MIN, Align.MIN, Align.MIN)))
for x in [baseLength / 4, baseLength * 3 / 4]:
    part = part - (Pos(x, clampWidth / 2, baseThickness / 2) * Cylinder(screwHoleDiameter / 2, baseThickness + 2, align=(Align.CENTER, Align.CENTER, Align.CENTER)))
try:
    part = fillet(part.edges().filter_by(Axis.Z), radius=min(wallThickness / 3, 0.5))
except:
    pass
`,
  },
  {
    id: "bearing-block",
    name: "立式轴承座",
    summary: "用于容纳径向轴承的立式圆柱座。",
    tags: ["轴承", "座体"],
    params: bearingBlockParams,
    script: `innerDiameter = 22
outerDiameter = 40
height = 12
screwHoleDiameter = 4.5
holeCenterDistance = 30

part = Cylinder(outerDiameter / 2, height, align=(Align.CENTER, Align.CENTER, Align.MIN))
part = part - Cylinder(innerDiameter / 2, height + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
for y in [-holeCenterDistance / 2, holeCenterDistance / 2]:
    part = part - (Pos(0, y, height / 2) * Rot(Y=90) * Cylinder(screwHoleDiameter / 2, outerDiameter * 2, align=(Align.CENTER, Align.CENTER, Align.CENTER)))
try:
    part = fillet(part.edges().filter_by(Axis.Z), radius=min((outerDiameter - innerDiameter) / 6, 0.5))
except:
    pass
`,
  },
  {
    id: "desk-clamp",
    name: "桌面边缘线夹",
    summary: "夹在桌面边缘并整理线缆的 C 型夹。",
    tags: ["桌面", "线缆"],
    params: deskClampParams,
    script: `deskThickness = 20
cableOuterDiameter = 8
clampDepth = 30
screwHoleDiameter = 4.5

deskClampWidth = cableOuterDiameter + 8
deskClampHeight = deskThickness + 8
wall = 4
part = Box(deskClampWidth, clampDepth, wall, align=(Align.MIN, Align.MIN, Align.MIN))
part = part + (Pos(0, 0, deskClampHeight - wall) * Box(deskClampWidth, clampDepth, wall, align=(Align.MIN, Align.MIN, Align.MIN)))
part = part + (Pos(0, clampDepth - wall, 0) * Box(deskClampWidth, wall, deskClampHeight, align=(Align.MIN, Align.MIN, Align.MIN)))
part = part - (Pos(deskClampWidth / 2, clampDepth - wall * 1.5, wall / 2) * Cylinder(screwHoleDiameter / 2, wall + 2, align=(Align.CENTER, Align.CENTER, Align.CENTER)))
try:
    part = fillet(part.edges().filter_by(Axis.Z), radius=min(wall / 3, 0.5))
except:
    pass
`,
  },
  {
    id: "mount-plate",
    name: "通用安装板",
    summary: "带规则孔阵列的通用设备安装板。",
    tags: ["安装板", "孔阵列"],
    params: mountPlateParams,
    script: `plateLength = 80
plateWidth = 50
plateThickness = 4
holeDiameter = 4.5
holeSpacing = 25
holeColumns = 3
holeRows = 2

base = Box(plateLength, plateWidth, plateThickness, align=(Align.CENTER, Align.CENTER, Align.MIN))
try:
    base = fillet(base.edges().filter_by(Axis.Z), radius=plateThickness / 4)
except:
    pass
part = base
for ix in range(int(holeColumns)):
    x = -(holeColumns - 1) * holeSpacing / 2 + ix * holeSpacing
    for iy in range(int(holeRows)):
        y = -(holeRows - 1) * holeSpacing / 2 + iy * holeSpacing
        cutter = Pos(x, y, -1) * Cylinder(holeDiameter / 2, plateThickness + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
        part = part - cutter
`,
  },
  {
    id: "standoff",
    name: "圆柱隔离柱",
    summary: "保持两块板间距并提供螺钉通孔的圆柱隔离柱。",
    tags: ["隔离柱", "支撑"],
    params: standoffParams,
    script: `outerDiameter = 12
innerDiameter = 5
height = 20

outer = Cylinder(outerDiameter / 2, height, align=(Align.CENTER, Align.CENTER, Align.MIN))
try:
    outer = fillet(outer.edges().filter_by(Axis.Z), radius=outerDiameter / 12)
except:
    pass
part = outer - (Pos(0, 0, -1) * Cylinder(innerDiameter / 2, height + 2, align=(Align.CENTER, Align.CENTER, Align.MIN)))
`,
  },
  {
    id: "spool-shelf",
    name: "耗材箱悬臂支架",
    summary: "侧向洞穿夹住 16×40 铝条，悬臂托住 100×160 箱底，带加强筋与锁紧螺孔。",
    tags: ["支架", "悬臂", "耗材箱", "铝型材"],
    params: spoolShelfParams,
    script: `bar_w = 40
bar_t = 16
clr = 0.4
tunnel_len = 26
wall = 5
shelf_len = 160
shelf_w = 100
plate_t = 5
lip_h = 8
rib_len = 30
rib_drop = 22
screw_d = 5.5
shelf_span = shelf_w + bar_w - 40

sleeve_y0 = -wall
sleeve_y1 = bar_w + clr + wall
sleeve_z0 = 0
sleeve_z1 = bar_t + clr + wall + wall
lip_t = plate_t - 1
rib_t = plate_t - 1

sleeve = Pos(-tunnel_len / 2, sleeve_y0, sleeve_z0) * Box(tunnel_len, sleeve_y1 - sleeve_y0, sleeve_z1 - sleeve_z0, align=(Align.MIN, Align.MIN, Align.MIN))
channel = Pos(-tunnel_len / 2 - 1, 0, wall) * Box(tunnel_len + 2, bar_w + clr, bar_t + clr, align=(Align.MIN, Align.MIN, Align.MIN))
lock_hole = Pos(0, bar_w / 2, sleeve_z0 - 1) * Cylinder(screw_d / 2, wall + 2, align=(Align.CENTER, Align.CENTER, Align.MIN))
sleeve = sleeve - channel - lock_hole

shelf_plate = Pos(-shelf_len / 2, sleeve_y0, sleeve_z1 - 1) * Box(shelf_len, shelf_span, plate_t + 1, align=(Align.MIN, Align.MIN, Align.MIN))
left_lip = Pos(-shelf_len / 2, sleeve_y0, sleeve_z1 + plate_t - 1) * Box(lip_t, shelf_span, lip_h + 1, align=(Align.MIN, Align.MIN, Align.MIN))
right_lip = Pos(shelf_len / 2 - lip_t, sleeve_y0, sleeve_z1 + plate_t - 1) * Box(lip_t, shelf_span, lip_h + 1, align=(Align.MIN, Align.MIN, Align.MIN))
back_lip = Pos(-shelf_len / 2, sleeve_y0 + shelf_span - lip_t, sleeve_z1 + plate_t - 1) * Box(shelf_len, lip_t, lip_h + 1, align=(Align.MIN, Align.MIN, Align.MIN))

rib_face = make_face(Polygon((0, 0), (rib_drop, 0), (0, rib_len)))
rib_shape = extrude(rib_face, amount=rib_t)
rib_y0 = sleeve_y1 - (plate_t - 3)
rib_z0 = sleeve_z1 - (clr + 0.1)
rib_left = Pos(-tunnel_len + tunnel_len - rib_t / 2 - (tunnel_len - 16), rib_y0, rib_z0) * Rot(0, 90, 0) * rib_shape
rib_right = Pos(rib_t / 2 + (tunnel_len - 16), rib_y0, rib_z0) * Rot(0, 90, 0) * rib_shape

part = sleeve + shelf_plate + left_lip + right_lip + back_lip + rib_left + rib_right
try:
    part = fillet(part.edges().filter_by(Axis.Z), radius=min(wall / 3, 1.0))
except:
    pass
`,
  },
];

export function findTemplate(id: string): CadTemplate | undefined {
  return CAD_TEMPLATES.find((template) => template.id === id);
}
