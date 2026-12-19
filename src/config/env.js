const isUrl = (value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

// Throws when the configuration is unusable. Returns the warnings otherwise.
export const validateEnv = (env = process.env) => {
  const isProduction = env.NODE_ENV === "production";
  const problems = [];
  const warnings = [];

  const checkUrl = (key, value) => {
    if (!isUrl(value)) problems.push(`${key} must be a valid http(s) URL`);
    else if (isProduction && !value.startsWith("https://")) {
      problems.push(`${key} must use https in production`);
    } else if (isProduction && /localhost|127\.0\.0\.1/.test(value)) {
      warnings.push(`${key} points to localhost in production`);
    }
  };

  for (const key of [
    "MONGODB_URI",
    "CLIENT_URL",
    "BETTER_AUTH_URL",
    "STRIPE_SECRET_KEY",
    "SERVER_URL",
  ]) {
    if (!env[key]?.trim()) problems.push(`${key} is missing`);
  }

  const uri = env.MONGODB_URI?.trim();
  if (uri) {
    if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
      problems.push("MONGODB_URI must start with mongodb:// or mongodb+srv://");
    } else {
      const uriHasDb = /^mongodb(?:\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri);
      if (!uriHasDb && !env.DATABASE_NAME?.trim()) {
        warnings.push(
          "No database name in MONGODB_URI and DATABASE_NAME is not set: MongoDB will use the default 'test' database",
        );
      }
    }
  }

  if (env.CLIENT_URL?.trim()) {
    env.CLIENT_URL.split(",")
      .map((u) => u.trim())
      .filter(Boolean)
      .forEach((u) => checkUrl("CLIENT_URL", u));
  }
  if (env.BETTER_AUTH_URL?.trim())
    checkUrl("BETTER_AUTH_URL", env.BETTER_AUTH_URL.trim());
  if (env.SERVER_URL?.trim()) checkUrl("SERVER_URL", env.SERVER_URL.trim());

  if (env.STRIPE_SECRET_KEY?.trim()) {
    if (!/^(sk|rk)_(test|live)_/.test(env.STRIPE_SECRET_KEY.trim())) {
      problems.push("STRIPE_SECRET_KEY must start with sk_test_ or sk_live_");
    } else if (isProduction && env.STRIPE_SECRET_KEY.includes("_test_")) {
      warnings.push("Production is using a Stripe TEST key");
    }
  }
  if (env.STRIPE_CURRENCY && !/^[a-z]{3}$/i.test(env.STRIPE_CURRENCY.trim())) {
    problems.push("STRIPE_CURRENCY must be a 3-letter code such as bdt");
  }
  if (
    env.PORT &&
    !(
      Number.isInteger(Number(env.PORT)) &&
      Number(env.PORT) > 0 &&
      Number(env.PORT) < 65536
    )
  ) {
    problems.push("PORT must be a number between 1 and 65535");
  }
  if (!["development", "production", "test"].includes(env.NODE_ENV)) {
    warnings.push(
      "NODE_ENV should be development, production or test (it is treated as production-safe when unset)",
    );
  }

  // Required in production, optional while developing
  if (!env.STRIPE_WEBHOOK_SECRET?.trim()) {
    if (isProduction) {
      problems.push(
        "STRIPE_WEBHOOK_SECRET is required in production (payments must be confirmed by signed webhooks)",
      );
    } else {
      warnings.push(
        "STRIPE_WEBHOOK_SECRET not set: webhook disabled, using callback verification only",
      );
    }
  }
  if (!env.ADMIN_EMAILS?.trim()) {
    if (isProduction) {
      problems.push(
        "ADMIN_EMAILS is required in production (comma-separated list of admin emails)",
      );
    } else {
      warnings.push(
        "ADMIN_EMAILS not set: any database user with role admin is trusted",
      );
    }
  }
  if (!env.GEMINI_API_KEY)
    warnings.push(
      "GEMINI_API_KEY not set: the AI assistant will be unavailable",
    );
  if (!env.IMGBB_API_KEY)
    warnings.push("IMGBB_API_KEY not set: image uploads will be unavailable");
  if (isProduction && !env.IMAGE_HOST_ALLOWLIST?.trim())
    warnings.push(
      "IMAGE_HOST_ALLOWLIST not set: any https image host is accepted",
    );

  warnings.forEach((warning) => console.warn(`⚠️  ${warning}`));

  if (problems.length > 0) {
    console.error("❌ Invalid environment configuration:");
    problems.forEach((problem) => console.error(`   - ${problem}`));
    throw new Error("Invalid environment configuration");
  }
  return { warnings };
};
