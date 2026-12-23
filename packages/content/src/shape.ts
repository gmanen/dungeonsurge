/**
 * The Zod schemas described as plain data, for tools that show the game data
 * to a person (the data editor). Whatever the schemas become, a tool built on
 * this follows without being changed.
 */
import type { z } from "zod";
import { Color, ContentSchema, Id } from "./schemas/index.ts";
import * as schemas from "./schemas/index.ts";

export interface FieldShape {
  name: string;
  optional: boolean;
  shape: Shape;
}

export type Shape =
  /** `name`: the exported schema it comes from ("SkillSchema"), when it has one. */
  | { kind: "object"; name?: string; fields: FieldShape[] }
  | { kind: "list"; item: Shape; min: number }
  /** One of several shapes. `tag`: the field whose value tells them apart. */
  | { kind: "choice"; tag?: string; options: { value?: string; shape: Shape }[] }
  | { kind: "record"; keys?: string[]; value: Shape }
  | { kind: "enum"; values: string[] }
  | { kind: "number"; int: boolean; min?: number; above?: number; max?: number }
  | { kind: "text"; format?: "id" | "color" }
  | { kind: "flag" }
  | { kind: "constant"; value: unknown }
  | { kind: "nullable"; shape: Shape };

const names = new Map<unknown, string>(
  Object.entries(schemas).map(([name, schema]) => [schema as unknown, name]),
);

/** The parts of a Zod schema read here. */
interface Inner {
  _zod: {
    def: {
      type: string;
      shape?: Record<string, z.ZodType>;
      element?: z.ZodType;
      options?: z.ZodType[];
      discriminator?: string;
      entries?: Record<string, string>;
      keyType?: z.ZodType;
      valueType?: z.ZodType;
      innerType?: z.ZodType;
      values?: unknown[];
      checks?: {
        _zod: {
          def: {
            check: string;
            pattern?: RegExp;
            format?: string;
            value?: number;
            inclusive?: boolean;
            minimum?: number;
          };
        };
      }[];
    };
  };
}

const checksOf = (schema: z.ZodType) =>
  ((schema as unknown as Inner)._zod.def.checks ?? []).map((c) => c._zod.def);

const patternOf = (schema: z.ZodType): string | undefined =>
  checksOf(schema).find((c) => c.pattern)?.pattern?.source;

function numberOf(schema: z.ZodType): Shape {
  const shape: Extract<Shape, { kind: "number" }> = { kind: "number", int: false };
  for (const { check, value, inclusive, format } of checksOf(schema)) {
    if (check === "number_format") shape.int = format?.includes("int") ?? false;
    if (check === "greater_than" && value !== undefined) shape[inclusive ? "min" : "above"] = value;
    if (check === "less_than" && value !== undefined) shape.max = value;
  }
  return shape;
}

export function shapeOf(schema: z.ZodType): Shape {
  const { def } = (schema as unknown as Inner)._zod;
  switch (def.type) {
    case "object": {
      const name = names.get(schema);
      return {
        kind: "object",
        ...(name !== undefined && { name }),
        fields: Object.entries(def.shape!).map(([field, inner]) => {
          const optional = (inner as unknown as Inner)._zod.def.type === "optional";
          return {
            name: field,
            optional,
            shape: shapeOf(optional ? (inner as unknown as Inner)._zod.def.innerType! : inner),
          };
        }),
      };
    }
    case "array":
      return { kind: "list", item: shapeOf(def.element!), min: listMinimum(schema) };
    case "union": {
      const tag = def.discriminator;
      return {
        kind: "choice",
        ...(tag !== undefined && { tag }),
        options: def.options!.map((option) => {
          const shape = shapeOf(option);
          const field =
            shape.kind === "object" ? shape.fields.find((f) => f.name === tag)?.shape : undefined;
          return field?.kind === "constant" ? { value: String(field.value), shape } : { shape };
        }),
      };
    }
    case "record": {
      const keys = shapeOf(def.keyType!);
      return {
        kind: "record",
        ...(keys.kind === "enum" && { keys: keys.values }),
        value: shapeOf(def.valueType!),
      };
    }
    case "enum":
      return { kind: "enum", values: Object.values(def.entries!) };
    case "number":
      return numberOf(schema);
    case "string": {
      const pattern = patternOf(schema);
      if (pattern === undefined) return { kind: "text" };
      if (pattern === patternOf(Id)) return { kind: "text", format: "id" };
      if (pattern === patternOf(Color)) return { kind: "text", format: "color" };
      return { kind: "text" };
    }
    case "boolean":
      return { kind: "flag" };
    case "literal":
      return { kind: "constant", value: def.values![0] };
    case "nullable":
      return { kind: "nullable", shape: shapeOf(def.innerType!) };
    case "optional":
      return shapeOf(def.innerType!);
    default:
      throw new Error(`The data editor cannot show a "${def.type}" schema yet`);
  }
}

const listMinimum = (schema: z.ZodType): number =>
  checksOf(schema).find((c) => c.check === "min_length")?.minimum ?? 0;

/** The whole of the game data: one field per file in `data/`. */
export const contentShape = (): Extract<Shape, { kind: "object" }> =>
  shapeOf(ContentSchema) as Extract<Shape, { kind: "object" }>;
