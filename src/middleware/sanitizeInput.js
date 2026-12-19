import ApiError from "../utils/ApiError.js";

const MAX_DEPTH = 6;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const HTML_TAG = /<\/?[a-z][^>]*>/gi; // "<b>", "</script>"; plain "a < b" is untouched
// Control characters except tab, line feed and carriage return
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

const reject = (field) =>
  new ApiError(
    400,
    "Request contains invalid fields",
    [
      {
        field,
        message: "Keys starting with $ or containing . are not allowed",
      },
    ],
    "INVALID_INPUT",
  );

const cleanString = (value) =>
  value.replace(CONTROL_CHARS, "").replace(HTML_TAG, "");

const sanitizeValue = (value, depth, path) => {
  if (depth > MAX_DEPTH) throw reject(path);
  if (typeof value === "string") return cleanString(value);
  if (Array.isArray(value)) {
    return value.map((item, i) =>
      sanitizeValue(item, depth + 1, `${path}[${i}]`),
    );
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      if (key.startsWith("$") || key.includes(".") || FORBIDDEN_KEYS.has(key)) {
        throw reject(`${path}.${key}`);
      }
      out[key] = sanitizeValue(inner, depth + 1, `${path}.${key}`);
    }
    return out;
  }
  return value;
};

// Runs after body parsing. Zod still validates everything; this removes
// MongoDB operator tricks, HTML and control characters before the controllers see it.
export const sanitizeInput = (req, res, next) => {
  try {
    for (const key of Object.keys(req.query)) {
      if (key.includes("$") || FORBIDDEN_KEYS.has(key)) throw reject("query");
    }
    if (
      req.body &&
      typeof req.body === "object" &&
      !Buffer.isBuffer(req.body)
    ) {
      req.body = sanitizeValue(req.body, 0, "body");
    }
    next();
  } catch (err) {
    next(err);
  }
};
