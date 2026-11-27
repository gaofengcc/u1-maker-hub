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

/** 一轮对话。assistant 只存人类可读的摘要，脚本本体存在 meta.script 里，避免重复占 token。 */
export type CadMessage = { role: "user" | "assistant"; content: string; at: string };

/** AI 反问的澄清问题。id 用于前端表单绑定。 */
export type CadQuestion = { id: string; question: string; hint?: string };

/** 声明尺寸与实测包围盒的核对结果。overall=与整体尺寸吻合，fits=小于整体（正常），exceeds=超出整体（必然错误）。 */
export type CadDimensionCheck = {
  label: string;
  axis: "X" | "Y" | "Z";
  declared: number;
  measured: number;
  ok: boolean;
  kind: "overall" | "fits" | "exceeds";
};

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
  /** 完整对话历史，用于连续迭代 */
  messages: CadMessage[];
  /** model=已出模型，questions=AI 正在反问 */
  status: "model";
  /** status=questions 时的待答问题 */
  questions?: CadQuestion[];
  /** 声明尺寸核对（仅 build123d 引擎） */
  dimensionChecks?: CadDimensionCheck[];
  stlUrl: string;
  /** STEP 下载地址（仅 build123d 引擎） */
  stepUrl?: string;
  renderMs: number;
};
