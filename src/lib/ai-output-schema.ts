export type OpenAiResponseFormat = {
  type: "json_schema";
  json_schema: {
    name: string;
    strict: true;
    schema: Record<string, unknown>;
  };
};

const SCHEMA_NAME = /^[A-Za-z0-9_]{1,64}$/;

export function openAiResponseFormat(
  schema: { toJSONSchema(params?: { target?: "draft-07" }): unknown },
  name: string,
): OpenAiResponseFormat {
  if (!SCHEMA_NAME.test(name)) {
    throw new Error("openai_schema_name");
  }
  const normalized = normalizeOpenAiSchema(
    schema.toJSONSchema({ target: "draft-07" }),
  );
  assertSupportedSchema(normalized);
  return {
    type: "json_schema",
    json_schema: {
      name,
      strict: true,
      schema: normalized,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeOpenAiSchema(input: unknown): Record<string, unknown> {
  const folded = foldSchema(input);
  if (!isRecord(folded)) throw new Error("openai_schema_shape");
  return folded;
}

function foldSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map((item) => foldSchema(item));
  if (!isRecord(node)) return node;

  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (
      key === "$schema" ||
      key === "~standard" ||
      key === "minLength" ||
      key === "maxLength"
    ) {
      continue;
    }
    next[key] = foldSchema(value);
  }

  const collapsed = collapseNullableUnion(next);
  if (collapsed) return foldSchema(collapsed);

  if (Array.isArray(next.prefixItems)) {
    const items = next.prefixItems;
    next.minItems = items.length;
    next.maxItems = items.length;
    next.items = items[0] ?? { type: "string" };
    delete next.prefixItems;
  }

  if (next.type === "array" && Array.isArray(next.items)) {
    const items = next.items;
    next.minItems = items.length;
    next.maxItems = items.length;
    next.items = items[0] ?? { type: "string" };
  }

  if (next.type === "object" && isRecord(next.properties)) {
    next.additionalProperties = false;
    next.required = Object.keys(next.properties);
  }

  return next;
}

function collapseNullableUnion(
  node: Record<string, unknown>,
): Record<string, unknown> | null {
  if (!Array.isArray(node.anyOf)) return null;
  const branches = node.anyOf.filter(isRecord);
  if (branches.length !== node.anyOf.length || branches.length !== 2) {
    return null;
  }
  const nullBranch = branches.find((branch) => branch.type === "null");
  const other = branches.find((branch) => branch !== nullBranch);
  if (!nullBranch || !other || other.type == null) return null;
  const types = Array.isArray(other.type) ? [...other.type] : [other.type];
  if (!types.includes("null")) types.push("null");
  const siblings = { ...node };
  delete siblings.anyOf;
  return { ...siblings, ...other, type: types };
}

function assertSupportedSchema(node: unknown) {
  if (Array.isArray(node)) {
    node.forEach(assertSupportedSchema);
    return;
  }
  if (!isRecord(node)) return;
  if ("anyOf" in node || "oneOf" in node || "allOf" in node) {
    throw new Error("openai_schema_union");
  }
  if ("minLength" in node || "maxLength" in node || "prefixItems" in node) {
    throw new Error("openai_schema_unsupported");
  }
  if (node.type === "object" && isRecord(node.properties)) {
    const keys = Object.keys(node.properties);
    const required = node.required;
    if (
      node.additionalProperties !== false ||
      !Array.isArray(required) ||
      required.length !== keys.length ||
      keys.some((key) => !required.includes(key))
    ) {
      throw new Error("openai_schema_object");
    }
  }
  Object.values(node).forEach(assertSupportedSchema);
}
