import multer from "multer";
import ApiError from "../utils/ApiError.js";

// Reads ONE file from multipart/form-data into memory (size and type are limited here)
export const receiveFile = ({ maxBytes, mimeTypes, field = "file" }) => {
  const allowed = mimeTypes.map((type) => type.split("/")[1]).join(", ");

  const parser = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1,
      fields: 2,
      fieldSize: 1024,
      parts: 4,
    },
    fileFilter: (req, file, cb) => {
      if (mimeTypes.includes(file.mimetype)) return cb(null, true);
      cb(
        new ApiError(
          415,
          `Unsupported file type. Allowed: ${allowed}`,
          [{ field, message: `Unsupported file type. Allowed: ${allowed}` }],
          "UNSUPPORTED_FILE_TYPE",
        ),
      );
    },
  }).single(field);

  return (req, res, next) =>
    parser(req, res, (err) => {
      if (err) return next(err);
      if (!req.file) {
        return next(
          new ApiError(
            400,
            "No file received",
            [
              {
                field,
                message: `Send the file in the "${field}" field as multipart/form-data`,
              },
            ],
            "FILE_REQUIRED",
          ),
        );
      }
      next();
    });
};
