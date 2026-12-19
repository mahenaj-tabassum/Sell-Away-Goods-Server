import crypto from "crypto";

// TXN-20261218-A1B2C3D4E5 (the unique index on payments is the final guard)
export const generateTransactionId = () => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `TXN-${date}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
};
