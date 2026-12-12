import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import path from "path";

import authRoutes from "./routes/authRoutes";
import shopRoutes from "./routes/shopRoutes";
import roleRoutes from "./routes/roleRoutes";
import productRoutes from "./routes/productRoutes";
import categoryRoutes from "./routes/categoryRoutes";
import inventoryRoutes from "./routes/inventoryRoutes";
import customerRoutes from "./routes/customerRoutes";
import saleRoutes from "./routes/saleRoutes";
import paymentRoutes from "./routes/paymentRoutes";
import ledgerRoutes from "./routes/ledgerRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import reportRoutes from "./routes/reportRoutes";
import referenceRoutes from "./routes/referenceRoutes";
import orderRoutes from "./routes/orderRoutes";
import activityRoutes from "./routes/activityRoutes";
import backupRoutes from "./routes/backupRoutes";
import settingsRoutes from "./routes/settingsRoutes";
import customerPortalRoutes from "./routes/customerPortalRoutes";
import adminRoutes from "./routes/adminRoutes";
import employeeRoutes from "./routes/employeeRoutes";
import supplierRoutes from "./routes/supplierRoutes";
import purchaseRoutes from "./routes/purchaseRoutes";
import supplierLedgerRoutes from "./routes/supplierLedgerRoutes";
import marketplaceRoutes from "./routes/marketplaceRoutes";
import marketCartRoutes from "./routes/marketCartRoutes";
import supplierPortalRoutes from "./routes/supplierPortalRoutes";
import messagingRoutes from "./routes/messagingRoutes";
import giftCardRoutes from "./routes/giftCardRoutes";
import ticketRoutes from "./routes/ticketRoutes";
import { errorHandler } from "./middleware/errorHandler";
import { liveness, readiness } from "./utils/health";
import { apiCacheHeaders, serverTiming } from "./middleware/cacheHeaders";

const app = express();

// Render sits in front of the app; trust its proxy so req.ip / req.secure are right.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(helmet({ crossOriginResourcePolicy: false })); // allow <img> tags to load /uploads from the frontend's origin

const allowedOrigins = [
  "https://nsyumnt-rgb.github.io",
  // Production web app on Vercel and the shop's own domain
  "https://nsyu.vercel.app",
  "https://nsyu.in",
  "https://www.nsyu.in",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://localhost:8080",
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",").map(o => o.trim()) : [])
];

app.use(cors({
  origin: (origin, callback) => {
    // Mobile apps and curl/server-to-server requests have no origin
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("CORS not allowed for this origin"));
    }
  },
  credentials: true,
  methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
  // X-Idempotency-Key: sent by the web app when saving bills/sales/payments so a retry
  // can't create a duplicate. Without it here, browsers block those requests (CORS preflight).
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Idempotency-Key"]
}));
// gzip JSON and PDFs; tiny responses and server-sent events are left alone
app.use(compression({ threshold: 1024 }));
app.use(serverTiming);
app.use(
  express.json({
    limit: "15mb",
    // The WhatsApp webhook signature (X-Hub-Signature-256) is computed over the raw body
    verify: (req: any, _res, buf) => {
      if (req.originalUrl?.startsWith("/api/messaging/webhooks")) req.rawBody = buf;
    },
  })
);
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev")); // quiet during automated tests (see tests/env.ts) — keeps CI output readable
}

// Serves product images uploaded via multer (see middleware/upload.ts)
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

// Liveness: fast, never waits on the database (Render health check, keep-awake ping).
app.get(["/", "/api", "/health", "/api/health"], async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.json(await liveness());
});

// Readiness: checks the database right now; 503 when it is unreachable.
app.get(["/ready", "/api/ready"], async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const { ok, body } = await readiness();
  return res.status(ok ? 200 : 503).json(body);
});

app.use("/api", apiCacheHeaders);

app.use("/api/auth", authRoutes);
app.use("/api/shops", shopRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/sales", saleRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/ledger", ledgerRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/reference", referenceRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/backup", backupRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/customer-portal", customerPortalRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/supplier-ledger", supplierLedgerRoutes);
app.use("/api/marketplace", marketplaceRoutes);
app.use("/api/customer-portal/market", marketCartRoutes);
app.use("/api/supplier-portal", supplierPortalRoutes);
app.use("/api/messaging", messagingRoutes);
app.use("/api/gift-cards", giftCardRoutes);
app.use("/api/tickets", ticketRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use(errorHandler);

export default app;
