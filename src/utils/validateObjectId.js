import ApiError from "./ApiError.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const assertValidObjectId = (id, label = "id") => {
  if (!OBJECT_ID_REGEX.test(String(id))) {
    throw new ApiError(400, `Invalid ${label}`);
  }
};
