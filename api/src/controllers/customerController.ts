import { Request, Response } from "express";
import { onCustomerRegistered } from "../utils/messaging/hooks";
import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import { Customer, CustomerWishlist, Product, Sale, CustomerLedger, CustomerAccount, CustomerRefreshToken, Shop, Notification } from "../models";
import { logAudit } from "../utils/audit";
import { syncCustomerToSupabaseAuth, updateSupabaseAuthPassword } from "../utils/supabaseAuth";
import { sendOutstandingReminderEmail } from "../utils/mailer";
import { sendSmsNotification } from "../utils/smsProvider";

function normalizePhone(raw: string): string {
  return raw.replace(/[^0-9]/g, "").slice(-10);
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

export async function createCustomer(req: Request, res: Response) {
  const {
    name,
    shopName,
    shop_name,
    phone,
    mobile,
    email,
    address,
    gstin,
    openingBalance,
    opening_balance,
    password,
    notes,
  } = req.body;

  // Validation
  const trimmedName = String(name || "").trim();
  if (!trimmedName) {
    return res.status(400).json({ success: false, message: "Customer Name is required" });
  }

  const rawPhone = String(phone || mobile || "").trim();
  const cleanPhone = normalizePhone(rawPhone);
  if (!cleanPhone || cleanPhone.length !== 10) {
    return res.status(400).json({ success: false, message: "A valid 10-digit Mobile Number is required" });
  }

  const trimmedAddress = String(address || "").trim() || null;

  const rawEmail = email !== undefined && email !== null ? String(email).trim().toLowerCase() : "";
  const cleanEmail = rawEmail.length > 0 ? rawEmail : null;
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return res.status(400).json({ success: false, message: "Please provide a valid Email address or leave it empty" });
  }

  const rawPassword = String(password || "").trim() || cleanPhone;
  if (rawPassword.length < 6) {
    return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
  }

  const ownerId = req.auth!.ownerId;

  // Check uniqueness within owner
  const existingPhone = await Customer.findOne({
    where: { owner_id: ownerId, phone: cleanPhone },
  });
  if (existingPhone) {
    return res.status(409).json({
      success: false,
      message: `A customer with mobile number ${cleanPhone} already exists.`,
    });
  }

  if (cleanEmail) {
    const existingEmail = await Customer.findOne({
      where: { owner_id: ownerId, email: cleanEmail },
    });
    if (existingEmail) {
      return res.status(409).json({
        success: false,
        message: `A customer with email ${cleanEmail} already exists.`,
      });
    }
  }

  const effectiveShopName = (shopName || shop_name) ? String(shopName || shop_name).trim() : null;
  const rawOpBal = openingBalance !== undefined ? openingBalance : opening_balance;
  const numOpBal = Number(rawOpBal) || 0;

  // Resolve shop for customer account
  let shopId = req.auth!.shopId;
  if (!shopId) {
    const shop = await Shop.findOne({ where: { owner_id: ownerId, status: "active" }, order: [["id", "ASC"]] });
    shopId = shop ? shop.id : 1;
  }

  // Hash password using bcrypt
  const passwordHash = await bcrypt.hash(rawPassword, 10);

  // Sync to Supabase Auth (auth.users & auth.identities) if cleanEmail is provided
  const supabaseUid = cleanEmail
    ? await syncCustomerToSupabaseAuth(cleanEmail, passwordHash, trimmedName, cleanPhone)
    : null;

  const customer = await Customer.create({
    owner_id: ownerId,
    name: trimmedName,
    shop_name: effectiveShopName,
    phone: cleanPhone,
    email: cleanEmail,
    address: trimmedAddress,
    gstin: gstin ? String(gstin).trim() : null,
    opening_balance: numOpBal,
    current_balance: numOpBal,
    supabase_uid: supabaseUid || null,
    notes: notes ? String(notes).trim() : null,
  });

  // Create CustomerAccount for portal login
  await CustomerAccount.create({
    customer_id: customer.id,
    shop_id: shopId,
    owner_id: ownerId,
    phone: cleanPhone,
    email: cleanEmail,
    password_hash: passwordHash,
    supabase_uid: supabaseUid || null,
    status: "active",
    created_by: req.auth!.employeeId || req.auth!.ownerId,
  });

  // Opening balance ledger impact
  if (numOpBal !== 0) {
    const entryType = numOpBal > 0 ? "debit" : "credit";
    const absOpBal = Math.abs(numOpBal);
    await CustomerLedger.create({
      owner_id: ownerId,
      shop_id: shopId,
      customer_id: customer.id,
      entry_type: entryType,
      amount: absOpBal,
      running_balance: numOpBal,
      reference_type: "Opening_Balance",
      description: numOpBal > 0 ? "Opening Due Balance" : "Opening Advance Balance",
      entry_date: new Date(),
      actor_type: req.auth!.isOwner ? "owner" : "employee",
      actor_id: req.auth!.isOwner ? req.auth!.ownerId : (req.auth!.employeeId || 1),
    }).catch((err) => {
      console.warn("Failed to create opening balance ledger entry:", err.message);
    });
  }

  await logAudit({ req, module: "customers", action: "create", entityType: "Customer", entityId: customer.id });
  onCustomerRegistered(ownerId, shopId, customer.id);
  return res.status(201).json({ success: true, data: customer });
}

export async function listCustomers(req: Request, res: Response) {
  const { search, status } = req.query;
  const where: any = { owner_id: req.auth!.ownerId };
  if (status) where.status = status;
  if (search) {
    where[Op.or as any] = [
      { name: { [Op.like]: `%${search}%` } },
      { phone: { [Op.like]: `%${search}%` } },
      { email: { [Op.like]: `%${search}%` } },
    ];
  }

  const customers = await Customer.findAll({ where, order: [["name", "ASC"]] });
  return res.json({ success: true, data: customers });
}

export async function getCustomer(req: Request, res: Response) {
  const param = String(req.params.customerId).trim();
  const isNumeric = /^\d+$/.test(param);
  const where: any = { owner_id: req.auth!.ownerId };
  if (isNumeric) {
    where[Op.or as any] = [
      { id: Number(param) },
      { phone: param },
    ];
  } else {
    where[Op.or as any] = [
      { phone: param },
      { name: { [Op.like]: `%${param}%` } },
    ];
  }

  const customer = await Customer.findOne({
    where,
    include: [
      {
        model: Sale,
        as: "sales",
        limit: 10,
        order: [["created_at", "DESC"]],
      },
      {
        model: CustomerLedger,
        as: "ledgerEntries",
        limit: 20,
        order: [["created_at", "DESC"]],
      },
      {
        model: CustomerWishlist,
        as: "wishlistItems",
        include: [{ model: Product, as: "product", attributes: ["id", "name", "sku", "selling_price", "brand"] }],
        limit: 25,
        order: [["id", "DESC"]],
      },
    ],
  });
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
  return res.json({ success: true, data: customer });
}

export async function updateCustomer(req: Request, res: Response) {
  const customer = await Customer.findOne({ where: { id: req.params.customerId, owner_id: req.auth!.ownerId } });
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });

  const { name, shopName, shop_name, phone, email, address, gstin, status, notes, password, opening_balance, openingBalance } = req.body;
  if (name !== undefined) customer.name = String(name).trim();
  if (shopName !== undefined || shop_name !== undefined) {
    customer.shop_name = String(shopName || shop_name || "").trim() || null;
  }

  if (opening_balance !== undefined || openingBalance !== undefined) {
    const rawBal = opening_balance !== undefined ? opening_balance : openingBalance;
    const numBal = parseFloat(String(rawBal));
    if (!isNaN(numBal)) {
      const diff = numBal - Number(customer.opening_balance || 0);
      customer.opening_balance = numBal;
      customer.current_balance = Number(customer.current_balance || 0) + diff;
    }
  }

  let phoneUpdated = false;
  if (phone !== undefined) {
    const cleanPhone = normalizePhone(String(phone));
    if (cleanPhone && cleanPhone !== customer.phone) {
      const conflict = await Customer.findOne({
        where: { owner_id: req.auth!.ownerId, phone: cleanPhone, id: { [Op.ne]: customer.id } },
      });
      if (conflict) {
        return res.status(409).json({ success: false, message: `Mobile number ${cleanPhone} already in use` });
      }
      customer.phone = cleanPhone;
      phoneUpdated = true;
    }
  }

  let emailUpdated = false;
  if (email !== undefined) {
    const rawEmail = String(email || "").trim().toLowerCase();
    const cleanEmail = rawEmail.length > 0 ? rawEmail : null;
    if (cleanEmail && cleanEmail !== customer.email) {
      if (!isValidEmail(cleanEmail)) {
        return res.status(400).json({ success: false, message: "Invalid email address format" });
      }
      const conflict = await Customer.findOne({
        where: { owner_id: req.auth!.ownerId, email: cleanEmail, id: { [Op.ne]: customer.id } },
      });
      if (conflict) {
        return res.status(409).json({ success: false, message: `Email ${cleanEmail} already in use` });
      }
      customer.email = cleanEmail;
      emailUpdated = true;
    } else if (!cleanEmail && customer.email) {
      customer.email = null;
      emailUpdated = true;
    }
  }

  if (address !== undefined) customer.address = address;
  if (gstin !== undefined) customer.gstin = gstin;
  if (status !== undefined) customer.status = status;
  if (notes !== undefined) customer.notes = notes;

  await customer.save();

  // If password or credentials changed, sync CustomerAccount & Supabase Auth
  if (password && String(password).trim().length >= 6) {
    const passwordHash = await bcrypt.hash(String(password).trim(), 10);
    const [acc, created] = await CustomerAccount.findOrCreate({
      where: { customer_id: customer.id },
      defaults: {
        customer_id: customer.id,
        shop_id: req.auth!.shopId || 1,
        owner_id: req.auth!.ownerId,
        phone: customer.phone,
        email: customer.email,
        password_hash: passwordHash,
        status: "active",
      },
    });
    if (!created) {
      acc.password_hash = passwordHash;
      acc.email = customer.email || null;
      if (customer.phone) acc.phone = customer.phone;
      await acc.save();
    }
    if (customer.email) {
      await updateSupabaseAuthPassword(customer.email, passwordHash);
    }
  }

  if (emailUpdated || phoneUpdated) {
    const accountUpdates: any = {};
    if (emailUpdated) accountUpdates.email = customer.email;
    if (phoneUpdated && customer.phone) accountUpdates.phone = customer.phone;
    await CustomerAccount.update(accountUpdates, { where: { customer_id: customer.id } });
  }

  await logAudit({ req, module: "customers", action: "update", entityType: "Customer", entityId: customer.id });
  return res.json({ success: true, data: customer });
}

/**
 * POST /api/customers/:customerId/portal/invite
 * Enables customer portal login and generates an invite.
 */
export async function inviteCustomerToPortal(req: Request, res: Response) {
  try {
    const customerId = Number(req.params.customerId);
    const ownerId = req.auth!.ownerId;
    let shopId = req.auth!.shopId;

    if (!shopId && req.body.shopId) {
      shopId = Number(req.body.shopId);
    }
    if (!shopId) {
      const shop = await Shop.findOne({ where: { owner_id: ownerId, status: "active" }, order: [["id", "ASC"]] });
      shopId = shop ? shop.id : 1;
    }

    const customer = await Customer.findOne({ where: { id: customerId, owner_id: ownerId } });
    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer not found" });
    }

    if (!customer.phone) {
      return res.status(400).json({ success: false, message: "Customer must have a valid phone number to enable portal access" });
    }

    const cleanPhone = customer.phone.replace(/[^0-9]/g, "").slice(-10);

    let [account, created] = await CustomerAccount.findOrCreate({
      where: { customer_id: customer.id },
      defaults: {
        customer_id: customer.id,
        shop_id: shopId,
        owner_id: ownerId,
        phone: cleanPhone,
        status: "active",
        created_by: req.auth!.employeeId || req.auth!.ownerId,
      },
    });

    if (!created && account.status !== "active") {
      account.status = "active";
      account.shop_id = shopId;
      account.phone = cleanPhone;
      await account.save();
    }

    const shop = await Shop.findByPk(shopId);
    const inviteLink = `/portal/login?phone=${cleanPhone}&shop=${shop?.code || shopId}`;

    await logAudit({
      req,
      module: "customers",
      action: "portal_invite_sent",
      entityType: "CustomerAccount",
      entityId: account.id,
      details: { customerId: customer.id, phone: cleanPhone, shopId },
    });

    return res.json({
      success: true,
      message: "Customer portal login enabled successfully",
      data: {
        accountId: account.id,
        customerId: customer.id,
        phone: cleanPhone,
        status: account.status,
        inviteLink,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to invite customer to portal" });
  }
}

/** Server-side rule for customer portal passwords (mirrored in the web form). */
export function validateCustomerPassword(raw: unknown): string | null {
  if (typeof raw !== "string") return "Password is required";
  if (raw !== raw.trim()) return "Password cannot start or end with a space";
  if (raw.length < 8) return "Password must be at least 8 characters";
  if (Buffer.byteLength(raw, "utf8") > 72) return "Password is too long (max 72 characters)";
  if (!/[A-Za-z]/.test(raw) || !/[0-9]/.test(raw)) return "Password must contain at least one letter and one number";
  return null;
}

/**
 * POST /api/customers/:customerId/password
 * Sets or resets a customer's portal password. Only a bcrypt hash is stored; the plain
 * password is never returned or logged. All existing portal sessions are signed out.
 */
export async function setCustomerPassword(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const customerId = Number(req.params.customerId);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ success: false, message: "Invalid customer id" });
  }

  const { password, confirmPassword } = req.body ?? {};
  const invalid = validateCustomerPassword(password);
  if (invalid) return res.status(400).json({ success: false, message: invalid });
  if (confirmPassword !== undefined && confirmPassword !== password) {
    return res.status(400).json({ success: false, message: "Passwords do not match" });
  }

  // Tenant isolation: the customer must belong to the caller's business.
  const customer = await Customer.findOne({ where: { id: customerId, owner_id: ownerId } });
  if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
  if (!customer.phone) {
    return res.status(400).json({ success: false, message: "Add a mobile number for this customer before setting a password" });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const [account, created] = await CustomerAccount.findOrCreate({
      where: { customer_id: customer.id },
      defaults: {
        customer_id: customer.id,
        shop_id: req.auth!.shopId!,
        owner_id: ownerId,
        phone: normalizePhone(customer.phone),
        email: customer.email || null,
        password_hash: passwordHash,
        status: "active",
        created_by: req.auth!.employeeId || ownerId,
      },
    });
    if (!created) {
      if (account.owner_id !== ownerId) return res.status(404).json({ success: false, message: "Customer not found" });
      account.password_hash = passwordHash;
      await account.save();
      // Force re-login everywhere with the new password.
      await CustomerRefreshToken.update({ revoked_at: new Date() }, { where: { account_id: account.id, revoked_at: null } });
    }
    if (customer.email) {
      await updateSupabaseAuthPassword(customer.email, passwordHash).catch(() => {});
    }

    await logAudit({
      req,
      module: "customers",
      action: created ? "portal_password_set" : "portal_password_reset",
      entityType: "CustomerAccount",
      entityId: account.id,
      details: { customerId: customer.id, sessionsRevoked: !created },
    });

    return res.json({
      success: true,
      message: created ? "Password set. The customer can now sign in to the portal." : "Password updated. The customer has been signed out of other sessions.",
      data: { customerId: customer.id, accountStatus: account.status, created },
    });
  } catch (err: any) {
    console.error("setCustomerPassword failed:", err?.message);
    return res.status(500).json({ success: false, message: "Could not update the password. Please try again." });
  }
}

/**
 * POST /api/customers/:customerId/portal/disable
 */
export async function disableCustomerPortal(req: Request, res: Response) {
  try {
    const customerId = Number(req.params.customerId);
    const ownerId = req.auth!.ownerId;

    const account = await CustomerAccount.findOne({ where: { customer_id: customerId, owner_id: ownerId } });
    if (!account) {
      return res.status(404).json({ success: false, message: "Customer portal account not found" });
    }

    account.status = "disabled";
    await account.save();

    // Revoke all refresh tokens immediately
    await CustomerRefreshToken.update(
      { revoked_at: new Date() },
      { where: { account_id: account.id, revoked_at: null } }
    );

    await logAudit({
      req,
      module: "customers",
      action: "portal_disabled",
      entityType: "CustomerAccount",
      entityId: account.id,
    });

    return res.json({ success: true, message: "Customer portal access disabled" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to disable portal" });
  }
}

/**
 * POST /api/customers/:customerId/portal/enable
 */
export async function enableCustomerPortal(req: Request, res: Response) {
  try {
    const customerId = Number(req.params.customerId);
    const ownerId = req.auth!.ownerId;

    const account = await CustomerAccount.findOne({ where: { customer_id: customerId, owner_id: ownerId } });
    if (!account) {
      return res.status(404).json({ success: false, message: "Customer portal account not found" });
    }

    account.status = "active";
    await account.save();

    await logAudit({
      req,
      module: "customers",
      action: "portal_enabled",
      entityType: "CustomerAccount",
      entityId: account.id,
    });

    return res.json({ success: true, message: "Customer portal access enabled" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to enable portal" });
  }
}

/**
 * GET /api/customers/portal-requests
 */
export async function listPortalRequests(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = req.auth!.shopId;

    const where: any = { owner_id: ownerId, status: "pending_approval" };
    if (shopId) where.shop_id = shopId;

    const requests = await CustomerAccount.findAll({
      where,
      include: [
        { model: Customer, as: "customer" },
        { model: Shop, as: "shop", attributes: ["id", "name", "code"] },
      ],
      order: [["created_at", "DESC"]],
    });

    return res.json({ success: true, data: requests });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to list requests" });
  }
}

/**
 * POST /api/customers/portal-requests/:id/approve
 */
export async function approvePortalRequest(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const ownerId = req.auth!.ownerId;

    const account = await CustomerAccount.findOne({ where: { id, owner_id: ownerId } });
    if (!account) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    account.status = "active";
    account.approved_by = req.auth!.employeeId || req.auth!.ownerId;
    await account.save();

    return res.json({ success: true, message: "Portal registration approved", data: account });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Approval failed" });
  }
}

/**
 * POST /api/customers/portal-requests/:id/reject
 */
export async function rejectPortalRequest(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const ownerId = req.auth!.ownerId;

    const account = await CustomerAccount.findOne({ where: { id, owner_id: ownerId } });
    if (!account) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    account.status = "disabled";
    await account.save();

    return res.json({ success: true, message: "Portal registration rejected" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Rejection failed" });
  }
}

/**
 * POST /api/customers/:customerId/send-reminder
 * Sends an email reminder with outstanding balance and pending bills.
 */
export async function sendCustomerPaymentReminder(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = req.auth!.shopId || 1;
    const customerId = Number(req.params.customerId);

    const customer = await Customer.findOne({
      where: { id: customerId, owner_id: ownerId },
      include: [{ model: CustomerAccount, as: "account" }],
    });

    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer not found" });
    }

    const currentBalance = Number(customer.current_balance || 0);
    if (currentBalance <= 0 && !req.body.force) {
      return res.status(400).json({
        success: false,
        message: `Customer has no outstanding due balance (Current balance: ₹${currentBalance}).`,
      });
    }

    // Fetch unpaid or partially paid bills
    const unpaidSales = await Sale.findAll({
      where: {
        customer_id: customer.id,
        owner_id: ownerId,
        payment_status: { [Op.in]: ["UNPAID", "PARTIAL", "PARTIALLY_PAID"] },
        due_amount: { [Op.gt]: 0 },
      },
      order: [["invoice_date", "ASC"]],
      limit: 10,
    });

    const unpaidBillsSummary = unpaidSales.map((s) => ({
      invoiceNumber: s.invoice_number,
      invoiceDate: s.invoice_date,
      totalAmount: Number(s.total_amount),
      dueAmount: Number(s.due_amount),
    }));

    // Always create an in-app Notification for the customer
    let inAppCreated = false;
    try {
      await Notification.create({
        owner_id: ownerId,
        shop_id: shopId,
        recipient_type: "customer",
        recipient_id: customer.id,
        type: "payment_reminder",
        title: "Payment Reminder",
        message: `Gentle reminder: You have an outstanding balance of ₹${currentBalance.toFixed(2)} with our shop. Please clear at your convenience.`,
        reference_type: "customer",
        reference_id: customer.id,
        is_read: false,
      });
      inAppCreated = true;
    } catch (notifErr) {
      console.error("[sendCustomerPaymentReminder] In-app notification creation error:", notifErr);
    }

    const emailTo = customer.email || (customer as any).account?.email;
    let emailResult = null;
    if (emailTo) {
      emailResult = await sendOutstandingReminderEmail({
        ownerId,
        shopId,
        customerId: customer.id,
        customerEmail: emailTo,
        customerName: customer.name,
        outstandingBalance: currentBalance,
        unpaidBills: unpaidBillsSummary,
      });
    }

    // Send SMS / WhatsApp reminder if phone is available
    let smsResult = null;
    if (customer.phone) {
      smsResult = await sendSmsNotification({
        toPhone: customer.phone,
        customerName: customer.name,
        shopName: "Our Shop",
        message: `Dear ${customer.name}, gentle reminder: your pending balance with our shop is ₹${currentBalance.toFixed(2)}. Please clear at your convenience. Thank you!`,
        type: "payment_reminder",
      });
    }

    return res.json({
      success: true,
      message: emailResult?.success
        ? `Payment reminder sent via in-app notification and email to ${emailTo}`
        : inAppCreated
        ? `In-app payment reminder created successfully for ${customer.name}`
        : "Payment reminder processed",
      inAppNotification: inAppCreated,
      emailNotificationId: emailResult?.emailNotificationId,
      smsSent: smsResult?.success || false,
      smsProvider: smsResult?.provider || "disabled",
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Failed to send payment reminder" });
  }
}

/** Records that a payment reminder was just sent (from the app, by WhatsApp). */
export async function markCustomerReminded(req: Request, res: Response) {
  try {
    const customer = await Customer.findOne({ where: { id: Number(req.params.customerId), owner_id: req.auth!.ownerId } });
    if (!customer) return res.status(404).json({ success: false, message: "Customer not found" });
    customer.last_reminded_at = new Date();
    await customer.save();
    return res.json({ success: true, data: { id: customer.id, last_reminded_at: customer.last_reminded_at } });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message || "Could not save the reminder" });
  }
}
