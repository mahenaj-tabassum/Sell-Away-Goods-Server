import { ZodError } from "zod";
import ApiError from "../utils/ApiError.js";

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal Server Error";
  let errors = err.errors || null;

  // Zod validation errors
  if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    errors = err.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
  }

  // Mongoose schema validation errors
  else if (err.name === "ValidationError" && err.errors) {
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  }

  // Invalid ObjectId or bad cast
  else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  }

  // Duplicate key (unique index)
  else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = field ? `Duplicate value for field: ${field}` : "Duplicate value";
  }

  // Malformed JSON body
  else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Invalid JSON in request body";
  }

  // Unknown, non-operational errors: never leak internals in production
  else if (!(err instanceof ApiError) && !err.statusCode) {
    statusCode = 500;
    if (process.env.NODE_ENV === "production")
      message = "Internal Server Error";
  }

  if (statusCode >= 500) console.error("❌", err);

  const response = { success: false, message };
  if (err instanceof ApiError && err.code) response.code = err.code;
  if (errors) response.errors = errors;
  if (process.env.NODE_ENV !== "production") response.stack = err.stack;

  res.status(statusCode).json(response);
};

export default errorHandler;
