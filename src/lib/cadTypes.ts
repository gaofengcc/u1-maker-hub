export type CadParameter = {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: "mm" | "个";
};

export type CadValues = Record<string, number>;

export type CadResult = {
  id: string;
  title: string;
  summary: string;
  prompt: string;
  params: CadParameter[];
  /** 旧模型的 OpenSCAD 源码。新模型中保留为空字符串以兼容旧客户端。 */
  scad: string;
  script?: string;
  engine: "b3d" | "scad";
  features?: { label: string; valueMm: number; axis: "X" | "Y" | "Z" }[];
  values: CadValues;
  renderId: string;
  createdAt: string;
  size: [number, number, number];
  triangles: number;
  volume: number | null;
  watertight: boolean;
  warnings: string[];
  stlUrl: string;
  renderMs: number;
};
