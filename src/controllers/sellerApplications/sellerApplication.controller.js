import mongoose from "mongoose";
import SellerApplication from "../../modules/sellerApplications/sellerApplication.model.js";
import User from "../../modules/users/user.model.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { assertValidObjectId } from "../../utils/validateObjectId.js";
import { notifySellerApplicationDecision } from "../../services/notification.service.js";
import { ROLES, SELLER_STATUS } from "../../constants/roles.js";
import Document from "../../modules/uploads/document.model.js";
import {
  parseDocumentRef,
  documentUrl,
} from "../../services/upload.service.js";
import {
  submitApplicationSchema,
  listApplicationsQuerySchema,
  rejectApplicationSchema,
} from "../../validators/sellerApplication.validator.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const USER_SNAPSHOT =
  "name email role sellerStatus businessName businessDescription isBanned";

/* ------------------------ Applicant side ------------------------ */

export const submitApplication = asyncHandler(async (req, res) => {
  const data = submitApplicationSchema.parse(req.body ?? {});
  // Identity comes from the verified token, never from the request body
  const { id: userId, role, sellerStatus } = req.user;

  if (role === ROLES.ADMIN) {
    throw new ApiError(
      403,
      "Admin accounts cannot apply as sellers",
      null,
      "FORBIDDEN_ROLE",
    );
  }

  if (role === ROLES.SELLER && sellerStatus === SELLER_STATUS.APPROVED) {
    throw new ApiError(
      409,
      "You are already an approved seller",
      null,
      "ALREADY_SELLER",
    );
  }

  const hasPending = await SellerApplication.exists({
    userId,
    status: SELLER_STATUS.PENDING,
  });
  if (hasPending) {
    throw new ApiError(
      409,
      "You already have a pending application",
      null,
      "APPLICATION_ALREADY_PENDING",
    );
  }

  // The document must be one THIS user uploaded through /uploads/document
  const documentId = parseDocumentRef(data.nidOrDocument);
  const ownsDocument =
    documentId && (await Document.exists({ _id: documentId, userId }));
  if (!ownsDocument) {
    throw new ApiError(
      400,
      "Upload your NID or document first, then submit the application",
      [
        {
          field: "nidOrDocument",
          message: "Document not found. Please upload it again",
        },
      ],
      "INVALID_DOCUMENT",
    );
  }

  try {
    const application = await SellerApplication.create({
      userId,
      ...data,
      nidOrDocument: documentUrl(documentId),
    });
    return sendResponse(res, {
      statusCode: 201,
      message: "Application submitted. An admin will review it soon",
      data: { application },
    });
  } catch (err) {
    // The partial unique index catches two requests arriving at the same moment
    if (err.code === 11000) {
      throw new ApiError(
        409,
        "You already have a pending application",
        null,
        "APPLICATION_ALREADY_PENDING",
      );
    }
    throw err;
  }
});

export const getMyApplication = asyncHandler(async (req, res) => {
  const { role, sellerStatus } = req.user;

  const application = await SellerApplication.findOne({ userId: req.user.id })
    .sort({ createdAt: -1 })
    .select("-__v")
    .lean();

  const isApprovedSeller =
    role === ROLES.SELLER && sellerStatus === SELLER_STATUS.APPROVED;
  const hasPending = application?.status === SELLER_STATUS.PENDING;

  // Registered as seller but never submitted documents: still "pending"
  const status =
    application?.status ??
    (role === ROLES.SELLER ? (sellerStatus ?? SELLER_STATUS.PENDING) : "none");

  return sendResponse(res, {
    message: "Application status fetched",
    data: {
      status, // none | pending | approved | rejected
      application, // latest application or null
      isApprovedSeller, // frontend redirects to /dashboard/seller when true
      canApply: role !== ROLES.ADMIN && !isApprovedSeller && !hasPending,
      hasUnseenDecision: application
        ? application.decisionSeen === false
        : false,
    },
  });
});

export const markDecisionSeen = asyncHandler(async (req, res) => {
  await SellerApplication.updateMany(
    { userId: req.user.id, decisionSeen: false },
    { $set: { decisionSeen: true } },
  );

  return sendResponse(res, { message: "Notification marked as seen" });
});

/* --------------------------- Admin side --------------------------- */

export const listApplications = asyncHandler(async (req, res) => {
  const { status, search, page, limit } = listApplicationsQuerySchema.parse(
    req.query,
  );

  const filter = {};
  if (status) filter.status = status;

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const userIds = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).distinct("_id");

    filter.$or = [{ businessName: regex }, { userId: { $in: userIds } }];
  }

  const [applications, total, countsRaw] = await Promise.all([
    SellerApplication.find(filter)
      // The document URL is only returned in the details endpoint
      .select("-nidOrDocument -__v")
      .populate("userId", "name email profileImage role sellerStatus")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    SellerApplication.countDocuments(filter),
    SellerApplication.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  // Always return all three counts so the frontend tabs can show badges
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const row of countsRaw) counts[row._id] = row.count;

  return sendResponse(res, {
    message: "Applications fetched",
    data: { applications, counts },
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
});

export const getApplicationById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "application id");

  const application = await SellerApplication.findById(id)
    .select("-__v")
    .populate(
      "userId",
      "name email profileImage phone address role sellerStatus isBanned createdAt",
    )
    .lean();
  if (!application) throw new ApiError(404, "Application not found");

  const applicantId = application.userId?._id;
  const previousApplications = applicantId
    ? await SellerApplication.find({ userId: applicantId, _id: { $ne: id } })
        .select("status createdAt reviewedAt rejectionReason")
        .sort({ createdAt: -1 })
        .lean()
    : [];

  return sendResponse(res, {
    message: "Application details fetched",
    data: { application, previousApplications },
  });
});

// One transaction: the application and the user are updated together or not at all
const reviewApplication = async ({ id, adminId, decision, reason }) =>
  mongoose.connection.transaction(async (session) => {
    const update = {
      status: decision,
      reviewedBy: adminId,
      reviewedAt: new Date(),
      decisionSeen: false,
    };
    if (decision === SELLER_STATUS.REJECTED) update.rejectionReason = reason;

    // Conditional update: only a pending application can be reviewed,
    // so two admins clicking at once cannot both succeed
    const application = await SellerApplication.findOneAndUpdate(
      { _id: id, status: SELLER_STATUS.PENDING },
      { $set: update },
      { session, returnDocument: "after" },
    );

    if (!application) {
      const existing = await SellerApplication.findById(id)
        .session(session)
        .select("status")
        .lean();
      if (!existing) throw new ApiError(404, "Application not found");
      throw new ApiError(
        409,
        `This application was already ${existing.status}`,
        null,
        "ALREADY_REVIEWED",
      );
    }

    const user = await User.findById(application.userId)
      .session(session)
      .select("role sellerStatus isBanned")
      .lean();
    if (!user) throw new ApiError(404, "Applicant account no longer exists");

    if (user.role === ROLES.ADMIN) {
      throw new ApiError(400, "Admin accounts cannot become sellers");
    }

    if (decision === SELLER_STATUS.APPROVED) {
      if (user.isBanned) {
        throw new ApiError(400, "Unban this user before approving");
      }

      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            role: ROLES.SELLER,
            sellerStatus: SELLER_STATUS.APPROVED,
            businessName: application.businessName,
            businessDescription: application.businessDescription,
          },
        },
        { session },
      );
    } else if (
      user.role === ROLES.SELLER &&
      user.sellerStatus !== SELLER_STATUS.APPROVED
    ) {
      // Registered-as-seller flow: the account stays a seller, status becomes rejected.
      // Existing-user flow: nothing changes, the user simply stays a "user".
      // (An already approved seller is never downgraded by a stale application.)
      await User.updateOne(
        { _id: user._id },
        { $set: { sellerStatus: SELLER_STATUS.REJECTED } },
        { session },
      );
    }

    const updatedUser = await User.findById(user._id)
      .session(session)
      .select(USER_SNAPSHOT)
      .lean();

    return { application: application.toObject(), user: updatedUser };
  });

export const approveApplication = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "application id");

  const data = await reviewApplication({
    id,
    adminId: req.user.id,
    decision: SELLER_STATUS.APPROVED,
  });

  await notifySellerApplicationDecision({
    userId: data.application.userId,
    approved: true,
  });

  return sendResponse(res, {
    message: "Application approved. The user is now a seller",
    data,
  });
});

export const rejectApplication = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "application id");

  const { reason } = rejectApplicationSchema.parse(req.body ?? {});

  const data = await reviewApplication({
    id,
    adminId: req.user.id,
    decision: SELLER_STATUS.REJECTED,
    reason,
  });

  await notifySellerApplicationDecision({
    userId: data.application.userId,
    approved: false,
    reason,
  });

  return sendResponse(res, { message: "Application rejected", data });
});

export const deleteApplication = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidObjectId(id, "application id");

  const application = await SellerApplication.findByIdAndDelete(id);

  if (!application) {
    throw new ApiError(404, "Application not found");
  }

  return sendResponse(res, {
    message: "Seller application deleted successfully",
    data: { applicationId: id },
  });
});
