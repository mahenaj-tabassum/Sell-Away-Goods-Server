import sendResponse from "../../utils/sendResponse.js";

// Returns the identity that the middleware extracted from the verified token
export const getMe = (req, res) =>
  sendResponse(res, {
    message: "Authenticated user",
    data: { user: req.user },
  });
