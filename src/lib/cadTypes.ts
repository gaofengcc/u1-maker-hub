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
  scad: string;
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
