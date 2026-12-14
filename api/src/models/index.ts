import sequelize from "../config/database";
import { Owner } from "./Owner";
import { Shop } from "./Shop";
import { Role } from "./Role";
import { RolePermission } from "./RolePermission";
import { RoleFieldPermission } from "./RoleFieldPermission";
import { RefreshToken } from "./RefreshToken";
import { AuditLog } from "./AuditLog";
import { Product } from "./Product";
import { Category } from "./Category";
import { Subcategory } from "./Subcategory";
import { ProductImage } from "./ProductImage";
import { ProductStock } from "./ProductStock";
import { InventoryTransaction } from "./InventoryTransaction";
import { StockTransfer } from "./StockTransfer";
import { Customer } from "./Customer";
import { Sale } from "./Sale";
import { SaleItem } from "./SaleItem";
import { CustomerLedger } from "./CustomerLedger";
import { SaleReturn, SaleReturnItem } from "./SaleReturn";
import { InvoiceCounter } from "./InvoiceCounter";
import { Notification } from "./Notification";
import { Order } from "./Order";
import { OrderItem } from "./OrderItem";
import { VisibilitySettings, DEFAULT_VISIBILITY_SETTINGS } from "./VisibilitySettings";
import { Module } from "./Module";
import { Permission } from "./Permission";
import { ShopModule } from "./ShopModule";
import { UserRole } from "./UserRole";
import { Employee } from "./Employee";
import { CustomerAccount } from "./CustomerAccount";
import { CustomerOtp } from "./CustomerOtp";
import { CustomerRefreshToken } from "./CustomerRefreshToken";
import { CustomerCart } from "./CustomerCart";
import { CustomerCartItem } from "./CustomerCartItem";
import { OrderStatusHistory } from "./OrderStatusHistory";
import { OrderPaymentTransaction } from "./OrderPaymentTransaction";
import { ShopPortalSettings } from "./ShopPortalSettings";
import { PlatformAuditLog } from "./PlatformAuditLog";
import { StatusHistory } from "./StatusHistory";
import { EmailNotification } from "./EmailNotification";
import { Supplier } from "./Supplier";
import { Purchase, PurchaseItem } from "./Purchase";
import { SupplierLedger } from "./SupplierLedger";
import { MessagingSettings, MessageTemplate, MessageCampaign, MessageDelivery, CustomerMessagePreference } from "./Messaging";
import { ProductReview } from "./ProductReview";
import { ProductAlert } from "./ProductAlert";
import { Coupon } from "./Coupon";
import { CashRegisterSession } from "./CashRegisterSession";
import { ProductVariant } from "./ProductVariant";
import { CustomerWallet } from "./CustomerWallet";
import { CustomerWalletTransaction } from "./CustomerWalletTransaction";
import { OrderReturnRequest } from "./OrderReturnRequest";
import { ProductQuestion } from "./ProductQuestion";
import { CustomerSupportTicket } from "./CustomerSupportTicket";
import { GiftCard } from "./GiftCard";
import { MobileModel } from "./MobileModel";
import { ProductMobileModel } from "./ProductMobileModel";
import { ProductBoxStock } from "./ProductBoxStock";
import { BoxMovement } from "./BoxMovement";
import { ProductImportHistory } from "./ProductImportHistory";
import { StorageBox } from "./StorageBox";
import { StorageRack } from "./StorageRack";
import { ProductGroup } from "./ProductGroup";
import { CustomerAddress } from "./CustomerAddress";
import { CustomerWishlist } from "./CustomerWishlist";

/* ---------------- Owner ---------------- */
Owner.hasMany(Shop, { foreignKey: "owner_id", as: "shops" });
Shop.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

Shop.hasMany(StatusHistory, { foreignKey: "shop_id", as: "statusHistories" });
StatusHistory.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Owner.hasMany(Role, { foreignKey: "owner_id", as: "roles" });
Role.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

/* ---------------- Roles & Permissions ---------------- */
Role.hasMany(RolePermission, { foreignKey: "role_id", as: "permissions" });
RolePermission.belongsTo(Role, { foreignKey: "role_id", as: "role" });

Role.hasMany(RoleFieldPermission, { foreignKey: "role_id", as: "fieldPermissions" });
RoleFieldPermission.belongsTo(Role, { foreignKey: "role_id", as: "role" });

Module.hasMany(Permission, { foreignKey: "module_id", as: "permissions" });
Permission.belongsTo(Module, { foreignKey: "module_id", as: "module" });

Module.hasMany(RolePermission, { foreignKey: "module_id", as: "rolePermissions" });
RolePermission.belongsTo(Module, { foreignKey: "module_id", as: "moduleDetails" });

Shop.hasMany(ShopModule, { foreignKey: "shop_id", as: "modules" });
ShopModule.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Module.hasMany(ShopModule, { foreignKey: "module_id", as: "shopModules" });
ShopModule.belongsTo(Module, { foreignKey: "module_id", as: "module" });

Role.hasMany(UserRole, { foreignKey: "role_id", as: "userRoles" });
UserRole.belongsTo(Role, { foreignKey: "role_id", as: "role" });

Shop.hasMany(UserRole, { foreignKey: "shop_id", as: "userRoles" });
UserRole.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Owner.hasMany(Employee, { foreignKey: "owner_id", as: "employees" });
Employee.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

/* ---------------- Refresh Tokens ---------------- */
Owner.hasMany(RefreshToken, { foreignKey: "owner_id", as: "refreshTokens" });

/* ---------------- Audit Logs ---------------- */
Owner.hasMany(AuditLog, { foreignKey: "owner_id", as: "auditLogs" });
Shop.hasMany(AuditLog, { foreignKey: "shop_id", as: "auditLogs" });

/* ---------------- Categories ---------------- */
Owner.hasMany(Category, { foreignKey: "owner_id", as: "categories" });
Category.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });
Category.hasMany(Subcategory, { foreignKey: "category_id", as: "subcategories" });
Subcategory.belongsTo(Category, { foreignKey: "category_id", as: "category" });

/* ---------------- Products (owner-level catalog) ---------------- */
Owner.hasMany(Product, { foreignKey: "owner_id", as: "products" });
Product.belongsTo(Category, { foreignKey: "category_id", as: "category" });
Product.belongsTo(Subcategory, { foreignKey: "subcategory_id", as: "subcategory" });
Product.hasMany(ProductImage, { foreignKey: "product_id", as: "images" });
ProductImage.belongsTo(Product, { foreignKey: "product_id", as: "product" });

/* ---------------- Product Variants ---------------- */
Product.hasMany(ProductVariant, { foreignKey: "product_id", as: "variants" });
ProductVariant.belongsTo(Product, { foreignKey: "product_id", as: "product" });

/* ---------------- Product Reviews & Alerts ---------------- */
Product.hasMany(ProductReview, { foreignKey: "product_id", as: "reviews" });
ProductReview.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(ProductReview, { foreignKey: "shop_id", as: "reviews" });
ProductReview.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Customer.hasMany(ProductReview, { foreignKey: "customer_id", as: "reviews" });
ProductReview.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

Product.hasMany(ProductAlert, { foreignKey: "product_id", as: "alerts" });
ProductAlert.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(ProductAlert, { foreignKey: "shop_id", as: "alerts" });
ProductAlert.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Per-shop stock ---------------- */
Product.hasMany(ProductStock, { foreignKey: "product_id", as: "stocks" });
ProductStock.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(ProductStock, { foreignKey: "shop_id", as: "productStocks" });
ProductStock.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Inventory ledger ---------------- */
Product.hasMany(InventoryTransaction, { foreignKey: "product_id", as: "inventoryTransactions" });
InventoryTransaction.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(InventoryTransaction, { foreignKey: "shop_id", as: "inventoryTransactions" });
InventoryTransaction.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Stock transfers ---------------- */
Product.hasMany(StockTransfer, { foreignKey: "product_id", as: "transfers" });
StockTransfer.belongsTo(Product, { foreignKey: "product_id", as: "product" });
StockTransfer.belongsTo(Shop, { foreignKey: "from_shop_id", as: "fromShop" });
StockTransfer.belongsTo(Shop, { foreignKey: "to_shop_id", as: "toShop" });

/* ---------------- Customers ---------------- */
Owner.hasMany(Customer, { foreignKey: "owner_id", as: "customers" });
Customer.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

/* ---------------- Sales (Billing) ---------------- */
Owner.hasMany(Sale, { foreignKey: "owner_id", as: "sales" });
Shop.hasMany(Sale, { foreignKey: "shop_id", as: "sales" });
Sale.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Customer.hasMany(Sale, { foreignKey: "customer_id", as: "sales" });
Sale.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

Sale.hasMany(SaleItem, { foreignKey: "sale_id", as: "items" });
SaleItem.belongsTo(Sale, { foreignKey: "sale_id", as: "sale" });
SaleItem.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Product.hasMany(SaleItem, { foreignKey: "product_id", as: "saleItems" });

/* ---------------- Customer Ledger (Single Ledger Architecture) ---------------- */
Customer.hasMany(CustomerLedger, { foreignKey: "customer_id", as: "ledgerEntries" });
CustomerLedger.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
Shop.hasMany(CustomerLedger, { foreignKey: "shop_id", as: "ledgerEntries" });
CustomerLedger.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Sale.hasMany(CustomerLedger, {
  foreignKey: "reference_id",
  as: "payments",
  scope: { entry_type: "credit", reference_type: "SalePayment", status: "active" },
  constraints: false,
});
CustomerLedger.belongsTo(Sale, { foreignKey: "reference_id", as: "sale", constraints: false });

/* ---------------- Returns ---------------- */
Sale.hasMany(SaleReturn, { foreignKey: "sale_id", as: "returns" });
SaleReturn.belongsTo(Sale, { foreignKey: "sale_id", as: "sale" });
SaleReturn.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

SaleReturn.hasMany(SaleReturnItem, { foreignKey: "sale_return_id", as: "items" });
SaleReturnItem.belongsTo(SaleReturn, { foreignKey: "sale_return_id", as: "saleReturn" });
SaleReturnItem.belongsTo(SaleItem, { foreignKey: "sale_item_id", as: "saleItem" });
SaleItem.hasMany(SaleReturnItem, { foreignKey: "sale_item_id", as: "returnItems" });

/* ---------------- Orders ---------------- */
Owner.hasMany(Order, { foreignKey: "owner_id", as: "orders" });
Order.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

Shop.hasMany(Order, { foreignKey: "shop_id", as: "orders" });
Order.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Customer.hasMany(Order, { foreignKey: "customer_id", as: "orders" });
Order.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

Order.hasMany(OrderItem, { foreignKey: "order_id", as: "items" });
OrderItem.belongsTo(Order, { foreignKey: "order_id", as: "order" });

Order.belongsTo(Sale, { foreignKey: "converted_sale_id", as: "convertedSale" });
Sale.belongsTo(Order, { foreignKey: "order_id", as: "sourceOrder" });
Order.hasOne(Sale, { foreignKey: "order_id", as: "billedSale" });
CustomerLedger.belongsTo(Sale, { foreignKey: "sale_id", as: "linkedSale" });

/* ---------------- Customer Portal ---------------- */
Customer.hasOne(CustomerAccount, { foreignKey: "customer_id", as: "account" });
CustomerAccount.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
CustomerAccount.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

CustomerAccount.hasMany(CustomerRefreshToken, { foreignKey: "account_id", as: "refreshTokens" });
CustomerRefreshToken.belongsTo(CustomerAccount, { foreignKey: "account_id", as: "account" });

Customer.hasOne(CustomerCart, { foreignKey: "customer_id", as: "cart" });
CustomerCart.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
CustomerCart.hasMany(CustomerCartItem, { foreignKey: "cart_id", as: "items" });
CustomerCartItem.belongsTo(CustomerCart, { foreignKey: "cart_id", as: "cart" });
CustomerCartItem.belongsTo(Product, { foreignKey: "product_id", as: "product" });

Customer.hasMany(CustomerAddress, { foreignKey: "customer_id", as: "addresses" });
CustomerAddress.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
Shop.hasMany(CustomerAddress, { foreignKey: "shop_id", as: "customerAddresses" });
CustomerAddress.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Customer.hasMany(CustomerWishlist, { foreignKey: "customer_id", as: "wishlistItems" });
CustomerWishlist.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
CustomerWishlist.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Product.hasMany(CustomerWishlist, { foreignKey: "product_id", as: "wishlistEntries" });

Order.hasMany(OrderStatusHistory, { foreignKey: "order_id", as: "statusHistory" });
OrderStatusHistory.belongsTo(Order, { foreignKey: "order_id", as: "order" });

Shop.hasOne(ShopPortalSettings, { foreignKey: "shop_id", as: "portalSettings" });
ShopPortalSettings.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Email Notifications ---------------- */
Shop.hasMany(EmailNotification, { foreignKey: "shop_id", as: "emailNotifications" });
EmailNotification.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Customer.hasMany(EmailNotification, { foreignKey: "customer_id", as: "emailNotifications" });
EmailNotification.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

/* ---------------- Suppliers, Purchases & Supplier Ledger (Phase A) ---------------- */
Supplier.hasMany(Purchase, { foreignKey: "supplier_id", as: "purchases" });
Purchase.belongsTo(Supplier, { foreignKey: "supplier_id", as: "supplier" });
Purchase.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });
Purchase.hasMany(PurchaseItem, { foreignKey: "purchase_id", as: "items" });
PurchaseItem.belongsTo(Purchase, { foreignKey: "purchase_id", as: "purchase" });
PurchaseItem.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Purchase.hasMany(SupplierLedger, { foreignKey: "purchase_id", as: "ledgerEntries" });
Supplier.hasMany(SupplierLedger, { foreignKey: "supplier_id", as: "ledgerEntries" });
SupplierLedger.belongsTo(Supplier, { foreignKey: "supplier_id", as: "supplier" });
SupplierLedger.belongsTo(Purchase, { foreignKey: "purchase_id", as: "purchase" });
SupplierLedger.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Messaging (WhatsApp + Email) ---------------- */
MessageCampaign.hasMany(MessageDelivery, { foreignKey: "campaign_id", as: "deliveries" });
MessageDelivery.belongsTo(MessageCampaign, { foreignKey: "campaign_id", as: "campaign" });
MessageDelivery.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
MessageDelivery.belongsTo(MessageTemplate, { foreignKey: "template_id", as: "template" });
MessageCampaign.belongsTo(MessageTemplate, { foreignKey: "template_id", as: "template" });
Customer.hasOne(CustomerMessagePreference, { foreignKey: "customer_id", as: "messagePreference" });
CustomerMessagePreference.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

/* ---------------- Customer Wallet & Rewards ---------------- */
Customer.hasOne(CustomerWallet, { foreignKey: "customer_id", as: "wallet" });
CustomerWallet.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
CustomerWallet.hasMany(CustomerWalletTransaction, { foreignKey: "wallet_id", as: "transactions" });
CustomerWalletTransaction.belongsTo(CustomerWallet, { foreignKey: "wallet_id", as: "wallet" });

/* ---------------- Order Return Requests ---------------- */
Order.hasMany(OrderReturnRequest, { foreignKey: "order_id", as: "returnRequests" });
OrderReturnRequest.belongsTo(Order, { foreignKey: "order_id", as: "order" });

/* ---------------- Product Q&A (Feature 51) ---------------- */
Product.hasMany(ProductQuestion, { foreignKey: "product_id", as: "questions" });
ProductQuestion.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(ProductQuestion, { foreignKey: "shop_id", as: "productQuestions" });
ProductQuestion.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Customer Support Tickets (Feature 108) ---------------- */
Customer.hasMany(CustomerSupportTicket, { foreignKey: "customer_id", as: "supportTickets" });
CustomerSupportTicket.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
Shop.hasMany(CustomerSupportTicket, { foreignKey: "shop_id", as: "supportTickets" });
CustomerSupportTicket.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Gift Cards & Store Credit (Features 62, 103, 242) ---------------- */
Customer.hasMany(GiftCard, { foreignKey: "customer_id", as: "giftCards" });
GiftCard.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });
Shop.hasMany(GiftCard, { foreignKey: "shop_id", as: "giftCards" });
GiftCard.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Unified Mobile Inventory: Models, Compatibility, Boxes, Import History ---------------- */
Owner.hasMany(MobileModel, { foreignKey: "owner_id", as: "mobileModels" });
MobileModel.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });

Product.belongsToMany(MobileModel, {
  through: ProductMobileModel,
  foreignKey: "product_id",
  otherKey: "mobile_model_id",
  as: "compatibleModels",
});
MobileModel.belongsToMany(Product, {
  through: ProductMobileModel,
  foreignKey: "mobile_model_id",
  otherKey: "product_id",
  as: "compatibleProducts",
});
Product.hasMany(ProductMobileModel, { foreignKey: "product_id", as: "modelLinks" });
ProductMobileModel.belongsTo(Product, { foreignKey: "product_id", as: "product" });
ProductMobileModel.belongsTo(MobileModel, { foreignKey: "mobile_model_id", as: "mobileModel" });

Product.hasMany(ProductBoxStock, { foreignKey: "product_id", as: "boxStocks" });
ProductBoxStock.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(ProductBoxStock, { foreignKey: "shop_id", as: "boxStocks" });
ProductBoxStock.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Product.hasMany(BoxMovement, { foreignKey: "product_id", as: "boxMovements" });
BoxMovement.belongsTo(Product, { foreignKey: "product_id", as: "product" });
Shop.hasMany(BoxMovement, { foreignKey: "shop_id", as: "boxMovements" });
BoxMovement.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

Owner.hasMany(ProductImportHistory, { foreignKey: "owner_id", as: "importHistories" });
ProductImportHistory.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });
Shop.hasMany(ProductImportHistory, { foreignKey: "shop_id", as: "importHistories" });
ProductImportHistory.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

/* ---------------- Box -> Rack -> Product Group (Company) -> Model Group Hierarchy ---------------- */
Owner.hasMany(StorageBox, { foreignKey: "owner_id", as: "storageBoxes" });
StorageBox.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });
Shop.hasMany(StorageBox, { foreignKey: "shop_id", as: "storageBoxes" });
StorageBox.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

StorageBox.hasMany(StorageRack, { foreignKey: "box_id", as: "racks" });
StorageRack.belongsTo(StorageBox, { foreignKey: "box_id", as: "box" });
Shop.hasMany(StorageRack, { foreignKey: "shop_id", as: "storageRacks" });
StorageRack.belongsTo(Shop, { foreignKey: "shop_id", as: "shop" });

StorageBox.hasMany(ProductBoxStock, { foreignKey: "box_id", as: "boxStocks" });
ProductBoxStock.belongsTo(StorageBox, { foreignKey: "box_id", as: "storageBox" });
StorageRack.hasMany(ProductBoxStock, { foreignKey: "rack_id", as: "boxStocks" });
ProductBoxStock.belongsTo(StorageRack, { foreignKey: "rack_id", as: "storageRack" });

Owner.hasMany(ProductGroup, { foreignKey: "owner_id", as: "productGroups" });
ProductGroup.belongsTo(Owner, { foreignKey: "owner_id", as: "owner" });
ProductGroup.hasMany(MobileModel, { foreignKey: "product_group_id", as: "modelGroups" });
MobileModel.belongsTo(ProductGroup, { foreignKey: "product_group_id", as: "productGroup" });
ProductGroup.hasMany(Product, { foreignKey: "product_group_id", as: "products" });
Product.belongsTo(ProductGroup, { foreignKey: "product_group_id", as: "productGroup" });

Product.belongsTo(Supplier, { foreignKey: "supplier_id", as: "supplier" });
Supplier.hasMany(Product, { foreignKey: "supplier_id", as: "products" });

Order.hasMany(OrderPaymentTransaction, { foreignKey: "order_id", as: "paymentTransactions" });
OrderPaymentTransaction.belongsTo(Order, { foreignKey: "order_id", as: "order" });
OrderPaymentTransaction.belongsTo(Sale, { foreignKey: "sale_id", as: "sale" });
OrderPaymentTransaction.belongsTo(Customer, { foreignKey: "customer_id", as: "customer" });

export {
  MessagingSettings,
  MessageTemplate,
  MessageCampaign,
  MessageDelivery,
  CustomerMessagePreference,
  sequelize,
  Owner,
  Shop,
  Role,
  RolePermission,
  RoleFieldPermission,
  RefreshToken,
  AuditLog,
  Product,
  Category,
  Subcategory,
  ProductImage,
  ProductStock,
  InventoryTransaction,
  StockTransfer,
  Customer,
  Sale,
  SaleItem,
  CustomerLedger,
  SaleReturn,
  SaleReturnItem,
  InvoiceCounter,
  Notification,
  Order,
  OrderItem,
  VisibilitySettings,
  DEFAULT_VISIBILITY_SETTINGS,
  Module,
  Permission,
  ShopModule,
  UserRole,
  Employee,
  CustomerAccount,
  CustomerOtp,
  CustomerRefreshToken,
  CustomerCart,
  CustomerCartItem,
  OrderStatusHistory,
  OrderPaymentTransaction,
  ShopPortalSettings,
  PlatformAuditLog,
  StatusHistory,
  EmailNotification,
  Supplier,
  Purchase,
  PurchaseItem,
  SupplierLedger,
  ProductReview,
  ProductAlert,
  Coupon,
  CashRegisterSession,
  ProductVariant,
  CustomerWallet,
  CustomerWalletTransaction,
  OrderReturnRequest,
  ProductQuestion,
  CustomerSupportTicket,
  GiftCard,
  MobileModel,
  ProductMobileModel,
  ProductBoxStock,
  BoxMovement,
  ProductImportHistory,
  StorageBox,
  StorageRack,
  ProductGroup,
  CustomerAddress,
  CustomerWishlist,
};
