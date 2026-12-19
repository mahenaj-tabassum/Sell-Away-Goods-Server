import { ZodError } from "zod";
import multer from "multer";
import ApiError from "../utils/ApiError.js";

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Details are shown ONLY in development. Unset or misspelled NODE_ENV stays safe.
  const dev = process.env.NODE_ENV === "development";
  const isApiError = err instanceof ApiError;

  let statusCode = Number(err.statusCode || err.status) || 500;
  let message = err.message || "Internal Server Error";
  let errors = isApiError ? err.errors : null;
  const code = isApiError ? err.code : null;

  if (err instanceof ZodError) {
    statusCode = 400;
    message = "Validation failed";
    errors = err.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
  } else if (err instanceof multer.MulterError) {
    const tooLarge = err.code === "LIMIT_FILE_SIZE";
    statusCode = tooLarge ? 413 : 400;
    message = tooLarge ? "File is too large" : "Invalid upload request";
    errors = [{ field: err.field || "file", message }];
  } else if (err.name === "ValidationError" && err.errors) {
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0];
    message = field ? `Duplicate value for field: ${field}` : "Duplicate value";
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Invalid JSON in request body";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body is too large";
  } else if (!isApiError && statusCode >= 500 && !dev) {
    // Unknown server errors never leak internals
    message = "Internal Server Error";
  }

  if (statusCode >= 500) console.error("❌", err);

  const response = { success: false, message };
  if (code) response.code = code;
  if (errors) response.errors = errors;
  if (dev) response.stack = err.stack;

  res.status(statusCode).json(response);
};

export default errorHandler;
